import crypto from 'node:crypto';
import { sanitizeLobbyPresets } from '../shared/lobbyPresets.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { getDailyChallengeNumber, getEasternGraceDate, getTodayDateKey } from '../shared/dailyCalendar.js';
import { getFinal24DailyPuzzle, resolveDefense, resolveFinal24Player } from '../shared/final24Engine.js';
import { computeUnifiedStreak, isDynastyR1Won } from '../shared/streakEngine.js';
import { ALL_MODIFIER_LOOKUP } from '../shared/dynastyV3Catalog.js';
import { findDynastyPlayer, getDynastyV22Board } from './dynastyDraft.js';
import { FINAL24_DRAFT_VERSION, buildDailyPuzzle, isFinal24DraftDay, publicCard } from './final24Draft.js';
import { FINAL24_DRAFT_CALL_NAMES, FINAL24_DRAFT_RUN_VERSION } from './final24DraftRun.js';
import { buildMasteryLedgers } from './masteryLedgers.js';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'leaderboards.json');

export const VALID_LEADERBOARD_MODES = new Set(['deep-cut', 'dynasty', 'final24']);

export function sanitizeDateKey(dateKey) {
  const s = String(dateKey || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return getTodayDateKey();
}

export function sanitizeName(name) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  return clean || 'Hooper';
}

export function sanitizeGroupCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function sanitizeClientId(clientId) {
  const clean = String(clientId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean || `anon_${Math.random().toString(36).slice(2, 10)}`;
}

function clampScore(mode, raw) {
  if (mode === 'final24') {
    const n = Math.round((Number(raw) || 0) * 10) / 10;
    return Math.max(0, Math.min(200, n));
  }
  const n = Math.round(Number(raw) || 0);
  if (mode === 'deep-cut') return Math.max(0, Math.min(700, n));
  if (mode === 'dynasty') return Math.max(0, Math.min(99, n));
  return Math.max(0, n);
}

function sanitizeMeta(mode, rawMeta) {
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return {};
  if (mode === 'final24') {
    if (rawMeta.version === FINAL24_DRAFT_VERSION) {
      return {
        version: FINAL24_DRAFT_VERSION,
        beats: Number.isFinite(Number(rawMeta.beats)) ? Math.max(0, Math.min(100, Math.round(Number(rawMeta.beats)))) : 0,
        triesUsed: Number.isFinite(Number(rawMeta.triesUsed)) ? Math.max(1, Math.min(2, Math.round(Number(rawMeta.triesUsed)))) : 1,
      };
    }
    const out = {};
    out.cleared = true;
    if (Number.isFinite(Number(rawMeta.winProb))) out.winProb = Math.max(0, Math.min(100, Math.round(Number(rawMeta.winProb))));
    if (typeof rawMeta.multiplierDisplay === 'string') out.multiplierDisplay = rawMeta.multiplierDisplay.trim().slice(0, 12);
    if (typeof rawMeta.playName === 'string') out.playName = rawMeta.playName.trim().slice(0, 32);
    if (Number.isFinite(Number(rawMeta.triesUsed))) out.triesUsed = Math.max(1, Math.min(3, Math.round(Number(rawMeta.triesUsed))));
    if (rawMeta.forfeitedScore != null && Number.isFinite(Number(rawMeta.forfeitedScore))) {
      out.forfeitedScore = Math.round(Number(rawMeta.forfeitedScore) * 10) / 10;
    }
    if (typeof rawMeta.made === 'boolean') out.made = rawMeta.made;
    if (['win', 'loss', 'ot-win', 'ot-loss'].includes(rawMeta.outcome)) out.outcome = rawMeta.outcome;
    if (Number.isFinite(Number(rawMeta.clockLeft))) out.clockLeft = Math.round(Number(rawMeta.clockLeft) * 10) / 10;
    return out;
  }
  if (mode === 'deep-cut') {
    const out = {};
    if (Number.isFinite(Number(rawMeta.hits))) {
      out.hits = Math.max(0, Math.min(7, Math.round(Number(rawMeta.hits))));
    }
    if (typeof rawMeta.comboOddsText === 'string') {
      out.comboOddsText = rawMeta.comboOddsText.trim().slice(0, 32);
    }
    return out;
  }
  if (mode === 'dynasty') {
    const out = {};
    if (typeof rawMeta.gamesRecord === 'string') {
      out.gamesRecord = rawMeta.gamesRecord.trim().slice(0, 16);
    }
    if (Number.isFinite(Number(rawMeta.furthestRound))) {
      out.furthestRound = Math.max(1, Math.min(99, Math.round(Number(rawMeta.furthestRound))));
    }
    if (typeof rawMeta.stageLabel === 'string') {
      out.stageLabel = rawMeta.stageLabel.trim().slice(0, 32);
    }
    if (Number.isFinite(Number(rawMeta.rings))) {
      out.rings = Math.max(0, Math.min(99, Math.round(Number(rawMeta.rings))));
    }
    if (Number.isFinite(Number(rawMeta.version))) {
      const v = Math.round(Number(rawMeta.version));
      out.version = (v === 22 || v === 30) ? v : Math.max(1, Math.min(9, v));
    }
    return out;
  }
  return {};
}

export class LeaderboardStore {
  constructor({ databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '', dataFile = process.env.HOOPDUEL_LOCAL_DATA_FILE || DATA_FILE } = {}) {
    // Map structure for file/memory fallback:
    // { [mode]: { [dateKey]: { [scopeKey]: Array<Entry> } } }
    this.databaseUrl = String(databaseUrl || '').trim();
    this.dataFile = dataFile;
    this.storageMode = this.databaseUrl ? 'initializing' : 'file';
    this.pool = null;
    this._initPromise = null;
    this._lastInitAttemptAt = 0;
    this._final24DraftPuzzleCache = new Map();
    this.data = {};
    if (!this.databaseUrl) this._load();
  }

  async ensureReady() {
    if (!this.databaseUrl || this.storageMode === 'postgres') return this.storageMode;
    if (this._initPromise) return this._initPromise;
    if (this.storageMode === 'initializing' || (this.storageMode === 'degraded' && Date.now() - this._lastInitAttemptAt >= 5000)) {
      return this.init();
    }
    return this.storageMode;
  }

  async init() {
    if (!this.databaseUrl) {
      this.storageMode = 'file';
      return this.storageMode;
    }
    if (this.pool && this.storageMode === 'postgres') {
      return this.storageMode;
    }
    if (this._initPromise) return this._initPromise;

    this._lastInitAttemptAt = Date.now();
    this._initPromise = (async () => {
      let pool = null;
      try {
        const isLocal = /localhost|127\.0\.0\.1/.test(this.databaseUrl);
        pool = new Pool({
          connectionString: this.databaseUrl,
          max: 5,
          connectionTimeoutMillis: 10000,
          ssl: isLocal ? false : { rejectUnauthorized: false },
        });

        // Fast-path schema check skips DDL locks on normal cold starts when tables & Stage 1 columns already exist.
        const check = await pool.query(`
          SELECT to_regclass('public.daily_leaderboard_entries') IS NOT NULL
             AND to_regclass('public.league_standings') IS NOT NULL
             AND to_regclass('public.match_recaps') IS NOT NULL
             AND to_regclass('public.recorded_league_matches') IS NOT NULL
             AND to_regclass('public.ranked_daily_runs') IS NOT NULL
             AND to_regclass('public.ranked_shotclock_attempts') IS NOT NULL
             AND to_regclass('public.ranked_dynasty_attempts') IS NOT NULL
             AND to_regclass('public.ranked_final24_attempts') IS NOT NULL
             AND to_regclass('public.final24_draft_puzzles') IS NOT NULL
             AND to_regclass('public.final24_leaderboard_entries') IS NOT NULL
             AND to_regclass('public.profiles') IS NOT NULL
             AND to_regclass('public.user_client_links') IS NOT NULL
             AND to_regclass('public.user_daily_activity') IS NOT NULL
             AND to_regclass('public.user_streaks') IS NOT NULL
             AND to_regclass('public.user_milestones') IS NOT NULL
             AND to_regclass('public.share_compare_tokens') IS NOT NULL
             AND to_regclass('public.draft_challenges') IS NOT NULL
             AND to_regclass('public.draft_challenge_results') IS NOT NULL
             AND to_regclass('public.match_participants') IS NOT NULL
             AND to_regclass('public.player_sources') IS NOT NULL
             AND to_regclass('public.live_drafts') IS NOT NULL
             AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'preferences')
             AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'handle')
             AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ranked_final24_attempts' AND column_name = 'superseded_by_merge')
             AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ranked_dynasty_attempts' AND column_name = 'superseded_by_merge')
             AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ranked_daily_runs' AND column_name = 'superseded_by_merge')
             AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'final24_leaderboard_entries' AND column_name = 'superseded_by_merge')
             AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'daily_leaderboard_entries' AND column_name = 'superseded_by_merge') AS ready;
        `);

        if (!check.rows?.[0]?.ready) {
          // Single multi-statement round-trip cuts cold-start DDL latency on Neon Postgres.
          await pool.query(`
            CREATE TABLE IF NOT EXISTS daily_leaderboard_entries (
              mode TEXT NOT NULL,
              date_key TEXT NOT NULL,
              scope_key TEXT NOT NULL DEFAULT '',
              client_id TEXT NOT NULL,
              name TEXT NOT NULL,
              score INTEGER NOT NULL,
              tiebreaker DOUBLE PRECISION NOT NULL DEFAULT 0,
              meta JSONB NOT NULL DEFAULT '{}'::jsonb,
              updated_at BIGINT NOT NULL,
              PRIMARY KEY (mode, date_key, scope_key, client_id)
            );
            CREATE INDEX IF NOT EXISTS idx_daily_lb_rank
            ON daily_leaderboard_entries (mode, date_key, scope_key, score DESC, tiebreaker DESC, updated_at ASC);
            CREATE TABLE IF NOT EXISTS league_standings (
              league_code TEXT NOT NULL,
              player_key TEXT NOT NULL,
              display_name TEXT NOT NULL,
              titles INTEGER NOT NULL DEFAULT 0,
              drafts_played INTEGER NOT NULL DEFAULT 0,
              best_ovr DOUBLE PRECISION NOT NULL DEFAULT 0,
              updated_at BIGINT NOT NULL,
              PRIMARY KEY (league_code, player_key)
            );
            CREATE TABLE IF NOT EXISTS match_recaps (
              id TEXT PRIMARY KEY,
              payload JSONB NOT NULL,
              votes JSONB NOT NULL DEFAULT '{}'::jsonb,
              created_at BIGINT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS recorded_league_matches (
              league_code TEXT NOT NULL,
              match_id TEXT NOT NULL,
              PRIMARY KEY (league_code, match_id)
            );
            CREATE TABLE IF NOT EXISTS ranked_daily_runs (
              mode TEXT NOT NULL,
              date_key TEXT NOT NULL,
              client_id TEXT NOT NULL,
              score INTEGER NOT NULL,
              tiebreaker DOUBLE PRECISION NOT NULL,
              meta JSONB NOT NULL,
              PRIMARY KEY (mode, date_key, client_id)
            );
            CREATE TABLE IF NOT EXISTS ranked_shotclock_attempts (
              date_key TEXT NOT NULL,
              client_id TEXT NOT NULL,
              state JSONB NOT NULL,
              PRIMARY KEY (date_key, client_id)
            );
            CREATE TABLE IF NOT EXISTS ranked_dynasty_attempts (
              date_key TEXT NOT NULL,
              client_id TEXT NOT NULL,
              state JSONB NOT NULL,
              PRIMARY KEY (date_key, client_id)
            );
            CREATE TABLE IF NOT EXISTS ranked_final24_attempts (
              date_key TEXT NOT NULL,
              client_id TEXT NOT NULL,
              state JSONB NOT NULL,
              PRIMARY KEY (date_key, client_id)
            );
            CREATE TABLE IF NOT EXISTS final24_draft_puzzles (
              date_key TEXT PRIMARY KEY,
              version TEXT NOT NULL,
              puzzle JSONB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS final24_leaderboard_entries (
              date_key TEXT NOT NULL,
              scope_key TEXT NOT NULL DEFAULT '',
              client_id TEXT NOT NULL,
              name TEXT NOT NULL,
              cleared BOOLEAN NOT NULL DEFAULT FALSE,
              score DOUBLE PRECISION NOT NULL,
              win_prob DOUBLE PRECISION NOT NULL DEFAULT 0,
              meta JSONB NOT NULL DEFAULT '{}'::jsonb,
              updated_at BIGINT NOT NULL,
              PRIMARY KEY (date_key, scope_key, client_id)
            );
            CREATE INDEX IF NOT EXISTS idx_final24_lb_rank
            ON final24_leaderboard_entries (date_key, scope_key, score DESC, win_prob DESC, updated_at ASC);
            CREATE TABLE IF NOT EXISTS profiles (
              user_id TEXT PRIMARY KEY,
              display_name TEXT NOT NULL,
              avatar_url TEXT NOT NULL DEFAULT '',
              created_at BIGINT NOT NULL,
              updated_at BIGINT NOT NULL
            );
            ALTER TABLE profiles ADD COLUMN IF NOT EXISTS handle TEXT;
            ALTER TABLE profiles ADD COLUMN IF NOT EXISTS jersey_config JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE profiles ADD COLUMN IF NOT EXISTS pinned_banners JSONB NOT NULL DEFAULT '[]'::jsonb;
            ALTER TABLE profiles ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL DEFAULT '{}'::jsonb;
            ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;
            CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_handle_lower
              ON profiles (LOWER(handle)) WHERE handle IS NOT NULL AND handle <> '';
            CREATE TABLE IF NOT EXISTS user_client_links (
              client_id TEXT PRIMARY KEY,
              user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
              claimed_at BIGINT NOT NULL,
              claim_ip_hash TEXT NOT NULL DEFAULT ''
            );
            CREATE INDEX IF NOT EXISTS idx_user_client_links_user
              ON user_client_links (user_id);
            ALTER TABLE ranked_final24_attempts ADD COLUMN IF NOT EXISTS user_id TEXT;
            ALTER TABLE ranked_final24_attempts ADD COLUMN IF NOT EXISTS superseded_by_merge BOOLEAN NOT NULL DEFAULT FALSE;
            CREATE INDEX IF NOT EXISTS idx_ranked_f24_user
              ON ranked_final24_attempts (date_key, user_id) WHERE user_id IS NOT NULL AND superseded_by_merge = FALSE;
            ALTER TABLE ranked_dynasty_attempts ADD COLUMN IF NOT EXISTS user_id TEXT;
            ALTER TABLE ranked_dynasty_attempts ADD COLUMN IF NOT EXISTS superseded_by_merge BOOLEAN NOT NULL DEFAULT FALSE;
            CREATE INDEX IF NOT EXISTS idx_ranked_dynasty_user
              ON ranked_dynasty_attempts (date_key, user_id) WHERE user_id IS NOT NULL AND superseded_by_merge = FALSE;
            ALTER TABLE ranked_daily_runs ADD COLUMN IF NOT EXISTS user_id TEXT;
            ALTER TABLE ranked_daily_runs ADD COLUMN IF NOT EXISTS superseded_by_merge BOOLEAN NOT NULL DEFAULT FALSE;
            CREATE INDEX IF NOT EXISTS idx_ranked_daily_runs_user
              ON ranked_daily_runs (mode, date_key, user_id) WHERE user_id IS NOT NULL AND superseded_by_merge = FALSE;
            ALTER TABLE final24_leaderboard_entries ADD COLUMN IF NOT EXISTS user_id TEXT;
            ALTER TABLE final24_leaderboard_entries ADD COLUMN IF NOT EXISTS superseded_by_merge BOOLEAN NOT NULL DEFAULT FALSE;
            CREATE INDEX IF NOT EXISTS idx_f24_lb_user
              ON final24_leaderboard_entries (date_key, scope_key, user_id) WHERE user_id IS NOT NULL AND superseded_by_merge = FALSE;
            ALTER TABLE daily_leaderboard_entries ADD COLUMN IF NOT EXISTS user_id TEXT;
            ALTER TABLE daily_leaderboard_entries ADD COLUMN IF NOT EXISTS superseded_by_merge BOOLEAN NOT NULL DEFAULT FALSE;
            CREATE INDEX IF NOT EXISTS idx_daily_lb_user
              ON daily_leaderboard_entries (mode, date_key, scope_key, user_id) WHERE user_id IS NOT NULL AND superseded_by_merge = FALSE;
            CREATE TABLE IF NOT EXISTS user_daily_activity (
              owner_key TEXT NOT NULL,
              date_key TEXT NOT NULL,
              user_id TEXT,
              client_id TEXT,
              did_final24 BOOLEAN NOT NULL DEFAULT FALSE,
              did_dynasty BOOLEAN NOT NULL DEFAULT FALSE,
              did_live_draft BOOLEAN NOT NULL DEFAULT FALSE,
              updated_at BIGINT NOT NULL,
              PRIMARY KEY (owner_key, date_key)
            );
            CREATE INDEX IF NOT EXISTS idx_user_daily_activity_user
              ON user_daily_activity (user_id, date_key) WHERE user_id IS NOT NULL;
            CREATE TABLE IF NOT EXISTS user_streaks (
              owner_key TEXT PRIMARY KEY,
              user_id TEXT,
              client_id TEXT,
              current_streak INTEGER NOT NULL DEFAULT 0,
              max_streak INTEGER NOT NULL DEFAULT 0,
              total_active_days INTEGER NOT NULL DEFAULT 0,
              monthly_active_days INTEGER NOT NULL DEFAULT 0,
              timeouts_available INTEGER NOT NULL DEFAULT 1,
              timeout_progress INTEGER NOT NULL DEFAULT 0,
              play_in JSONB NOT NULL DEFAULT '{}'::jsonb,
              computed_for_date TEXT NOT NULL DEFAULT '',
              updated_at BIGINT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS user_milestones (
              id TEXT PRIMARY KEY,
              user_id TEXT,
              client_id TEXT,
              kind TEXT NOT NULL,
              date_key TEXT NOT NULL,
              meta JSONB NOT NULL DEFAULT '{}'::jsonb,
              created_at BIGINT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_user_milestones_user
              ON user_milestones (user_id, created_at DESC) WHERE user_id IS NOT NULL;
            CREATE INDEX IF NOT EXISTS idx_user_milestones_client
              ON user_milestones (client_id, created_at DESC) WHERE user_id IS NULL AND client_id IS NOT NULL;
            CREATE TABLE IF NOT EXISTS share_compare_tokens (
              token TEXT PRIMARY KEY,
              mode TEXT NOT NULL,
              date_key TEXT NOT NULL,
              user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
              payload JSONB NOT NULL,
              created_at BIGINT NOT NULL
            );
            CREATE UNIQUE INDEX IF NOT EXISTS uq_share_compare_user_mode_date
              ON share_compare_tokens (user_id, mode, date_key);
            CREATE TABLE IF NOT EXISTS draft_challenges (
              id TEXT PRIMARY KEY,
              match_id TEXT NOT NULL,
              manager_id TEXT NOT NULL,
              owner_name TEXT NOT NULL,
              client_id TEXT,
              user_id TEXT,
              payload JSONB NOT NULL,
              created_at BIGINT NOT NULL,
              UNIQUE (match_id, manager_id)
            );
            CREATE TABLE IF NOT EXISTS draft_challenge_results (
              challenge_id TEXT NOT NULL REFERENCES draft_challenges(id) ON DELETE CASCADE,
              client_id TEXT NOT NULL,
              user_id TEXT,
              display_name TEXT NOT NULL,
              won BOOLEAN NOT NULL,
              wins INTEGER NOT NULL,
              losses INTEGER NOT NULL,
              attempts INTEGER NOT NULL DEFAULT 1,
              match_id TEXT NOT NULL,
              last_match_id TEXT NOT NULL,
              created_at BIGINT NOT NULL,
              PRIMARY KEY (challenge_id, client_id)
            );
            CREATE TABLE IF NOT EXISTS match_participants (
              match_id TEXT NOT NULL,
              client_id TEXT NOT NULL,
              user_id TEXT,
              display_name TEXT NOT NULL,
              mode TEXT NOT NULL,
              league_code TEXT NOT NULL DEFAULT '',
              teams INTEGER NOT NULL,
              place INTEGER NOT NULL,
              won BOOLEAN NOT NULL,
              wins INTEGER NOT NULL DEFAULT 0,
              losses INTEGER NOT NULL DEFAULT 0,
              ovr DOUBLE PRECISION NOT NULL DEFAULT 0,
              date_key TEXT NOT NULL,
              created_at BIGINT NOT NULL,
              PRIMARY KEY (match_id, client_id)
            );
            CREATE INDEX IF NOT EXISTS idx_match_participants_user
              ON match_participants (user_id, created_at DESC) WHERE user_id IS NOT NULL;
            CREATE INDEX IF NOT EXISTS idx_match_participants_client ON match_participants (client_id);
            CREATE INDEX IF NOT EXISTS idx_match_participants_league
              ON match_participants (league_code, created_at DESC) WHERE league_code <> '';
            CREATE TABLE IF NOT EXISTS player_sources (
              client_id TEXT PRIMARY KEY,
              source TEXT NOT NULL,
              date_key TEXT NOT NULL,
              created_at BIGINT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS live_drafts (
              match_id TEXT PRIMARY KEY,
              date_key TEXT NOT NULL,
              people INTEGER NOT NULL,
              started_at BIGINT NOT NULL,
              finished_at BIGINT
            );
          `);
        }
        this.pool = pool;
        this.storageMode = 'postgres';
        console.log('LeaderboardStore connected to Postgres.');
        return this.storageMode;
      } catch (err) {
        const diag = err?.code || err?.message || 'unknown';
        console.warn(
          `LeaderboardStore database is unavailable (${diag}). Durable saves are disabled until it reconnects.`
        );
        if (pool) {
          try {
            await pool.end();
          } catch {}
        }
        this.pool = null;
        this.storageMode = 'degraded';
        return this.storageMode;
      } finally {
        this._lastInitAttemptAt = Date.now();
        this._initPromise = null;
      }
    })();

    return this._initPromise;
  }

  requireStorage() {
    if (this.databaseUrl && !this.pool) throw new Error('Leaderboard database unavailable.');
  }

  async close() {
    if (this.pool) {
      try {
        await this.pool.end();
      } catch {}
      this.pool = null;
    }
  }

  _load() {
    try {
      if (fs.existsSync(this.dataFile)) {
        const raw = fs.readFileSync(this.dataFile, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.data = parsed;
        }
      }
    } catch {
      this.data = {};
    }
  }

  _save() {
    fs.mkdirSync(path.dirname(this.dataFile), { recursive: true });
    const temporary = `${this.dataFile}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(temporary, this.dataFile);
  }

  _getBucket(mode, dateKey, scopeKey) {
    if (!this.data[mode]) this.data[mode] = {};
    if (!this.data[mode][dateKey]) this.data[mode][dateKey] = {};
    if (!Array.isArray(this.data[mode][dateKey][scopeKey])) {
      this.data[mode][dateKey][scopeKey] = [];
    } else {
      this.data[mode][dateKey][scopeKey] = this.data[mode][dateKey][scopeKey].filter((e) => !e.seeded);
    }
    return this.data[mode][dateKey][scopeKey];
  }

  _sortEntries(entries) {
    return [...entries].sort(
      (a, b) =>
        b.score - a.score ||
        (b.tiebreaker || 0) - (a.tiebreaker || 0) ||
        (a.updatedAt || 0) - (b.updatedAt || 0) ||
        String(a.clientId).localeCompare(String(b.clientId), 'en')
    );
  }

  _upsertIntoScope(mode, dateKey, scopeKey, candidate, userId = null) {
    const bucket = this._getBucket(mode, dateKey, scopeKey);
    const idx = bucket.findIndex((e) => {
      if (e.seeded || e.supersededByMerge) return false;
      if (userId && e.userId === userId) return true;
      return e.clientId === candidate.clientId && (!userId || !e.userId || e.userId === userId);
    });
    let improved = false;

    if (idx === -1) {
      bucket.push({ ...candidate, userId: userId || candidate.userId || null, supersededByMerge: false });
      improved = true;
    } else {
      const prev = bucket[idx];
      const strictlyBetter =
        candidate.score > prev.score ||
        (candidate.score === prev.score && (candidate.tiebreaker || 0) > (prev.tiebreaker || 0));
      if (strictlyBetter) {
        bucket[idx] = { ...candidate, clientId: prev.clientId, userId: userId || prev.userId || null, supersededByMerge: false };
        improved = true;
      } else if (prev.name !== candidate.name || (userId && !prev.userId)) {
        bucket[idx] = { ...prev, name: candidate.name, userId: userId || prev.userId || null };
      }
    }
    return improved;
  }

  _buildBoardPayload(mode, dateKey, scopeKey, clientId, rawEntries, boundedBoard = null, userId = null) {
    const cleanClientId = clientId ? sanitizeClientId(clientId) : '';
    const activeEntries = boundedBoard ? rawEntries : rawEntries.filter((e) => !e.supersededByMerge);
    const sorted = boundedBoard ? activeEntries : this._sortEntries(activeEntries);
    const totalEntries = boundedBoard?.total ?? sorted.length;

    const isOwn = (e) => !e.seeded && ((userId && e.userId === userId) || (cleanClientId && e.clientId === cleanClientId));

    let myRank = null;
    let myEntry = null;
    if (boundedBoard) {
      myRank = boundedBoard.rank;
      myEntry = boundedBoard.own;
    } else if (cleanClientId || userId) {
      const myIdx = sorted.findIndex(isOwn);
      if (myIdx !== -1) {
        myRank = myIdx + 1;
        myEntry = { ...sorted[myIdx], rank: myRank, isYou: true };
      }
    }

    const percentile =
      myRank && totalEntries > 0
        ? Math.max(1, Math.min(100, Math.ceil((myRank / totalEntries) * 100)))
        : null;

    const publicMeta = meta => mode === 'dynasty' ? sanitizeMeta(mode, meta) : meta || {};
    if (myEntry) {
      const { clientId: _clientId, userId: _userId, supersededByMerge: _sup, ...entry } = myEntry;
      myEntry = { ...entry, rank: myRank, isYou: true, tiebreaker: mode === 'dynasty' ? 0 : entry.tiebreaker, meta: publicMeta(entry.meta) };
    }
    const top = sorted.slice(0, 20).map((e, i) => ({
      rank: i + 1,
      name: e.name,
      score: e.score,
      tiebreaker: mode === 'dynasty' ? 0 : e.tiebreaker || 0,
      meta: publicMeta(e.meta),
      seeded: Boolean(e.seeded),
      isYou: Boolean((cleanClientId || userId) && isOwn(e)),
      updatedAt: e.updatedAt,
    }));

    return {
      mode,
      dateKey,
      groupCode: scopeKey,
      storage: this.storageMode,
      totalEntries,
      myRank,
      myEntry,
      percentile,
      top,
    };
  }

  async _pgUpsertScope(mode, dateKey, scopeKey, candidate, connection = this.pool, userId = null) {
    let targetClientId = candidate.clientId;
    let prev = null;
    if (userId) {
      const byUser = await connection.query(
        `SELECT client_id, score, tiebreaker FROM daily_leaderboard_entries
         WHERE mode = $1 AND date_key = $2 AND scope_key = $3 AND user_id = $4 AND superseded_by_merge = FALSE
         LIMIT 1`,
        [mode, dateKey, scopeKey, userId]
      );
      if (byUser.rows[0]) {
        targetClientId = byUser.rows[0].client_id;
        prev = byUser.rows[0];
      }
    }
    if (!prev) {
      const prevRes = await connection.query(
        `SELECT score, tiebreaker FROM daily_leaderboard_entries
         WHERE mode = $1 AND date_key = $2 AND scope_key = $3 AND client_id = $4 AND superseded_by_merge = FALSE`,
        [mode, dateKey, scopeKey, targetClientId]
      );
      prev = prevRes.rows[0] || null;
    }

    const improved =
      !prev ||
      candidate.score > Number(prev.score) ||
      (candidate.score === Number(prev.score) && candidate.tiebreaker > Number(prev.tiebreaker || 0));

    await connection.query(
      `INSERT INTO daily_leaderboard_entries
         (mode, date_key, scope_key, client_id, name, score, tiebreaker, meta, updated_at, user_id, superseded_by_merge)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, FALSE)
       ON CONFLICT (mode, date_key, scope_key, client_id) DO UPDATE SET
         name = EXCLUDED.name,
         user_id = COALESCE(EXCLUDED.user_id, daily_leaderboard_entries.user_id),
         score = CASE
           WHEN daily_leaderboard_entries.superseded_by_merge = TRUE
             OR EXCLUDED.score > daily_leaderboard_entries.score
             OR (EXCLUDED.score = daily_leaderboard_entries.score AND EXCLUDED.tiebreaker > daily_leaderboard_entries.tiebreaker)
           THEN EXCLUDED.score
           ELSE daily_leaderboard_entries.score
         END,
         tiebreaker = CASE
           WHEN daily_leaderboard_entries.superseded_by_merge = TRUE
             OR EXCLUDED.score > daily_leaderboard_entries.score
             OR (EXCLUDED.score = daily_leaderboard_entries.score AND EXCLUDED.tiebreaker > daily_leaderboard_entries.tiebreaker)
           THEN EXCLUDED.tiebreaker
           ELSE daily_leaderboard_entries.tiebreaker
         END,
         meta = CASE
           WHEN daily_leaderboard_entries.superseded_by_merge = TRUE
             OR EXCLUDED.score > daily_leaderboard_entries.score
             OR (EXCLUDED.score = daily_leaderboard_entries.score AND EXCLUDED.tiebreaker > daily_leaderboard_entries.tiebreaker)
           THEN EXCLUDED.meta
           ELSE daily_leaderboard_entries.meta
         END,
         updated_at = CASE
           WHEN daily_leaderboard_entries.superseded_by_merge = TRUE
             OR EXCLUDED.score > daily_leaderboard_entries.score
             OR (EXCLUDED.score = daily_leaderboard_entries.score AND EXCLUDED.tiebreaker > daily_leaderboard_entries.tiebreaker)
           THEN EXCLUDED.updated_at
           ELSE daily_leaderboard_entries.updated_at
         END,
         superseded_by_merge = FALSE`,
      [
        mode,
        dateKey,
        scopeKey,
        targetClientId,
        candidate.name,
        candidate.score,
        candidate.tiebreaker,
        JSON.stringify(candidate.meta || {}),
        candidate.updatedAt,
        userId || null,
      ]
    );

    return improved;
  }

  async _pgGetBoard(mode, dateKey, scopeKey, clientId, userId = null) {
    const cleanId = clientId ? sanitizeClientId(clientId) : '';
    const cleanUserId = userId ? String(userId).trim() : '';
    const res = await this.pool.query(
      `WITH own AS (
         SELECT * FROM daily_leaderboard_entries
         WHERE mode = $1 AND date_key = $2 AND scope_key = $3
           AND superseded_by_merge = FALSE
           AND (($5 <> '' AND user_id = $5) OR ($4 <> '' AND client_id = $4))
         ORDER BY CASE WHEN $5 <> '' AND user_id = $5 THEN 0 ELSE 1 END, updated_at DESC
         LIMIT 1
       ),
       leaders AS (
         SELECT * FROM daily_leaderboard_entries
         WHERE mode = $1 AND date_key = $2 AND scope_key = $3 AND superseded_by_merge = FALSE
         ORDER BY score DESC, tiebreaker DESC, updated_at ASC, client_id COLLATE "C"
         LIMIT 20
       )
       SELECT
         (SELECT count(*) FROM daily_leaderboard_entries WHERE mode = $1 AND date_key = $2 AND scope_key = $3 AND superseded_by_merge = FALSE) AS total,
         (SELECT 1 + count(*) FROM daily_leaderboard_entries e, own o
          WHERE e.mode = $1 AND e.date_key = $2 AND e.scope_key = $3 AND e.superseded_by_merge = FALSE
          AND (-e.score, -e.tiebreaker, e.updated_at, e.client_id COLLATE "C") <
              (-o.score, -o.tiebreaker, o.updated_at, o.client_id COLLATE "C")) AS rank,
         (SELECT to_jsonb(own) FROM own) AS own,
         (SELECT jsonb_agg(leaders ORDER BY score DESC, tiebreaker DESC, updated_at ASC, client_id COLLATE "C") FROM leaders) AS leaders`,
      [mode, dateKey, scopeKey, cleanId, cleanUserId]
    );
    const row = res.rows[0];
    const entry = value => ({
      clientId: value.client_id, userId: value.user_id || null, name: value.name, score: Number(value.score),
      tiebreaker: Number(value.tiebreaker), meta: value.meta, updatedAt: Number(value.updated_at),
    });
    return this._buildBoardPayload(mode, dateKey, scopeKey, cleanId, (row.leaders || []).map(entry), {
      total: Number(row.total), own: row.own ? entry(row.own) : null, rank: row.own ? Number(row.rank) : null,
    }, cleanUserId || null);
  }

  async submit({ mode, dateKey, name, groupCode = '', score, tiebreaker = 0, meta = {}, clientId, userId = null, scoped = false }) {
    await this.ensureReady();
    if (mode === 'final24') {
      return this._submitFinal24({ dateKey, name, groupCode, score, tiebreaker, meta, clientId, userId, scoped });
    }
    this.requireStorage();
    const cleanDate = sanitizeDateKey(dateKey);
    const cleanName = sanitizeName(name);
    const cleanGroup = sanitizeGroupCode(groupCode);
    const cleanClientId = sanitizeClientId(clientId);
    const cleanUserId = userId ? String(userId).trim() : null;
    const cleanScore = clampScore(mode, score);
    const cleanTie = Number.isFinite(Number(tiebreaker)) ? Number(tiebreaker) : 0;
    const cleanMeta = sanitizeMeta(mode, meta);

    const entry = {
      clientId: cleanClientId,
      userId: cleanUserId,
      name: cleanName,
      score: cleanScore,
      tiebreaker: cleanTie,
      meta: cleanMeta,
      seeded: false,
      supersededByMerge: false,
      updatedAt: Date.now(),
    };

    let improvedGlobal = false;
    let improvedGroup = false;
    let board = null;

    const sameRun = existing => existing.score === entry.score && existing.tiebreaker === entry.tiebreaker &&
      Object.keys(cleanMeta).every(key => existing.meta?.[key] === cleanMeta[key]);
    if (this.pool) {
      const connection = await this.pool.connect();
      try {
        await connection.query('BEGIN');
        if (scoped) {
          let existingRow = null;
          if (cleanUserId) {
            const byUser = await connection.query(
              `SELECT score, tiebreaker, meta FROM ranked_daily_runs
               WHERE mode = $1 AND date_key = $2 AND user_id = $3 AND superseded_by_merge = FALSE LIMIT 1`,
              [mode, cleanDate, cleanUserId]
            );
            existingRow = byUser.rows[0] || null;
          }
          if (!existingRow) {
            await connection.query(
              `INSERT INTO ranked_daily_runs (mode, date_key, client_id, score, tiebreaker, meta, user_id, superseded_by_merge)
               VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,FALSE) ON CONFLICT DO NOTHING`,
              [mode, cleanDate, cleanClientId, entry.score, entry.tiebreaker, JSON.stringify(cleanMeta), cleanUserId]
            );
            const confirmed = await connection.query(
              'SELECT score, tiebreaker, meta, user_id FROM ranked_daily_runs WHERE mode = $1 AND date_key = $2 AND client_id = $3',
              [mode, cleanDate, cleanClientId]
            );
            existingRow = confirmed.rows[0] || null;
            if (cleanUserId && existingRow && !existingRow.user_id) {
              await connection.query(
                'UPDATE ranked_daily_runs SET user_id = $4 WHERE mode = $1 AND date_key = $2 AND client_id = $3',
                [mode, cleanDate, cleanClientId, cleanUserId]
              );
            }
          }
          if (!existingRow || !sameRun(existingRow)) {
            await connection.query('ROLLBACK');
            return { conflict: true };
          }
        }
        if (!cleanGroup || !scoped) improvedGlobal = await this._pgUpsertScope(mode, cleanDate, '', entry, connection, cleanUserId);
        if (cleanGroup) improvedGroup = await this._pgUpsertScope(mode, cleanDate, cleanGroup, entry, connection, cleanUserId);
        await connection.query('COMMIT');
      } catch (error) {
        await connection.query('ROLLBACK');
        throw error;
      } finally {
        connection.release();
      }
      board = await this._pgGetBoard(mode, cleanDate, cleanGroup, cleanClientId, cleanUserId);
    } else {
      const snapshot = structuredClone(this.data);
      const key = [mode, cleanDate, cleanClientId].join(':');
      if (scoped) {
        this.data._rankedRuns ??= {};
        let existing = null;
        if (cleanUserId) {
          existing = Object.entries(this.data._rankedRuns).find(([k, v]) =>
            k.startsWith(`${mode}:${cleanDate}:`) && v?.userId === cleanUserId && !v?.supersededByMerge
          )?.[1] || null;
        }
        existing = existing || (this.data._rankedRuns[key] && !this.data._rankedRuns[key].supersededByMerge ? this.data._rankedRuns[key] : null);
        if (existing && !sameRun(existing)) return { conflict: true };
        if (!existing) {
          this.data._rankedRuns[key] = {
            score: entry.score,
            tiebreaker: entry.tiebreaker,
            meta: cleanMeta,
            userId: cleanUserId,
            supersededByMerge: false,
          };
        } else if (cleanUserId && !existing.userId) {
          existing.userId = cleanUserId;
        }
      }
      if (!cleanGroup || !scoped) improvedGlobal = this._upsertIntoScope(mode, cleanDate, '', entry, cleanUserId);
      if (cleanGroup) improvedGroup = this._upsertIntoScope(mode, cleanDate, cleanGroup, entry, cleanUserId);
      try { this._save(); } catch (error) { this.data = snapshot; throw error; }
      board = this._buildBoardPayload(mode, cleanDate, cleanGroup, cleanClientId, this._getBucket(mode, cleanDate, cleanGroup), null, cleanUserId);
    }

    return {
      entry: board.myEntry || { ...entry, rank: board.myRank, isYou: true },
      improved: cleanGroup ? improvedGroup || improvedGlobal : improvedGlobal,
      myRank: board.myRank,
      totalEntries: board.totalEntries,
      percentile: board.percentile,
      top: board.top,
      groupCode: cleanGroup,
      dateKey: cleanDate,
      mode,
      storage: this.storageMode,
    };
  }

  async getBoard({ mode, dateKey, groupCode = '', clientId = '', userId = null }) {
    await this.ensureReady();
    if (mode === 'final24') {
      return this._getFinal24Board({ dateKey, groupCode, clientId, userId });
    }
    this.requireStorage();
    const cleanDate = sanitizeDateKey(dateKey);
    const cleanGroup = sanitizeGroupCode(groupCode);
    if (this.pool) return this._pgGetBoard(mode, cleanDate, cleanGroup, clientId, userId);
    const bucket = this._getBucket(mode, cleanDate, cleanGroup);
    return this._buildBoardPayload(mode, cleanDate, cleanGroup, clientId, bucket, null, userId);
  }

  async getLeagueStandings(leagueCode) {
    await this.ensureReady();
    this.requireStorage();
    const code = sanitizeGroupCode(leagueCode);
    if (!code) return [];
    if (this.pool) {
      const res = await this.pool.query(
        `SELECT player_key, display_name, titles, drafts_played, best_ovr, updated_at
         FROM league_standings
         WHERE league_code = $1
         ORDER BY titles DESC, best_ovr DESC, drafts_played DESC
         LIMIT 25`,
        [code]
      );
      return res.rows.map((r) => ({
        playerKey: r.player_key,
        name: r.display_name,
        titles: Number(r.titles || 0),
        draftsPlayed: Number(r.drafts_played || 0),
        bestOvr: Number(r.best_ovr || 0),
        updatedAt: Number(r.updated_at || 0),
      }));
    }
    const bucket = this.data._leagues?.[code] || {};
    return Object.values(bucket)
      .sort((a, b) => b.titles - a.titles || b.bestOvr - a.bestOvr || b.draftsPlayed - a.draftsPlayed)
      .slice(0, 25);
  }

  _sortFinal24Entries(entries) {
    // Pure score-first sort: score DESC, winProb DESC, updatedAt ASC, clientId ASC.
    return [...entries].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if ((b.tiebreaker || 0) !== (a.tiebreaker || 0)) return (b.tiebreaker || 0) - (a.tiebreaker || 0);
      if ((a.updatedAt || 0) !== (b.updatedAt || 0)) return (a.updatedAt || 0) - (b.updatedAt || 0);
      return String(a.clientId).localeCompare(String(b.clientId), 'en');
    });
  }

  async _getFinal24Board({ dateKey, groupCode = '', clientId = '', userId = null }) {
    this.requireStorage();
    const cleanDate = sanitizeDateKey(dateKey);
    const cleanGroup = sanitizeGroupCode(groupCode);
    const cleanId = clientId ? sanitizeClientId(clientId) : '';
    const cleanUserId = userId ? String(userId).trim() : '';
    const draftDay = isFinal24DraftDay(cleanDate);
    if (this.pool) {
      const querySql = draftDay
        ? `WITH own AS (
             SELECT * FROM final24_leaderboard_entries
             WHERE date_key = $1 AND scope_key = $2 AND superseded_by_merge = FALSE
               AND (($4 <> '' AND user_id = $4) OR ($3 <> '' AND client_id = $3))
             ORDER BY CASE WHEN $4 <> '' AND user_id = $4 THEN 0 ELSE 1 END, updated_at DESC
             LIMIT 1
           ),
           ranked AS (
             SELECT *, RANK() OVER (ORDER BY score DESC)::int AS comp_rank
             FROM final24_leaderboard_entries
             WHERE date_key = $1 AND scope_key = $2 AND superseded_by_merge = FALSE
           ),
           leaders AS (
             SELECT * FROM ranked
             ORDER BY score DESC, updated_at ASC, client_id COLLATE "C"
             LIMIT 20
           )
           SELECT
             (SELECT count(*) FROM final24_leaderboard_entries WHERE date_key = $1 AND scope_key = $2 AND superseded_by_merge = FALSE) AS total,
             (SELECT 1 + count(*) FROM final24_leaderboard_entries e, own o
              WHERE e.date_key = $1 AND e.scope_key = $2 AND e.superseded_by_merge = FALSE
              AND e.score > o.score) AS rank,
             (SELECT to_jsonb(own) FROM own) AS own,
             (SELECT jsonb_agg(leaders ORDER BY score DESC, updated_at ASC, client_id COLLATE "C") FROM leaders) AS leaders`
        : `WITH own AS (
             SELECT * FROM final24_leaderboard_entries
             WHERE date_key = $1 AND scope_key = $2 AND superseded_by_merge = FALSE
               AND (($4 <> '' AND user_id = $4) OR ($3 <> '' AND client_id = $3))
             ORDER BY CASE WHEN $4 <> '' AND user_id = $4 THEN 0 ELSE 1 END, updated_at DESC
             LIMIT 1
           ),
           leaders AS (
             SELECT * FROM final24_leaderboard_entries
             WHERE date_key = $1 AND scope_key = $2 AND superseded_by_merge = FALSE
             ORDER BY score DESC, win_prob DESC, updated_at ASC, client_id COLLATE "C"
             LIMIT 20
           )
           SELECT
             (SELECT count(*) FROM final24_leaderboard_entries WHERE date_key = $1 AND scope_key = $2 AND superseded_by_merge = FALSE) AS total,
             (SELECT 1 + count(*) FROM final24_leaderboard_entries e, own o
              WHERE e.date_key = $1 AND e.scope_key = $2 AND e.superseded_by_merge = FALSE
              AND (-e.score, -e.win_prob, e.updated_at, e.client_id COLLATE "C") <
                  (-o.score, -o.win_prob, o.updated_at, o.client_id COLLATE "C")) AS rank,
             (SELECT to_jsonb(own) FROM own) AS own,
             (SELECT jsonb_agg(leaders ORDER BY score DESC, win_prob DESC, updated_at ASC, client_id COLLATE "C") FROM leaders) AS leaders`;
      const res = await this.pool.query(querySql, [cleanDate, cleanGroup, cleanId, cleanUserId]);
      const row = res.rows[0];
      const mapEntry = (v) => ({
        clientId: v.client_id,
        userId: v.user_id || null,
        name: v.name,
        cleared: Boolean(v.cleared),
        score: draftDay ? Math.round(Number(v.score)) : Number(v.score),
        tiebreaker: draftDay ? 0 : Number(v.win_prob),
        compRank: v.comp_rank != null ? Number(v.comp_rank) : null,
        meta: sanitizeMeta('final24', v.meta),
        updatedAt: Number(v.updated_at),
      });
      const leaders = (row.leaders || []).map(mapEntry);
      const own = row.own ? mapEntry(row.own) : null;
      const totalEntries = Number(row.total);
      const myRank = own ? Number(row.rank) : null;
      const percentile = myRank && totalEntries > 0 ? Math.max(1, Math.min(100, Math.ceil((myRank / totalEntries) * 100))) : null;
      const isOwn = (e) => Boolean((cleanUserId && e.userId === cleanUserId) || (cleanId && e.clientId === cleanId));
      return {
        mode: 'final24',
        dateKey: cleanDate,
        groupCode: cleanGroup,
        storage: this.storageMode,
        ...(draftDay ? { scoringVersion: FINAL24_DRAFT_VERSION } : {}),
        totalEntries,
        myRank,
        myEntry: own ? { name: own.name, cleared: own.cleared, score: own.score, tiebreaker: own.tiebreaker, meta: own.meta, updatedAt: own.updatedAt, rank: myRank, isYou: true } : null,
        percentile,
        top: leaders.map((e, i) => ({
          rank: draftDay && e.compRank != null ? e.compRank : i + 1,
          name: e.name,
          cleared: e.cleared,
          score: e.score,
          tiebreaker: e.tiebreaker,
          meta: e.meta,
          isYou: isOwn(e),
          updatedAt: e.updatedAt,
        })),
      };
    }
    const bucket = this._getBucket('final24', cleanDate, cleanGroup).filter((e) => !e.supersededByMerge);
    const sorted = draftDay
      ? [...bucket].sort((a, b) =>
          Math.round(b.score) - Math.round(a.score)
          || (a.updatedAt || 0) - (b.updatedAt || 0)
          || String(a.clientId).localeCompare(String(b.clientId), 'en'))
      : this._sortFinal24Entries(bucket);
    const isOwn = (e) => Boolean((cleanUserId && e.userId === cleanUserId) || (cleanId && e.clientId === cleanId));
    const myIdx = (cleanId || cleanUserId) ? sorted.findIndex(isOwn) : -1;
    const rankOf = (idx) => {
      if (!draftDay) return idx + 1;
      const sc = Math.round(sorted[idx].score);
      return 1 + sorted.filter((other) => Math.round(other.score) > sc).length;
    };
    const myRank = myIdx !== -1 ? rankOf(myIdx) : null;
    const totalEntries = sorted.length;
    const percentile = myRank && totalEntries > 0 ? Math.max(1, Math.min(100, Math.ceil((myRank / totalEntries) * 100))) : null;
    const myRaw = myIdx !== -1 ? sorted[myIdx] : null;
    return {
      mode: 'final24',
      dateKey: cleanDate,
      groupCode: cleanGroup,
      storage: this.storageMode,
      ...(draftDay ? { scoringVersion: FINAL24_DRAFT_VERSION } : {}),
      totalEntries,
      myRank,
      myEntry: myRaw ? {
        name: myRaw.name,
        cleared: Boolean(myRaw.cleared),
        score: draftDay ? Math.round(myRaw.score) : myRaw.score,
        tiebreaker: draftDay ? 0 : myRaw.tiebreaker,
        meta: sanitizeMeta('final24', myRaw.meta),
        updatedAt: myRaw.updatedAt,
        rank: myRank,
        isYou: true,
      } : null,
      percentile,
      top: sorted.slice(0, 20).map((e, i) => ({
        rank: rankOf(i),
        name: e.name,
        cleared: Boolean(e.cleared),
        score: draftDay ? Math.round(e.score) : e.score,
        tiebreaker: draftDay ? 0 : e.tiebreaker,
        meta: sanitizeMeta('final24', e.meta),
        isYou: isOwn(e),
        updatedAt: e.updatedAt,
      })),
    };
  }

  async _submitFinal24({ dateKey, name, groupCode = '', score, tiebreaker = 0, meta = {}, clientId, userId = null, scoped = false }) {
    this.requireStorage();
    const cleanDate = sanitizeDateKey(dateKey);
    const cleanName = sanitizeName(name);
    const cleanGroup = sanitizeGroupCode(groupCode);
    const cleanClientId = sanitizeClientId(clientId);
    const cleanUserId = userId ? String(userId).trim() : null;
    const cleanScore = clampScore('final24', score);
    const cleanWinProb = Number.isFinite(Number(tiebreaker)) ? Math.max(0, Math.min(100, Number(tiebreaker))) : 0;
    const cleanMeta = sanitizeMeta('final24', meta);
    const cleared = Boolean(cleanMeta.cleared);
    const updatedAt = Date.now();
    const entry = {
      clientId: cleanClientId,
      userId: cleanUserId,
      name: cleanName,
      cleared,
      score: cleanScore,
      tiebreaker: cleanWinProb,
      meta: cleanMeta,
      supersededByMerge: false,
      updatedAt,
    };

    if (this.pool) {
      const connection = await this.pool.connect();
      try {
        await connection.query('BEGIN');
        const scopes = cleanGroup && scoped ? [cleanGroup] : cleanGroup ? ['', cleanGroup] : [''];
        for (const sc of scopes) {
          let targetClientId = cleanClientId;
          if (cleanUserId) {
            const byUser = await connection.query(
              `SELECT client_id FROM final24_leaderboard_entries
               WHERE date_key = $1 AND scope_key = $2 AND user_id = $3 AND superseded_by_merge = FALSE LIMIT 1`,
              [cleanDate, sc, cleanUserId]
            );
            if (byUser.rows[0]?.client_id) targetClientId = byUser.rows[0].client_id;
          }
          await connection.query(
            `INSERT INTO final24_leaderboard_entries
               (date_key, scope_key, client_id, name, cleared, score, win_prob, meta, updated_at, user_id, superseded_by_merge)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,FALSE)
             ON CONFLICT (date_key, scope_key, client_id) DO UPDATE SET
               name = EXCLUDED.name,
               cleared = EXCLUDED.cleared,
               score = EXCLUDED.score,
               win_prob = EXCLUDED.win_prob,
               meta = EXCLUDED.meta,
               updated_at = EXCLUDED.updated_at,
               user_id = COALESCE(EXCLUDED.user_id, final24_leaderboard_entries.user_id),
               superseded_by_merge = FALSE`,
            [cleanDate, sc, targetClientId, cleanName, cleared, cleanScore, cleanWinProb, JSON.stringify(cleanMeta), updatedAt, cleanUserId]
          );
        }
        await connection.query('COMMIT');
      } catch (err) {
        await connection.query('ROLLBACK');
        throw err;
      } finally {
        connection.release();
      }
    } else {
      const snapshot = structuredClone(this.data);
      const scopes = cleanGroup && scoped ? [cleanGroup] : cleanGroup ? ['', cleanGroup] : [''];
      for (const sc of scopes) {
        const bucket = this._getBucket('final24', cleanDate, sc);
        const idx = bucket.findIndex((e) => {
          if (e.supersededByMerge) return false;
          if (cleanUserId && e.userId === cleanUserId) return true;
          return e.clientId === cleanClientId && (!cleanUserId || !e.userId || e.userId === cleanUserId);
        });
        if (idx === -1) bucket.push(entry);
        else bucket[idx] = { ...entry, clientId: bucket[idx].clientId, userId: cleanUserId || bucket[idx].userId || null };
      }
      try { this._save(); } catch (err) { this.data = snapshot; throw err; }
    }
    const board = await this._getFinal24Board({ dateKey: cleanDate, groupCode: cleanGroup, clientId: cleanClientId, userId: cleanUserId });
    return { entry: board.myEntry, improved: true, ...board };
  }

  async getFinal24DraftPuzzle(dateKey) {
    const cleanDate = sanitizeDateKey(dateKey);
    const cached = this._final24DraftPuzzleCache.get(cleanDate);
    if (cached) return cached;

    await this.ensureReady();
    this.requireStorage();

    if (this.pool) {
      const existing = await this.pool.query(
        'SELECT puzzle FROM final24_draft_puzzles WHERE date_key = $1',
        [cleanDate]
      );
      if (existing.rows[0]?.puzzle) {
        this._final24DraftPuzzleCache.set(cleanDate, existing.rows[0].puzzle);
        return existing.rows[0].puzzle;
      }
      const built = buildDailyPuzzle(cleanDate);
      await this.pool.query(
        `INSERT INTO final24_draft_puzzles (date_key, version, puzzle)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (date_key) DO NOTHING`,
        [cleanDate, built.version, JSON.stringify(built)]
      );
      const reread = await this.pool.query(
        'SELECT puzzle FROM final24_draft_puzzles WHERE date_key = $1',
        [cleanDate]
      );
      const stored = reread.rows[0]?.puzzle || built;
      this._final24DraftPuzzleCache.set(cleanDate, stored);
      return stored;
    }

    this.data._final24DraftPuzzles ??= {};
    if (this.data._final24DraftPuzzles[cleanDate]?.puzzle) {
      const stored = this.data._final24DraftPuzzles[cleanDate].puzzle;
      this._final24DraftPuzzleCache.set(cleanDate, stored);
      return stored;
    }
    const snapshot = structuredClone(this.data);
    const built = buildDailyPuzzle(cleanDate);
    this.data._final24DraftPuzzles[cleanDate] = { version: built.version, puzzle: built };
    try {
      this._save();
    } catch (error) {
      this.data = snapshot;
      throw error;
    }
    this._final24DraftPuzzleCache.set(cleanDate, built);
    return built;
  }

  async updateFinal24Attempt(dateKey, clientId, initial, update, opts = {}) {
    await this.ensureReady();
    this.requireStorage();
    const userId = opts?.userId ? String(opts.userId).trim() : null;
    if (this.pool) {
      const connection = await this.pool.connect();
      try {
        await connection.query('BEGIN');
        let targetClientId = clientId;
        let current = null;
        if (userId) {
          const byUser = await connection.query(
            `SELECT client_id, state FROM ranked_final24_attempts
             WHERE date_key=$1 AND user_id=$2 AND superseded_by_merge=FALSE LIMIT 1 FOR UPDATE`,
            [dateKey, userId]
          );
          if (byUser.rows[0]) {
            targetClientId = byUser.rows[0].client_id;
            current = byUser.rows[0].state;
          }
        }
        if (!current) {
          if (initial) {
            await connection.query(
              `INSERT INTO ranked_final24_attempts (date_key, client_id, state, user_id, superseded_by_merge)
               VALUES ($1,$2,$3,$4,FALSE) ON CONFLICT DO NOTHING`,
              [dateKey, targetClientId, JSON.stringify(initial), userId]
            );
          }
          const { rows } = await connection.query(
            `SELECT state, user_id, superseded_by_merge FROM ranked_final24_attempts WHERE date_key=$1 AND client_id=$2 FOR UPDATE`,
            [dateKey, targetClientId]
          );
          if (rows[0] && !rows[0].superseded_by_merge) {
            current = rows[0].state ?? null;
            if (userId && !rows[0].user_id) {
              await connection.query(
                'UPDATE ranked_final24_attempts SET user_id=$3 WHERE date_key=$1 AND client_id=$2',
                [dateKey, targetClientId, userId]
              );
            }
          }
        }
        const prevRevision = current?.revision;
        const result = update(current);
        if (current && (prevRevision === undefined || current.revision !== prevRevision)) {
          await connection.query(
            `UPDATE ranked_final24_attempts SET state=$3, user_id=COALESCE(user_id, $4)
             WHERE date_key=$1 AND client_id=$2`,
            [dateKey, targetClientId, JSON.stringify(current), userId]
          );
        }
        await connection.query('COMMIT');
        return result;
      } catch (error) {
        await connection.query('ROLLBACK');
        throw error;
      } finally {
        connection.release();
      }
    }
    const snapshot = structuredClone(this.data);
    this.data._final24Attempts ??= {};
    this.data._final24Meta ??= {};
    let key = `${dateKey}:${clientId}`;
    if (userId) {
      const prefix = `${dateKey}:`;
      const existingKey = Object.keys(this.data._final24Attempts).find((k) => {
        if (!k.startsWith(prefix)) return false;
        const meta = this.data._final24Meta[k];
        return meta?.userId === userId && !meta?.supersededByMerge;
      });
      if (existingKey) key = existingKey;
    }
    const existingMeta = this.data._final24Meta[key];
    let created = false;
    if (initial && (!this.data._final24Attempts[key] || existingMeta?.supersededByMerge)) {
      this.data._final24Attempts[key] = structuredClone(initial);
      this.data._final24Meta[key] = { userId, supersededByMerge: false };
      created = true;
    }
    const isSuperseded = Boolean(this.data._final24Meta[key]?.supersededByMerge);
    const current = isSuperseded ? null : (this.data._final24Attempts[key] ?? null);
    const prevRevision = current?.revision;
    const result = update(current);
    let metaChanged = false;
    if (current && userId && !this.data._final24Meta[key]?.userId) {
      this.data._final24Meta[key] = {
        ...(this.data._final24Meta[key] || {}),
        userId,
        supersededByMerge: false,
      };
      metaChanged = true;
    }
    const shouldSave = created || metaChanged || (current != null && (prevRevision === undefined || current.revision !== prevRevision));
    if (shouldSave) {
      try { this._save(); } catch (error) { this.data = snapshot; throw error; }
    }
    return result;
  }

  async updateShotclockAttempt(dateKey, clientId, initial, update) {
    await this.ensureReady();
    this.requireStorage();
    if (this.pool) {
      const connection = await this.pool.connect();
      try {
        await connection.query('BEGIN');
        if (initial) await connection.query(
          'INSERT INTO ranked_shotclock_attempts (date_key, client_id, state) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
          [dateKey, clientId, JSON.stringify(initial)]
        );
        const { rows } = await connection.query(
          'SELECT state FROM ranked_shotclock_attempts WHERE date_key=$1 AND client_id=$2 FOR UPDATE', [dateKey, clientId]
        );
        const state = rows[0]?.state;
        const revision = state?.revision;
        const result = update(state);
        if (state && revision !== state.revision) await connection.query(
          'UPDATE ranked_shotclock_attempts SET state=$3 WHERE date_key=$1 AND client_id=$2',
          [dateKey, clientId, JSON.stringify(state)]
        );
        await connection.query('COMMIT');
        return result;
      } catch (error) {
        await connection.query('ROLLBACK');
        throw error;
      } finally {
        connection.release();
      }
    }

    const key = `${dateKey}:${clientId}`;
    this.data._shotclockAttempts ??= {};
    const prior = this.data._shotclockAttempts[key];
    const state = prior ? structuredClone(prior) : initial;
    const result = update(state);
    if (state && prior?.revision !== state.revision) {
      this.data._shotclockAttempts[key] = state;
      try {
        this._save();
      } catch (error) {
        if (prior) this.data._shotclockAttempts[key] = prior;
        else delete this.data._shotclockAttempts[key];
        throw error;
      }
    }
    return result;
  }

  async getDynastyV22Distribution(dateKey) {
    await this.ensureReady();
    this.requireStorage();
    const counts = Array(6).fill(0);
    const add = (score, round, frequency = 1) => {
      const band = Number(score) >= 2 ? 5 : Number(score) >= 1 ? 4 : Math.min(3, Math.max(0, Number(round) - 1));
      counts[band] += Number(frequency);
    };
    if (this.pool) {
      const { rows } = await this.pool.query(
        "SELECT score, meta->>'furthestRound' AS round, count(*) AS frequency FROM daily_leaderboard_entries " +
        "WHERE mode='dynasty' AND date_key=$1 AND scope_key='' AND superseded_by_merge=FALSE AND meta->>'version' IN ('22','30') GROUP BY score, meta->>'furthestRound'", [dateKey]
      );
      for (const row of rows) add(row.score, row.round, row.frequency);
    } else {
      for (const entry of this.data.dynasty?.[dateKey]?.[''] || []) {
        if (!entry.supersededByMerge && (entry.meta?.version === 22 || entry.meta?.version === 30)) add(entry.score, entry.meta.furthestRound);
      }
    }
    return counts;
  }

  async updateDynastyAttempt(dateKey, clientId, initial, update, opts = {}) {
    await this.ensureReady();
    this.requireStorage();
    const userId = opts?.userId ? String(opts.userId).trim() : null;
    if (this.pool) {
      const connection = await this.pool.connect();
      try {
        await connection.query('BEGIN');
        let targetClientId = clientId;
        let state = null;
        if (userId) {
          const byUser = await connection.query(
            `SELECT client_id, state FROM ranked_dynasty_attempts
             WHERE date_key=$1 AND user_id=$2 AND superseded_by_merge=FALSE LIMIT 1 FOR UPDATE`,
            [dateKey, userId]
          );
          if (byUser.rows[0]) {
            targetClientId = byUser.rows[0].client_id;
            state = byUser.rows[0].state;
          }
        }
        if (!state) {
          if (initial) await connection.query(
            `INSERT INTO ranked_dynasty_attempts (date_key, client_id, state, user_id, superseded_by_merge)
             VALUES ($1,$2,$3,$4,FALSE) ON CONFLICT DO NOTHING`,
            [dateKey, targetClientId, JSON.stringify(initial), userId]
          );
          const { rows } = await connection.query(
            'SELECT state, user_id, superseded_by_merge FROM ranked_dynasty_attempts WHERE date_key=$1 AND client_id=$2 FOR UPDATE',
            [dateKey, targetClientId]
          );
          if (rows[0] && !rows[0].superseded_by_merge) {
            state = rows[0].state;
            if (userId && !rows[0].user_id) {
              await connection.query(
                'UPDATE ranked_dynasty_attempts SET user_id=$3 WHERE date_key=$1 AND client_id=$2',
                [dateKey, targetClientId, userId]
              );
            }
          }
        }
        const revision = state?.revision;
        const result = update(state);
        if (state && revision !== state.revision) await connection.query(
          `UPDATE ranked_dynasty_attempts SET state=$3, user_id=COALESCE(user_id, $4)
           WHERE date_key=$1 AND client_id=$2`,
          [dateKey, targetClientId, JSON.stringify(state), userId]
        );
        await connection.query('COMMIT');
        return result;
      } catch (error) {
        await connection.query('ROLLBACK');
        throw error;
      } finally {
        connection.release();
      }
    }

    this.data._dynastyAttempts ??= {};
    this.data._dynastyMeta ??= {};
    let key = `${dateKey}:${clientId}`;
    if (userId) {
      const prefix = `${dateKey}:`;
      const existingKey = Object.keys(this.data._dynastyAttempts).find((k) => {
        if (!k.startsWith(prefix)) return false;
        const meta = this.data._dynastyMeta[k];
        return meta?.userId === userId && !meta?.supersededByMerge;
      });
      if (existingKey) key = existingKey;
    }
    const existingMeta = this.data._dynastyMeta[key];
    const prior = existingMeta?.supersededByMerge ? null : this.data._dynastyAttempts[key];
    const state = prior ? structuredClone(prior) : (existingMeta?.supersededByMerge ? null : initial);
    const result = update(state);
    if (state && (prior?.revision !== state.revision || (userId && !existingMeta?.userId))) {
      const prevMeta = this.data._dynastyMeta[key];
      this.data._dynastyAttempts[key] = state;
      this.data._dynastyMeta[key] = {
        userId: prevMeta?.userId || userId || null,
        supersededByMerge: false,
      };
      try {
        this._save();
      } catch (error) {
        if (prior) this.data._dynastyAttempts[key] = prior;
        else delete this.data._dynastyAttempts[key];
        if (prevMeta) this.data._dynastyMeta[key] = prevMeta;
        else delete this.data._dynastyMeta[key];
        throw error;
      }
    }
    return result;
  }

  async recordLeagueMatch(leagueCode, entries = [], matchId = null) {
    await this.ensureReady();
    this.requireStorage();
    const code = sanitizeGroupCode(leagueCode);
    if (!code || !Array.isArray(entries) || entries.length === 0) return [];
    const now = Date.now();
    const playerKey = entry => entry.playerKey ? `member:${sanitizeClientId(entry.playerKey)}` : sanitizeName(entry.name).toLowerCase().replace(/\s+/g, '');
    const uniqueEntries = new Map();
    for (const entry of entries) {
      const key = playerKey(entry);
      const prior = uniqueEntries.get(key);
      const ovr = Number.isFinite(Number(entry.ovr)) ? Number(Math.max(0, Math.min(100, Number(entry.ovr))).toFixed(1)) : 0;
      uniqueEntries.set(key, { name: sanitizeName(entry.name), won: Boolean(entry.won || prior?.won), ovr: Math.max(ovr, prior?.ovr ?? 0) });
    }
    if (this.pool) {
      const connection = await this.pool.connect();
      try {
        await connection.query('BEGIN');
        const receipt = matchId ? await connection.query(
          'INSERT INTO recorded_league_matches (league_code, match_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING match_id',
          [code, matchId]
        ) : null;
        if (!receipt || receipt.rowCount > 0) {
          for (const [key, entry] of uniqueEntries) {
            await connection.query(
              `INSERT INTO league_standings (league_code, player_key, display_name, titles, drafts_played, best_ovr, updated_at)
               VALUES ($1, $2, $3, $4, 1, $5, $6)
               ON CONFLICT (league_code, player_key) DO UPDATE SET
                 display_name = EXCLUDED.display_name,
                 titles = league_standings.titles + EXCLUDED.titles,
                 drafts_played = league_standings.drafts_played + 1,
                 best_ovr = GREATEST(league_standings.best_ovr, EXCLUDED.best_ovr),
                 updated_at = EXCLUDED.updated_at`,
              [code, key, entry.name, entry.won ? 1 : 0, entry.ovr, now]
            );
          }
        }
        await connection.query('COMMIT');
      } catch (error) {
        await connection.query('ROLLBACK');
        throw error;
      } finally {
        connection.release();
      }
      return this.getLeagueStandings(code);
    }

    const snapshot = structuredClone(this.data);
    const receipt = matchId ? `${code}:${matchId}` : null;
    this.data._leagueMatches ??= {};
    if (receipt && this.data._leagueMatches[receipt]) return this.getLeagueStandings(code);
    if (receipt) this.data._leagueMatches[receipt] = true;
    if (!this.data._leagues) this.data._leagues = {};
    if (!this.data._leagues[code]) this.data._leagues[code] = {};
    for (const [key, e] of uniqueEntries) {
      const prev = this.data._leagues[code][key] || {
        playerKey: key,
        name: e.name,
        titles: 0,
        draftsPlayed: 0,
        bestOvr: 0,
        updatedAt: now,
      };
      prev.name = e.name;
      prev.titles += e.won ? 1 : 0;
      prev.draftsPlayed += 1;
      prev.bestOvr = Math.max(e.ovr, prev.bestOvr);
      prev.updatedAt = now;
      this.data._leagues[code][key] = prev;
    }
    try { this._save(); } catch (error) { this.data = snapshot; throw error; }
    return this.getLeagueStandings(code);
  }

  _makeMatchId() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let id = 'M';
    for (let i = 0; i < 7; i++) {
      id += chars[Math.floor(Math.random() * chars.length)];
    }
    return id;
  }

  _sanitizeRecapPayload(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const teams = Array.isArray(raw.teams)
      ? raw.teams.slice(0, 6).map((t) => ({
          id: String(t?.id || '').slice(0, 40),
          name: sanitizeName(t?.name),
          budget: Math.max(0, Math.min(200, Math.round(Number(t?.budget) || 0))),
          metrics: t?.metrics && typeof t.metrics === 'object'
            ? {
                teamOvr: Number(t.metrics.teamOvr || 0),
                offense: Number(t.metrics.offense || 0),
                defense: Number(t.metrics.defense || 0),
                playmaking: Number(t.metrics.playmaking || 0),
                rebounding: Number(t.metrics.rebounding || 0),
                clutch: Number(t.metrics.clutch || 0),
                chemistry: Number(t.metrics.chemistry || 0),
                synergy: t.metrics.synergy
                  ? {
                      bonus: Number(t.metrics.synergy.bonus || 0),
                      label: String(t.metrics.synergy.label || '').slice(0, 24),
                      badges: Array.isArray(t.metrics.synergy.badges)
                        ? t.metrics.synergy.badges.slice(0, 6).map((b) => ({
                            label: String(b?.label || '').slice(0, 32),
                            tone: b?.tone === 'rose' ? 'rose' : 'emerald',
                            delta: Number(b?.delta || 0),
                          }))
                        : [],
                    }
                  : undefined,
              }
            : null,
          roster: Array.isArray(t?.roster)
            ? t.roster.slice(0, 10).map((s) => ({
                slotType: String(s?.slotType || '').slice(0, 6),
                isBench: Boolean(s?.isBench),
                pricePaid: Math.max(0, Math.round(Number(s?.pricePaid) || 0)),
                playerName: String(s?.playerName || '').slice(0, 40),
                nbaId: s?.nbaId ? Number(s.nbaId) : null,
                teamColor: String(s?.teamColor || '#0E0E0E').slice(0, 16),
                jersey: String(s?.jersey || '0').slice(0, 4),
                ovr: s?.ovr !== undefined && s?.ovr !== null ? Number(s.ovr) : null,
                archetype: s?.archetype ? String(s.archetype).slice(0, 24) : null,
              }))
            : [],
        }))
      : [];

    if (teams.length < 2) return null;

    const sanitizeGame = (g) => ({
      game: Number(g?.game || 1),
      scoreA: Math.round(Number(g?.scoreA || 0)),
      scoreB: Math.round(Number(g?.scoreB || 0)),
      winnerId: String(g?.winnerId || '').slice(0, 40),
      overtime: Boolean(g?.overtime),
      note: String(g?.note || '').slice(0, 120),
      matchupEdges: Array.isArray(g?.matchupEdges)
        ? g.matchupEdges.slice(0, 4).map((e) => String(e || '').slice(0, 100))
        : [],
      gameMvp: g?.gameMvp
        ? {
            name: String(g.gameMvp.name || '').slice(0, 40),
            teamName: String(g.gameMvp.teamName || '').slice(0, 24),
            pts: Number(g.gameMvp.pts || 0),
            reb: Number(g.gameMvp.reb || 0),
            ast: Number(g.gameMvp.ast || 0),
          }
        : null,
      boxScoreA: Array.isArray(g?.boxScoreA) ? g.boxScoreA.slice(0, 10) : [],
      boxScoreB: Array.isArray(g?.boxScoreB) ? g.boxScoreB.slice(0, 10) : [],
    });

    const series = raw.series && typeof raw.series === 'object'
      ? {
          bestOf: Number(raw.series.bestOf || 7),
          formatLabel: String(raw.series.formatLabel || 'Best of 7').slice(0, 32),
          teamA: {
            id: String(raw.series.teamA?.id || '').slice(0, 40),
            name: sanitizeName(raw.series.teamA?.name),
            ovr: Number(raw.series.teamA?.ovr || 0),
          },
          teamB: {
            id: String(raw.series.teamB?.id || '').slice(0, 40),
            name: sanitizeName(raw.series.teamB?.name),
            ovr: Number(raw.series.teamB?.ovr || 0),
          },
          winsA: Number(raw.series.winsA || 0),
          winsB: Number(raw.series.winsB || 0),
          winnerId: String(raw.series.winnerId || '').slice(0, 40),
          winnerName: sanitizeName(raw.series.winnerName),
          loserName: sanitizeName(raw.series.loserName),
          seriesScore: String(raw.series.seriesScore || '').slice(0, 16),
          matchupEdges: Array.isArray(raw.series.matchupEdges)
            ? raw.series.matchupEdges.slice(0, 4).map((e) => String(e || '').slice(0, 100))
            : [],
          takeaways: Array.isArray(raw.series.takeaways)
            ? raw.series.takeaways.slice(0, 5).map((e) => String(e || '').slice(0, 180))
            : [],
          games: Array.isArray(raw.series.games) ? raw.series.games.slice(0, 7).map(sanitizeGame) : [],
        }
      : null;

    if (!series) return null;

    return {
      mode: String(raw.mode || 'open-auction').slice(0, 32),
      poolPreset: String(raw.poolPreset || 'all-time').slice(0, 32),
      seriesLength: Number(raw.seriesLength || 7),
      formatLabel: String(raw.formatLabel || series.formatLabel).slice(0, 32),
      championId: String(raw.championId || series.winnerId).slice(0, 40),
      championName: sanitizeName(raw.championName || series.winnerName),
      mvp: raw.mvp
        ? {
            name: String(raw.mvp.name || '').slice(0, 40),
            nbaId: raw.mvp.nbaId ? Number(raw.mvp.nbaId) : null,
            teamColor: String(raw.mvp.teamColor || '#0E0E0E').slice(0, 16),
            jersey: String(raw.mvp.jersey || '0').slice(0, 4),
            statLine: String(raw.mvp.statLine || '').slice(0, 64),
          }
        : null,
      teams,
      series,
      standings: Array.isArray(raw.standings) ? raw.standings.slice(0, 6) : [],
      awards: Array.isArray(raw.awards)
        ? raw.awards.slice(0, 6).map((a) => ({
            id: String(a?.id || '').slice(0, 24),
            title: String(a?.title || '').slice(0, 40),
            managerName: sanitizeName(a?.managerName),
            playerName: String(a?.playerName || '').slice(0, 40),
            detail: String(a?.detail || '').slice(0, 64),
          }))
        : [],
    };
  }

  _tallyVotes(votesObj = {}) {
    const counts = {};
    for (const target of Object.values(votesObj || {})) {
      const k = String(target || '');
      if (!k) continue;
      counts[k] = (counts[k] || 0) + 1;
    }
    return { voteCounts: counts, totalVotes: Object.keys(votesObj || {}).length };
  }

  async saveMatchRecap(rawPayload, matchId = null) {
    await this.ensureReady();
    this.requireStorage();
    const payload = this._sanitizeRecapPayload(rawPayload);
    if (!payload) return null;
    const id = matchId || this._makeMatchId();
    if (matchId && !this.pool && this.data.__matchRecaps?.[id]) return this.getMatchRecap(id);
    const createdAt = Date.now();
    const votes = {};

    if (this.pool) {
      await this.pool.query(
        `INSERT INTO match_recaps (id, payload, votes, created_at)
         VALUES ($1, $2::jsonb, $3::jsonb, $4) ON CONFLICT (id) DO NOTHING`,
        [id, JSON.stringify(payload), JSON.stringify(votes), createdAt]
      );
      return this.getMatchRecap(id);
    }

    if (!this.data.__matchRecaps || typeof this.data.__matchRecaps !== 'object') {
      this.data.__matchRecaps = {};
    }
    const snapshot = structuredClone(this.data);
    this.data.__matchRecaps[id] = { id, payload, votes, createdAt };
    const keys = Object.keys(this.data.__matchRecaps);
    if (keys.length > 200) {
      keys
        .sort((a, b) => (this.data.__matchRecaps[a].createdAt || 0) - (this.data.__matchRecaps[b].createdAt || 0))
        .slice(0, keys.length - 200)
        .forEach((oldKey) => delete this.data.__matchRecaps[oldKey]);
    }
    try { this._save(); } catch (error) { this.data = snapshot; throw error; }
    return { id, payload, createdAt, ...this._tallyVotes(votes) };
  }

  async getMatchRecap(rawId) {
    await this.ensureReady();
    this.requireStorage();
    const id = String(rawId || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
    if (!id) return null;

    if (this.pool) {
      const res = await this.pool.query(
        `SELECT id, payload, votes, created_at FROM match_recaps WHERE id = $1`,
        [id]
      );
      const row = res.rows[0];
      if (!row) return null;
      const votes = row.votes && typeof row.votes === 'object' ? row.votes : {};
      return {
        id: row.id,
        payload: row.payload,
        createdAt: Number(row.created_at || 0),
        ...this._tallyVotes(votes),
      };
    }

    const row = this.data.__matchRecaps?.[id];
    if (!row) return null;
    return {
      id: row.id,
      payload: row.payload,
      createdAt: Number(row.createdAt || 0),
      ...this._tallyVotes(row.votes || {}),
    };
  }

  async voteMatchRecap(rawId, rawClientId, rawManagerId) {
    await this.ensureReady();
    this.requireStorage();
    const id = String(rawId || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
    const clientId = sanitizeClientId(rawClientId);
    const managerId = String(rawManagerId || '').slice(0, 40);
    if (!id || !managerId) return { error: 'Invalid vote.' };

    if (this.pool) {
      const res = await this.pool.query(
        `UPDATE match_recaps
         SET votes = votes || jsonb_build_object($2::text, $3::text)
         WHERE id = $1 AND EXISTS (
           SELECT 1 FROM jsonb_array_elements(payload->'teams') team WHERE team->>'id' = $3
         ) RETURNING votes`,
        [id, clientId, managerId]
      );
      if (!res.rows[0]) return { error: 'Match recap or team not found.' };
      return { ...this._tallyVotes(res.rows[0].votes), myVote: managerId };
    }

    const row = this.data.__matchRecaps?.[id];
    if (!row) return { error: 'Match recap not found.' };
    const validTeam = Array.isArray(row.payload?.teams) && row.payload.teams.some((t) => t.id === managerId);
    if (!validTeam) return { error: 'Invalid team.' };
    if (!row.votes || typeof row.votes !== 'object') row.votes = {};
    const previousVote = row.votes[clientId];
    row.votes[clientId] = managerId;
    try { this._save(); } catch (error) {
      if (previousVote) row.votes[clientId] = previousVote;
      else delete row.votes[clientId];
      throw error;
    }
    return { ...this._tallyVotes(row.votes), myVote: managerId };
  }

  _mapProfileRow(row, fromPg = false) {
    if (!row) return null;
    const prefs = row.preferences && typeof row.preferences === 'object' && !Array.isArray(row.preferences)
      ? row.preferences
      : {};
    const jerseyConfig = (fromPg ? row.jersey_config : row.jerseyConfig);
    const pinnedBanners = (fromPg ? row.pinned_banners : row.pinnedBanners);
    return {
      userId: fromPg ? row.user_id : row.userId,
      displayName: fromPg ? row.display_name : row.displayName,
      avatarUrl: (fromPg ? row.avatar_url : row.avatarUrl) || '',
      handle: row.handle || null,
      jerseyConfig: jerseyConfig && typeof jerseyConfig === 'object' && !Array.isArray(jerseyConfig) ? jerseyConfig : {},
      pinnedBanners: Array.isArray(pinnedBanners) ? pinnedBanners : [],
      preferences: prefs,
      isPublic: Boolean(fromPg ? row.is_public : row.isPublic),
      createdAt: Number((fromPg ? row.created_at : row.createdAt) || 0),
      updatedAt: Number((fromPg ? row.updated_at : row.updatedAt) || 0),
    };
  }

  async getProfile(rawUserId) {
    await this.ensureReady();
    this.requireStorage();
    const userId = String(rawUserId || '').trim();
    if (!userId) return null;

    if (this.pool) {
      const res = await this.pool.query(
        `SELECT user_id, display_name, avatar_url, handle, jersey_config, pinned_banners, preferences, is_public, created_at, updated_at
         FROM profiles WHERE user_id = $1`,
        [userId]
      );
      return this._mapProfileRow(res.rows[0], true);
    }

    return this._mapProfileRow(this.data.__profiles?.[userId], false);
  }

  async ensureProfile({ userId: rawUserId, displayName, avatarUrl = '' }) {
    await this.ensureReady();
    this.requireStorage();
    const userId = String(rawUserId || '').trim();
    if (!userId) throw new Error('Missing userId for profile.');
    const cleanName = String(displayName || 'Hooper').replace(/\s+/g, ' ').trim().slice(0, 32) || 'Hooper';
    const cleanAvatar = String(avatarUrl || '').trim().slice(0, 500);
    const now = Date.now();

    if (this.pool) {
      await this.pool.query(
        `INSERT INTO profiles (user_id, display_name, avatar_url, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $4)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, cleanName, cleanAvatar, now]
      );
      return this.getProfile(userId);
    }

    if (!this.data.__profiles || typeof this.data.__profiles !== 'object') {
      this.data.__profiles = {};
    }
    const existing = this.data.__profiles[userId];
    if (existing) {
      return this._mapProfileRow(existing, false);
    }
    const row = {
      userId,
      displayName: cleanName,
      avatarUrl: cleanAvatar,
      handle: null,
      jerseyConfig: {},
      pinnedBanners: [],
      preferences: {},
      isPublic: false,
      createdAt: now,
      updatedAt: now,
    };
    this.data.__profiles[userId] = row;
    try {
      this._save();
    } catch (err) {
      delete this.data.__profiles[userId];
      throw err;
    }
    return this._mapProfileRow(row, false);
  }

  async getProfileByHandle(rawHandle) {
    await this.ensureReady();
    this.requireStorage();
    const handle = String(rawHandle || '').replace(/^@/, '').trim();
    if (!handle || !/^[a-zA-Z0-9_]{3,20}$/.test(handle)) return null;

    if (this.pool) {
      const res = await this.pool.query(
        `SELECT user_id, display_name, avatar_url, handle, jersey_config, pinned_banners, preferences, is_public, created_at, updated_at
         FROM profiles WHERE LOWER(handle) = LOWER($1) LIMIT 1`,
        [handle]
      );
      return this._mapProfileRow(res.rows[0], true);
    }

    const target = handle.toLowerCase();
    const profiles = Object.values(this.data.__profiles || {});
    const found = profiles.find((p) => typeof p?.handle === 'string' && p.handle.toLowerCase() === target);
    return this._mapProfileRow(found, false);
  }

  async updateProfile({
    userId: rawUserId,
    displayName,
    avatarUrl,
    handle,
    jerseyConfig,
    isPublic,
    pinnedBanners,
  }) {
    await this.ensureReady();
    this.requireStorage();
    const userId = String(rawUserId || '').trim();
    if (!userId) throw new Error('Missing userId for profile update.');
    const cleanName = String(displayName || 'Hooper').replace(/\s+/g, ' ').trim().slice(0, 32) || 'Hooper';
    const cleanAvatar = String(avatarUrl || '').trim().slice(0, 500);
    const hasHandle = handle !== undefined;
    const hasJersey = jerseyConfig !== undefined;
    const hasPublic = isPublic !== undefined;
    const hasPinned = pinnedBanners !== undefined;
    const now = Date.now();

    if (this.pool) {
      const existing = await this.getProfile(userId);
      const nextHandle = hasHandle ? (handle || null) : (existing?.handle || null);
      const nextJersey = hasJersey ? (jerseyConfig || {}) : (existing?.jerseyConfig || {});
      const nextPublic = hasPublic ? Boolean(isPublic) : Boolean(existing?.isPublic);
      const nextPinned = hasPinned ? (Array.isArray(pinnedBanners) ? pinnedBanners : []) : (existing?.pinnedBanners || []);

      if (nextHandle) {
        const dup = await this.pool.query(
          `SELECT user_id FROM profiles WHERE LOWER(handle) = LOWER($1) AND user_id <> $2 LIMIT 1`,
          [nextHandle, userId]
        );
        if (dup.rowCount > 0) {
          return { conflict: true, error: 'That @handle is already taken.' };
        }
      }

      try {
        const res = await this.pool.query(
          `INSERT INTO profiles (user_id, display_name, avatar_url, handle, jersey_config, pinned_banners, is_public, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $8)
           ON CONFLICT (user_id) DO UPDATE
             SET display_name = EXCLUDED.display_name,
                 avatar_url = EXCLUDED.avatar_url,
                 handle = EXCLUDED.handle,
                 jersey_config = EXCLUDED.jersey_config,
                 pinned_banners = EXCLUDED.pinned_banners,
                 is_public = EXCLUDED.is_public,
                 updated_at = EXCLUDED.updated_at
           RETURNING user_id, display_name, avatar_url, handle, jersey_config, pinned_banners, preferences, is_public, created_at, updated_at`,
          [userId, cleanName, cleanAvatar, nextHandle, JSON.stringify(nextJersey), JSON.stringify(nextPinned), nextPublic, now]
        );
        return this._mapProfileRow(res.rows[0], true);
      } catch (err) {
        if (err?.code === '23505') {
          return { conflict: true, error: 'That @handle is already taken.' };
        }
        throw err;
      }
    }

    if (!this.data.__profiles || typeof this.data.__profiles !== 'object') {
      this.data.__profiles = {};
    }
    const prev = this.data.__profiles[userId] ? structuredClone(this.data.__profiles[userId]) : null;
    const nextHandle = hasHandle ? (handle || null) : (prev?.handle || null);
    if (nextHandle) {
      const target = nextHandle.toLowerCase();
      const dup = Object.values(this.data.__profiles).find(
        (p) => p && p.userId !== userId && typeof p.handle === 'string' && p.handle.toLowerCase() === target
      );
      if (dup) {
        return { conflict: true, error: 'That @handle is already taken.' };
      }
    }
    const row = {
      userId,
      displayName: cleanName,
      avatarUrl: cleanAvatar,
      handle: nextHandle,
      jerseyConfig: hasJersey ? (jerseyConfig || {}) : (prev?.jerseyConfig || {}),
      pinnedBanners: hasPinned ? (Array.isArray(pinnedBanners) ? pinnedBanners : []) : (prev?.pinnedBanners || []),
      preferences: prev?.preferences || {},
      isPublic: hasPublic ? Boolean(isPublic) : Boolean(prev?.isPublic),
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };
    this.data.__profiles[userId] = row;
    try {
      this._save();
    } catch (err) {
      if (prev) this.data.__profiles[userId] = prev;
      else delete this.data.__profiles[userId];
      throw err;
    }
    return this._mapProfileRow(row, false);
  }

  async updateProfilePreferences(rawUserId, rawPatch = {}) {
    await this.ensureReady();
    this.requireStorage();
    const userId = String(rawUserId || '').trim();
    if (!userId) throw new Error('Missing userId for preferences update.');
    const patch = {};
    if (rawPatch.theme === 'dark' || rawPatch.theme === 'light') patch.theme = rawPatch.theme;
    if (rawPatch.avatarMode === 'caricatures' || rawPatch.avatarMode === 'jerseys') patch.avatarMode = rawPatch.avatarMode;
    const lobbyPresets = sanitizeLobbyPresets(rawPatch.lobbyPresets);
    if (lobbyPresets) patch.lobbyPresets = lobbyPresets;
    const now = Date.now();

    if (this.pool) {
      const res = await this.pool.query(
        `INSERT INTO profiles (user_id, display_name, avatar_url, preferences, created_at, updated_at)
         VALUES ($1, 'Hooper', '', $2::jsonb, $3, $3)
         ON CONFLICT (user_id) DO UPDATE
           SET preferences = COALESCE(profiles.preferences, '{}'::jsonb) || $2::jsonb,
               updated_at = EXCLUDED.updated_at
         RETURNING user_id, display_name, avatar_url, handle, jersey_config, pinned_banners, preferences, is_public, created_at, updated_at`,
        [userId, JSON.stringify(patch), now]
      );
      return this._mapProfileRow(res.rows[0], true);
    }

    if (!this.data.__profiles || typeof this.data.__profiles !== 'object') this.data.__profiles = {};
    const prev = this.data.__profiles[userId] ? structuredClone(this.data.__profiles[userId]) : null;
    const base = prev || {
      userId,
      displayName: 'Hooper',
      avatarUrl: '',
      handle: null,
      jerseyConfig: {},
      pinnedBanners: [],
      preferences: {},
      isPublic: false,
      createdAt: now,
    };
    base.preferences = { ...(base.preferences || {}), ...patch };
    base.updatedAt = now;
    this.data.__profiles[userId] = base;
    try {
      this._save();
    } catch (err) {
      if (prev) this.data.__profiles[userId] = prev;
      else delete this.data.__profiles[userId];
      throw err;
    }
    return this._mapProfileRow(base, false);
  }

  async deleteProfile(rawUserId) {
    await this.ensureReady();
    this.requireStorage();
    const userId = String(rawUserId || '').trim();
    if (!userId) return false;

    if (this.pool) {
      // Before the profile goes, because its client links cascade with it.
      for (const table of ['draft_challenge_results', 'draft_challenges', 'match_participants']) {
        await this.pool.query(
          `DELETE FROM ${table} WHERE user_id = $1
             OR client_id IN (SELECT client_id FROM user_client_links WHERE user_id = $1)`,
          [userId]
        );
      }
      await this.pool.query(
        `DELETE FROM player_sources
         WHERE client_id IN (SELECT client_id FROM user_client_links WHERE user_id = $1)`,
        [userId]
      );
      const res = await this.pool.query(`DELETE FROM profiles WHERE user_id = $1`, [userId]);
      await this.pool.query(`DELETE FROM user_daily_activity WHERE user_id = $1`, [userId]).catch(() => {});
      await this.pool.query(`DELETE FROM user_streaks WHERE user_id = $1`, [userId]).catch(() => {});
      await this.pool.query(`DELETE FROM user_milestones WHERE user_id = $1`, [userId]).catch(() => {});
      await this.pool.query(`DELETE FROM share_compare_tokens WHERE user_id = $1`, [userId]).catch(() => {});
      return (res.rowCount || 0) > 0;
    }

    if (!this.data.__profiles || !this.data.__profiles[userId]) return false;
    const snapshot = structuredClone(this.data);
    const isOwn = (row) => row.userId === userId || this.data.__userClientLinks?.[row.clientId]?.userId === userId;
    for (const [id, challenge] of Object.entries(this.data.__draftChallenges || {})) {
      if (isOwn(challenge)) delete this.data.__draftChallenges[id];
      else challenge.results = challenge.results.filter((row) => !isOwn(row));
    }
    if (this.data.__matchParticipants) this.data.__matchParticipants = this.data.__matchParticipants.filter((row) => !isOwn(row));
    if (this.data.__playerSources && this.data.__userClientLinks) {
      for (const [cid, link] of Object.entries(this.data.__userClientLinks)) {
        if (link?.userId === userId) delete this.data.__playerSources[cid];
      }
    }
    delete this.data.__profiles[userId];
    if (this.data.__userClientLinks) {
      for (const [cid, link] of Object.entries(this.data.__userClientLinks)) {
        if (link?.userId === userId) delete this.data.__userClientLinks[cid];
      }
    }
    if (this.data.__userDailyActivity) delete this.data.__userDailyActivity[`u:${userId}`];
    if (this.data.__userStreaks) delete this.data.__userStreaks[`u:${userId}`];
    if (this.data.__userMilestones) {
      for (const [mid, m] of Object.entries(this.data.__userMilestones)) {
        if (m?.userId === userId) delete this.data.__userMilestones[mid];
      }
    }
    if (this.data.__shareCompareTokens) {
      for (const [tok, row] of Object.entries(this.data.__shareCompareTokens)) {
        if (row?.userId === userId) delete this.data.__shareCompareTokens[tok];
      }
    }
    try {
      this._save();
    } catch (err) {
      this.data = snapshot;
      throw err;
    }
    return true;
  }

  async getClientLink(rawClientId) {
    await this.ensureReady();
    this.requireStorage();
    const clientId = String(rawClientId || '').trim();
    if (!clientId) return null;

    if (this.pool) {
      const res = await this.pool.query(
        `SELECT client_id, user_id, claimed_at FROM user_client_links WHERE client_id = $1`,
        [clientId]
      );
      const row = res.rows[0];
      return row ? { clientId: row.client_id, userId: row.user_id, claimedAt: Number(row.claimed_at || 0) } : null;
    }

    const row = this.data.__userClientLinks?.[clientId];
    return row ? { clientId: row.clientId, userId: row.userId, claimedAt: Number(row.claimedAt || 0) } : null;
  }

  _ownerKey({ userId = null, clientId = null }) {
    const cleanUid = userId ? String(userId).trim() : '';
    if (cleanUid) return { ownerKey: `u:${cleanUid}`, userId: cleanUid, clientId: clientId ? sanitizeClientId(clientId) : null };
    const cleanCid = clientId ? sanitizeClientId(clientId) : '';
    if (!cleanCid) return null;
    return { ownerKey: `g:${cleanCid}`, userId: null, clientId: cleanCid };
  }

  async _upsertStreakCachePg(connection, { ownerKey, userId, clientId, streak, todayDate }) {
    const now = Date.now();
    await connection.query(
      `INSERT INTO user_streaks
         (owner_key, user_id, client_id, current_streak, max_streak, total_active_days, monthly_active_days,
          timeouts_available, timeout_progress, play_in, computed_for_date, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)
       ON CONFLICT (owner_key) DO UPDATE SET
         user_id = COALESCE(EXCLUDED.user_id, user_streaks.user_id),
         client_id = COALESCE(EXCLUDED.client_id, user_streaks.client_id),
         current_streak = EXCLUDED.current_streak,
         max_streak = EXCLUDED.max_streak,
         total_active_days = EXCLUDED.total_active_days,
         monthly_active_days = EXCLUDED.monthly_active_days,
         timeouts_available = EXCLUDED.timeouts_available,
         timeout_progress = EXCLUDED.timeout_progress,
         play_in = EXCLUDED.play_in,
         computed_for_date = EXCLUDED.computed_for_date,
         updated_at = EXCLUDED.updated_at`,
      [
        ownerKey, userId, clientId,
        streak.currentStreak, streak.maxStreak, streak.totalActiveDays, streak.monthlyActiveDays,
        streak.timeoutsAvailable, streak.timeoutProgress,
        JSON.stringify(streak.playIn || {}), todayDate, now,
      ]
    );
  }

  async recordDailyActivity({ userId = null, clientId = null, dateKey, mode, todayDate = getTodayDateKey(), graceDate = getEasternGraceDate() }) {
    await this.ensureReady();
    this.requireStorage();
    const owner = this._ownerKey({ userId, clientId });
    if (!owner) return computeUnifiedStreak([], { todayDate, graceDate });
    const cleanDate = sanitizeDateKey(dateKey);
    const didF24 = mode === 'final24';
    const didDyn = mode === 'dynasty';
    const didLive = mode === 'liveDraft';
    if (!didF24 && !didDyn && !didLive) return this.getDailyStreak({ userId, clientId, todayDate, graceDate });
    const now = Date.now();

    if (this.pool) {
      const connection = await this.pool.connect();
      try {
        await connection.query('BEGIN');
        await connection.query(
          `INSERT INTO user_daily_activity (owner_key, date_key, user_id, client_id, did_final24, did_dynasty, did_live_draft, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (owner_key, date_key) DO UPDATE SET
             user_id = COALESCE(EXCLUDED.user_id, user_daily_activity.user_id),
             client_id = COALESCE(EXCLUDED.client_id, user_daily_activity.client_id),
             did_final24 = user_daily_activity.did_final24 OR EXCLUDED.did_final24,
             did_dynasty = user_daily_activity.did_dynasty OR EXCLUDED.did_dynasty,
             did_live_draft = user_daily_activity.did_live_draft OR EXCLUDED.did_live_draft,
             updated_at = EXCLUDED.updated_at`,
          [owner.ownerKey, cleanDate, owner.userId, owner.clientId, didF24, didDyn, didLive, now]
        );
        const { rows } = await connection.query(
          `SELECT date_key, did_final24, did_dynasty, did_live_draft FROM user_daily_activity WHERE owner_key = $1`,
          [owner.ownerKey]
        );
        const streak = computeUnifiedStreak(rows, { todayDate, graceDate });
        await this._upsertStreakCachePg(connection, { ...owner, streak, todayDate });
        await connection.query('COMMIT');
        return streak;
      } catch (err) {
        await connection.query('ROLLBACK');
        throw err;
      } finally {
        connection.release();
      }
    }

    const snapshot = structuredClone(this.data);
    this.data.__userDailyActivity ??= {};
    this.data.__userStreaks ??= {};
    this.data.__userDailyActivity[owner.ownerKey] ??= {};
    const prev = this.data.__userDailyActivity[owner.ownerKey][cleanDate] || {
      dateKey: cleanDate,
      userId: owner.userId,
      clientId: owner.clientId,
      didFinal24: false,
      didDynasty: false,
      didLiveDraft: false,
    };
    this.data.__userDailyActivity[owner.ownerKey][cleanDate] = {
      ...prev,
      userId: prev.userId || owner.userId,
      clientId: prev.clientId || owner.clientId,
      didFinal24: Boolean(prev.didFinal24 || didF24),
      didDynasty: Boolean(prev.didDynasty || didDyn),
      didLiveDraft: Boolean(prev.didLiveDraft || didLive),
      updatedAt: now,
    };
    const rows = Object.values(this.data.__userDailyActivity[owner.ownerKey]);
    const streak = computeUnifiedStreak(rows, { todayDate, graceDate });
    this.data.__userStreaks[owner.ownerKey] = {
      ownerKey: owner.ownerKey,
      userId: owner.userId,
      clientId: owner.clientId,
      ...streak,
      computedForDate: todayDate,
      updatedAt: now,
    };
    try { this._save(); } catch (err) { this.data = snapshot; throw err; }
    return streak;
  }

  async getDailyStreak({ userId = null, clientId = null, todayDate = getTodayDateKey(), graceDate = getEasternGraceDate() }) {
    await this.ensureReady();
    this.requireStorage();
    const owner = this._ownerKey({ userId, clientId });
    if (!owner) return computeUnifiedStreak([], { todayDate, graceDate });

    if (this.pool) {
      const { rows } = await this.pool.query(
        `SELECT date_key, did_final24, did_dynasty, did_live_draft FROM user_daily_activity WHERE owner_key = $1`,
        [owner.ownerKey]
      );
      const streak = computeUnifiedStreak(rows, { todayDate, graceDate });
      if (rows.length > 0) {
        const cached = await this.pool.query(
          `SELECT computed_for_date FROM user_streaks WHERE owner_key = $1`,
          [owner.ownerKey]
        );
        if (cached.rows[0]?.computed_for_date !== todayDate) {
          await this._upsertStreakCachePg(this.pool, { ...owner, streak, todayDate }).catch(() => {});
        }
      }
      return streak;
    }

    const bucket = this.data.__userDailyActivity?.[owner.ownerKey] || {};
    const rows = Object.values(bucket);
    const streak = computeUnifiedStreak(rows, { todayDate, graceDate });
    if (rows.length > 0) {
      this.data.__userStreaks ??= {};
      this.data.__userStreaks[owner.ownerKey] = {
        ownerKey: owner.ownerKey,
        userId: owner.userId,
        clientId: owner.clientId,
        ...streak,
        computedForDate: todayDate,
        updatedAt: Date.now(),
      };
    }
    return streak;
  }

  async claimGuestIntoAccount({
    userId: rawUserId,
    clientId: rawClientId,
    claimIpHash = '',
    todayDateKey = getTodayDateKey(),
    graceDateKey = getEasternGraceDate(),
  }) {
    await this.ensureReady();
    this.requireStorage();
    const userId = String(rawUserId || '').trim();
    const clientId = sanitizeClientId(rawClientId);
    if (!userId || !clientId) {
      return { ok: false, error: 'Missing account or guest identifier.' };
    }
    const now = Date.now();
    const activeDates = new Set([todayDateKey, graceDateKey]);
    const userOwnerKey = `u:${userId}`;
    const guestOwnerKey = `g:${clientId}`;

    if (this.pool) {
      const connection = await this.pool.connect();
      try {
        await connection.query('BEGIN');
        await connection.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [userId]);

        await connection.query(
          `INSERT INTO profiles (user_id, display_name, avatar_url, created_at, updated_at)
           VALUES ($1, 'Hooper', '', $2, $2) ON CONFLICT (user_id) DO NOTHING`,
          [userId, now]
        );

        const existingLinkRes = await connection.query(
          `SELECT client_id, user_id FROM user_client_links WHERE client_id = $1 FOR UPDATE`,
          [clientId]
        );
        const existingLink = existingLinkRes.rows[0] || null;
        if (existingLink && existingLink.user_id !== userId) {
          const { rows: actRows } = await connection.query(
            `SELECT date_key, did_final24, did_dynasty, did_live_draft FROM user_daily_activity WHERE owner_key = $1`,
            [userOwnerKey]
          );
          const streak = computeUnifiedStreak(actRows, { todayDate: todayDateKey, graceDate: graceDateKey });
          await connection.query('COMMIT');
          return { ok: true, claimed: false, alreadyClaimedByOther: true, mergedConflict: false, streak };
        }

        const wasAlreadyLinked = Boolean(existingLink && existingLink.user_id === userId);
        if (!wasAlreadyLinked) {
          const countRes = await connection.query(
            `SELECT count(*)::int AS cnt FROM user_client_links WHERE user_id = $1`,
            [userId]
          );
          if (Number(countRes.rows[0]?.cnt || 0) >= 5) {
            await connection.query('COMMIT');
            return {
              ok: false,
              deviceCapReached: true,
              error: 'You have reached the 5-device link limit for this account.',
            };
          }
          await connection.query(
            `INSERT INTO user_client_links (client_id, user_id, claimed_at, claim_ip_hash)
             VALUES ($1, $2, $3, $4)`,
            [clientId, userId, now, String(claimIpHash || '').slice(0, 64)]
          );
        }

        let mergedConflict = false;
        const supersededModesByDate = new Map();
        const markSuperseded = (dk, modeName) => {
          if (activeDates.has(dk)) mergedConflict = true;
          if (!supersededModesByDate.has(dk)) supersededModesByDate.set(dk, new Set());
          supersededModesByDate.get(dk).add(modeName);
        };
        const backfilledActivity = [];

        // 1. ranked_final24_attempts
        const f24Guest = await connection.query(
          `SELECT date_key, state FROM ranked_final24_attempts
           WHERE client_id = $1 AND superseded_by_merge = FALSE AND (user_id IS NULL OR user_id <> $2) FOR UPDATE`,
          [clientId, userId]
        );
        for (const row of f24Guest.rows) {
          const acctRow = await connection.query(
            `SELECT 1 FROM ranked_final24_attempts
             WHERE date_key = $1 AND user_id = $2 AND superseded_by_merge = FALSE LIMIT 1`,
            [row.date_key, userId]
          );
          if (acctRow.rowCount > 0) {
            await connection.query(
              `UPDATE ranked_final24_attempts SET superseded_by_merge = TRUE WHERE date_key = $1 AND client_id = $2`,
              [row.date_key, clientId]
            );
            markSuperseded(row.date_key, 'final24');
          } else {
            await connection.query(
              `UPDATE ranked_final24_attempts SET user_id = $3 WHERE date_key = $1 AND client_id = $2`,
              [row.date_key, clientId, userId]
            );
            if (row.state?.status === 'complete' || (row.state?.version === 'f24-draft-run-v1' && Array.isArray(row.state?.plays) && row.state.plays.length > 0)) {
              backfilledActivity.push({ dateKey: row.date_key, mode: 'final24' });
            }
          }
        }

        // 2. ranked_dynasty_attempts
        const dynGuest = await connection.query(
          `SELECT date_key, state FROM ranked_dynasty_attempts
           WHERE client_id = $1 AND superseded_by_merge = FALSE AND (user_id IS NULL OR user_id <> $2) FOR UPDATE`,
          [clientId, userId]
        );
        for (const row of dynGuest.rows) {
          const acctRow = await connection.query(
            `SELECT 1 FROM ranked_dynasty_attempts
             WHERE date_key = $1 AND user_id = $2 AND superseded_by_merge = FALSE LIMIT 1`,
            [row.date_key, userId]
          );
          if (acctRow.rowCount > 0) {
            await connection.query(
              `UPDATE ranked_dynasty_attempts SET superseded_by_merge = TRUE WHERE date_key = $1 AND client_id = $2`,
              [row.date_key, clientId]
            );
            markSuperseded(row.date_key, 'dynasty');
          } else {
            await connection.query(
              `UPDATE ranked_dynasty_attempts SET user_id = $3 WHERE date_key = $1 AND client_id = $2`,
              [row.date_key, clientId, userId]
            );
            if (isDynastyR1Won(row.state)) backfilledActivity.push({ dateKey: row.date_key, mode: 'dynasty' });
          }
        }

        await connection.query('UPDATE match_participants SET user_id = $2 WHERE client_id = $1 AND user_id IS NULL', [clientId, userId]);

        // 3. ranked_daily_runs
        const runGuest = await connection.query(
          `SELECT mode, date_key FROM ranked_daily_runs
           WHERE client_id = $1 AND superseded_by_merge = FALSE AND (user_id IS NULL OR user_id <> $2) FOR UPDATE`,
          [clientId, userId]
        );
        for (const row of runGuest.rows) {
          const acctRow = await connection.query(
            `SELECT 1 FROM ranked_daily_runs
             WHERE mode = $1 AND date_key = $2 AND user_id = $3 AND superseded_by_merge = FALSE LIMIT 1`,
            [row.mode, row.date_key, userId]
          );
          if (acctRow.rowCount > 0) {
            await connection.query(
              `UPDATE ranked_daily_runs SET superseded_by_merge = TRUE WHERE mode = $1 AND date_key = $2 AND client_id = $3`,
              [row.mode, row.date_key, clientId]
            );
            if (row.mode === 'dynasty') markSuperseded(row.date_key, 'dynasty');
          } else {
            await connection.query(
              `UPDATE ranked_daily_runs SET user_id = $4 WHERE mode = $1 AND date_key = $2 AND client_id = $3`,
              [row.mode, row.date_key, clientId, userId]
            );
          }
        }

        // 4. final24_leaderboard_entries
        const f24LbGuest = await connection.query(
          `SELECT date_key, scope_key FROM final24_leaderboard_entries
           WHERE client_id = $1 AND superseded_by_merge = FALSE AND (user_id IS NULL OR user_id <> $2) FOR UPDATE`,
          [clientId, userId]
        );
        for (const row of f24LbGuest.rows) {
          const acctRow = await connection.query(
            `SELECT 1 FROM final24_leaderboard_entries
             WHERE date_key = $1 AND scope_key = $2 AND user_id = $3 AND superseded_by_merge = FALSE LIMIT 1`,
            [row.date_key, row.scope_key, userId]
          );
          if (acctRow.rowCount > 0) {
            await connection.query(
              `UPDATE final24_leaderboard_entries SET superseded_by_merge = TRUE
               WHERE date_key = $1 AND scope_key = $2 AND client_id = $3`,
              [row.date_key, row.scope_key, clientId]
            );
            markSuperseded(row.date_key, 'final24');
          } else {
            await connection.query(
              `UPDATE final24_leaderboard_entries SET user_id = $4
               WHERE date_key = $1 AND scope_key = $2 AND client_id = $3`,
              [row.date_key, row.scope_key, clientId, userId]
            );
          }
        }

        // 5. daily_leaderboard_entries
        const dailyLbGuest = await connection.query(
          `SELECT mode, date_key, scope_key FROM daily_leaderboard_entries
           WHERE client_id = $1 AND superseded_by_merge = FALSE AND (user_id IS NULL OR user_id <> $2) FOR UPDATE`,
          [clientId, userId]
        );
        for (const row of dailyLbGuest.rows) {
          const acctRow = await connection.query(
            `SELECT 1 FROM daily_leaderboard_entries
             WHERE mode = $1 AND date_key = $2 AND scope_key = $3 AND user_id = $4 AND superseded_by_merge = FALSE LIMIT 1`,
            [row.mode, row.date_key, row.scope_key, userId]
          );
          if (acctRow.rowCount > 0) {
            await connection.query(
              `UPDATE daily_leaderboard_entries SET superseded_by_merge = TRUE
               WHERE mode = $1 AND date_key = $2 AND scope_key = $3 AND client_id = $4`,
              [row.mode, row.date_key, row.scope_key, clientId]
            );
            if (row.mode === 'dynasty') markSuperseded(row.date_key, 'dynasty');
          } else {
            await connection.query(
              `UPDATE daily_leaderboard_entries SET user_id = $5
               WHERE mode = $1 AND date_key = $2 AND scope_key = $3 AND client_id = $4`,
              [row.mode, row.date_key, row.scope_key, clientId, userId]
            );
          }
        }

        // 6. Claim unclaimed guest milestones (skip duplicates of same kind+date_key)
        const guestMilestones = await connection.query(
          `SELECT id, kind, date_key FROM user_milestones WHERE client_id = $1 AND user_id IS NULL FOR UPDATE`,
          [clientId]
        );
        for (const row of guestMilestones.rows) {
          const existsForUser = await connection.query(
            `SELECT 1 FROM user_milestones WHERE user_id = $1 AND kind = $2 AND date_key = $3 LIMIT 1`,
            [userId, row.kind, row.date_key]
          );
          if (existsForUser.rowCount > 0) {
            await connection.query(`DELETE FROM user_milestones WHERE id = $1`, [row.id]);
          } else {
            await connection.query(`UPDATE user_milestones SET user_id = $1 WHERE id = $2`, [userId, row.id]);
          }
        }

        // 7. Union user_daily_activity (past days union all; active days skip superseded modes)
        const guestActivity = await connection.query(
          `SELECT date_key, did_final24, did_dynasty, did_live_draft FROM user_daily_activity WHERE owner_key = $1`,
          [guestOwnerKey]
        );
        for (const row of guestActivity.rows) {
          const isAct = activeDates.has(row.date_key);
          const sup = isAct ? supersededModesByDate.get(row.date_key) : null;
          const f24 = Boolean(row.did_final24) && !(sup && sup.has('final24'));
          const dyn = Boolean(row.did_dynasty) && !(sup && sup.has('dynasty'));
          const live = Boolean(row.did_live_draft);
          if (!f24 && !dyn && !live) continue;
          await connection.query(
            `INSERT INTO user_daily_activity (owner_key, date_key, user_id, client_id, did_final24, did_dynasty, did_live_draft, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             ON CONFLICT (owner_key, date_key) DO UPDATE SET
               user_id = EXCLUDED.user_id,
               did_final24 = user_daily_activity.did_final24 OR EXCLUDED.did_final24,
               did_dynasty = user_daily_activity.did_dynasty OR EXCLUDED.did_dynasty,
               did_live_draft = user_daily_activity.did_live_draft OR EXCLUDED.did_live_draft,
               updated_at = EXCLUDED.updated_at`,
            [userOwnerKey, row.date_key, userId, clientId, f24, dyn, live, now]
          );
        }

        for (const bf of backfilledActivity) {
          await connection.query(
            `INSERT INTO user_daily_activity (owner_key, date_key, user_id, client_id, did_final24, did_dynasty, did_live_draft, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,FALSE,$7)
             ON CONFLICT (owner_key, date_key) DO UPDATE SET
               user_id = EXCLUDED.user_id,
               did_final24 = user_daily_activity.did_final24 OR EXCLUDED.did_final24,
               did_dynasty = user_daily_activity.did_dynasty OR EXCLUDED.did_dynasty,
               updated_at = EXCLUDED.updated_at`,
            [userOwnerKey, bf.dateKey, userId, clientId, bf.mode === 'final24', bf.mode === 'dynasty', now]
          );
        }

        const { rows: finalAct } = await connection.query(
          `SELECT date_key, did_final24, did_dynasty, did_live_draft FROM user_daily_activity WHERE owner_key = $1`,
          [userOwnerKey]
        );
        const streak = computeUnifiedStreak(finalAct, { todayDate: todayDateKey, graceDate: graceDateKey });
        await this._upsertStreakCachePg(connection, { ownerKey: userOwnerKey, userId, clientId, streak, todayDate: todayDateKey });

        const { rows: msRows } = await connection.query(
          `SELECT id, user_id, client_id, kind, date_key, meta, created_at
           FROM user_milestones WHERE user_id = $1 ORDER BY created_at DESC`,
          [userId]
        );
        const milestones = msRows.map((r) => this._mapMilestoneRow(r, true));

        await connection.query('COMMIT');
        return { ok: true, claimed: !wasAlreadyLinked, mergedConflict, streak, milestones };
      } catch (err) {
        await connection.query('ROLLBACK');
        throw err;
      } finally {
        connection.release();
      }
    }

    // Local JSON fallback with exact atomic parity
    const snapshot = structuredClone(this.data);
    this.data.__profiles ??= {};
    this.data.__profiles[userId] ??= {
      userId,
      displayName: 'Hooper',
      avatarUrl: '',
      handle: null,
      jerseyConfig: {},
      pinnedBanners: [],
      preferences: {},
      isPublic: false,
      createdAt: now,
      updatedAt: now,
    };
    this.data.__userClientLinks ??= {};
    this.data.__userDailyActivity ??= {};
    this.data.__userStreaks ??= {};

    const existingLink = this.data.__userClientLinks[clientId];
    if (existingLink && existingLink.userId !== userId) {
      const rows = Object.values(this.data.__userDailyActivity[userOwnerKey] || {});
      const streak = computeUnifiedStreak(rows, { todayDate: todayDateKey, graceDate: graceDateKey });
      return { ok: true, claimed: false, alreadyClaimedByOther: true, mergedConflict: false, streak };
    }
    const wasAlreadyLinked = Boolean(existingLink && existingLink.userId === userId);
    if (!wasAlreadyLinked) {
      const linkedCount = Object.values(this.data.__userClientLinks).filter((l) => l?.userId === userId).length;
      if (linkedCount >= 5) {
        return {
          ok: false,
          deviceCapReached: true,
          error: 'You have reached the 5-device link limit for this account.',
        };
      }
      this.data.__userClientLinks[clientId] = {
        clientId,
        userId,
        claimedAt: now,
        claimIpHash: String(claimIpHash || '').slice(0, 64),
      };
    }

    let mergedConflict = false;
    const supersededModesByDate = new Map();
    const markSuperseded = (dk, modeName) => {
      if (activeDates.has(dk)) mergedConflict = true;
      if (!supersededModesByDate.has(dk)) supersededModesByDate.set(dk, new Set());
      supersededModesByDate.get(dk).add(modeName);
    };
    const backfilledActivity = [];

    for (const row of this.data.__matchParticipants || []) if (row.clientId === clientId) row.userId ??= userId;

    // 1. _final24Attempts
    this.data._final24Attempts ??= {};
    this.data._final24Meta ??= {};
    for (const [k, state] of Object.entries(this.data._final24Attempts)) {
      const sep = k.indexOf(':');
      if (sep <= 0) continue;
      const dk = k.slice(0, sep);
      const cid = k.slice(sep + 1);
      if (cid !== clientId) continue;
      const meta = this.data._final24Meta[k] || {};
      if (meta.supersededByMerge || meta.userId === userId) continue;
      const hasAcct = Object.keys(this.data._final24Attempts).some((ok) => {
        if (!ok.startsWith(`${dk}:`)) return false;
        const m = this.data._final24Meta[ok];
        return m?.userId === userId && !m?.supersededByMerge;
      });
      if (hasAcct) {
        this.data._final24Meta[k] = { ...meta, supersededByMerge: true };
        markSuperseded(dk, 'final24');
      } else {
        this.data._final24Meta[k] = { ...meta, userId, supersededByMerge: false };
        if (state?.status === 'complete' || (state?.version === 'f24-draft-run-v1' && Array.isArray(state?.plays) && state.plays.length > 0)) {
          backfilledActivity.push({ dateKey: dk, mode: 'final24' });
        }
      }
    }

    // 2. _dynastyAttempts
    this.data._dynastyAttempts ??= {};
    this.data._dynastyMeta ??= {};
    for (const [k, state] of Object.entries(this.data._dynastyAttempts)) {
      const sep = k.indexOf(':');
      if (sep <= 0) continue;
      const dk = k.slice(0, sep);
      const cid = k.slice(sep + 1);
      if (cid !== clientId) continue;
      const meta = this.data._dynastyMeta[k] || {};
      if (meta.supersededByMerge || meta.userId === userId) continue;
      const hasAcct = Object.keys(this.data._dynastyAttempts).some((ok) => {
        if (!ok.startsWith(`${dk}:`)) return false;
        const m = this.data._dynastyMeta[ok];
        return m?.userId === userId && !m?.supersededByMerge;
      });
      if (hasAcct) {
        this.data._dynastyMeta[k] = { ...meta, supersededByMerge: true };
        markSuperseded(dk, 'dynasty');
      } else {
        this.data._dynastyMeta[k] = { ...meta, userId, supersededByMerge: false };
        if (isDynastyR1Won(state)) backfilledActivity.push({ dateKey: dk, mode: 'dynasty' });
      }
    }

    // 3. _rankedRuns
    this.data._rankedRuns ??= {};
    for (const [k, val] of Object.entries(this.data._rankedRuns)) {
      const parts = k.split(':');
      if (parts.length < 3) continue;
      const modeName = parts[0];
      const dk = parts[1];
      const cid = parts.slice(2).join(':');
      if (cid !== clientId || val?.supersededByMerge || val?.userId === userId) continue;
      const hasAcct = Object.entries(this.data._rankedRuns).some(([ok, ov]) =>
        ok.startsWith(`${modeName}:${dk}:`) && ov?.userId === userId && !ov?.supersededByMerge
      );
      if (hasAcct) {
        val.supersededByMerge = true;
        if (modeName === 'dynasty') markSuperseded(dk, 'dynasty');
      } else {
        val.userId = userId;
        val.supersededByMerge = false;
      }
    }

    // 4 & 5. final24 and daily leaderboard entries
    for (const modeName of ['final24', 'dynasty', 'deep-cut']) {
      const dates = this.data[modeName];
      if (!dates || typeof dates !== 'object') continue;
      for (const [dk, scopes] of Object.entries(dates)) {
        if (!scopes || typeof scopes !== 'object') continue;
        for (const entries of Object.values(scopes)) {
          if (!Array.isArray(entries)) continue;
          const guestEntry = entries.find((e) => !e.seeded && !e.supersededByMerge && e.clientId === clientId && e.userId !== userId);
          if (!guestEntry) continue;
          const acctEntry = entries.find((e) => !e.seeded && !e.supersededByMerge && e.userId === userId);
          if (acctEntry) {
            guestEntry.supersededByMerge = true;
            if (modeName === 'final24' || modeName === 'dynasty') markSuperseded(dk, modeName);
          } else {
            guestEntry.userId = userId;
          }
        }
      }
    }

    // 6. Claim unclaimed guest milestones
    this.data.__userMilestones ??= {};
    for (const [mid, m] of Object.entries(this.data.__userMilestones)) {
      if (!m || m.userId || m.clientId !== clientId) continue;
      const dup = Object.values(this.data.__userMilestones).some(
        (other) => other && other.userId === userId && other.kind === m.kind && other.dateKey === m.dateKey
      );
      if (dup) {
        delete this.data.__userMilestones[mid];
      } else {
        m.userId = userId;
      }
    }

    // 7. Union activity
    this.data.__userDailyActivity[userOwnerKey] ??= {};
    const guestAct = this.data.__userDailyActivity[guestOwnerKey] || {};
    for (const row of Object.values(guestAct)) {
      const dk = row.dateKey;
      const isAct = activeDates.has(dk);
      const sup = isAct ? supersededModesByDate.get(dk) : null;
      const f24 = Boolean(row.didFinal24) && !(sup && sup.has('final24'));
      const dyn = Boolean(row.didDynasty) && !(sup && sup.has('dynasty'));
      const live = Boolean(row.didLiveDraft);
      if (!f24 && !dyn && !live) continue;
      const prev = this.data.__userDailyActivity[userOwnerKey][dk] || {
        dateKey: dk, userId, clientId, didFinal24: false, didDynasty: false, didLiveDraft: false,
      };
      this.data.__userDailyActivity[userOwnerKey][dk] = {
        ...prev,
        userId,
        didFinal24: Boolean(prev.didFinal24 || f24),
        didDynasty: Boolean(prev.didDynasty || dyn),
        didLiveDraft: Boolean(prev.didLiveDraft || live),
        updatedAt: now,
      };
    }

    for (const bf of backfilledActivity) {
      const prev = this.data.__userDailyActivity[userOwnerKey][bf.dateKey] || {
        dateKey: bf.dateKey, userId, clientId, didFinal24: false, didDynasty: false, didLiveDraft: false,
      };
      this.data.__userDailyActivity[userOwnerKey][bf.dateKey] = {
        ...prev,
        userId,
        didFinal24: Boolean(prev.didFinal24 || bf.mode === 'final24'),
        didDynasty: Boolean(prev.didDynasty || bf.mode === 'dynasty'),
        updatedAt: now,
      };
    }

    const finalRows = Object.values(this.data.__userDailyActivity[userOwnerKey]);
    const streak = computeUnifiedStreak(finalRows, { todayDate: todayDateKey, graceDate: graceDateKey });
    this.data.__userStreaks[userOwnerKey] = {
      ownerKey: userOwnerKey,
      userId,
      clientId,
      ...streak,
      computedForDate: todayDateKey,
      updatedAt: now,
    };

    try { this._save(); } catch (err) { this.data = snapshot; throw err; }
    const milestones = Object.values(this.data.__userMilestones || {})
      .filter((m) => m && m.userId === userId)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map((m) => this._mapMilestoneRow(m, false));
    return { ok: true, claimed: !wasAlreadyLinked, mergedConflict, streak, milestones };
  }

  _mapMilestoneRow(row, fromPg = false) {
    if (!row) return null;
    const meta = row.meta && typeof row.meta === 'object' && !Array.isArray(row.meta) ? row.meta : {};
    return {
      id: row.id,
      userId: (fromPg ? row.user_id : row.userId) || null,
      clientId: (fromPg ? row.client_id : row.clientId) || null,
      kind: row.kind,
      dateKey: fromPg ? row.date_key : row.dateKey,
      meta,
      createdAt: Number((fromPg ? row.created_at : row.createdAt) || 0),
    };
  }

  async listMilestones({ userId = null, clientId = null } = {}) {
    await this.ensureReady();
    this.requireStorage();
    const cleanUid = userId ? String(userId).trim() : '';
    const cleanCid = clientId ? sanitizeClientId(clientId) : '';
    if (!cleanUid && !cleanCid) return [];

    if (this.pool) {
      if (cleanUid) {
        const res = await this.pool.query(
          `SELECT id, user_id, client_id, kind, date_key, meta, created_at
           FROM user_milestones WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
          [cleanUid]
        );
        return res.rows.map((r) => this._mapMilestoneRow(r, true));
      }
      const res = await this.pool.query(
        `SELECT id, user_id, client_id, kind, date_key, meta, created_at
         FROM user_milestones WHERE client_id = $1 AND user_id IS NULL ORDER BY created_at DESC LIMIT 100`,
        [cleanCid]
      );
      return res.rows.map((r) => this._mapMilestoneRow(r, true));
    }

    const all = Object.values(this.data.__userMilestones || {});
    return all
      .filter((m) => {
        if (!m) return false;
        if (cleanUid) return m.userId === cleanUid;
        return !m.userId && m.clientId === cleanCid;
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 100)
      .map((m) => this._mapMilestoneRow(m, false));
  }

  async recordDynastyMilestones({
    userId = null,
    clientId = null,
    dateKey,
    rings = 0,
    totalWins = 0,
    totalLosses = 0,
    lineup = [],
    houseRule = '',
    boardLayout = '',
    houseRuleId = '',
    boardLayoutId = '',
    challengeNumber = 0,
  }) {
    await this.ensureReady();
    this.requireStorage();
    const ringCount = Math.max(0, Math.round(Number(rings) || 0));
    if (ringCount < 1) return this.listMilestones({ userId, clientId });
    const cleanUid = userId ? String(userId).trim() : null;
    const cleanCid = clientId ? sanitizeClientId(clientId) : null;
    if (!cleanUid && !cleanCid) return [];
    const cleanDate = sanitizeDateKey(dateKey);

    const kinds = [];
    if (ringCount >= 1) kinds.push('dynasty_ring_1');
    if (ringCount >= 2) kinds.push('dynasty_back_to_back');
    if (ringCount >= 3) kinds.push('dynasty_3peat');
    if (ringCount >= 5) kinds.push('dynasty_5ring');

    const safeLineup = Array.isArray(lineup)
      ? lineup.slice(0, 5).map((p) => ({
          id: String(p?.id || '').slice(0, 64),
          name: String(p?.name || '').slice(0, 48),
          seasonLabel: p?.seasonLabel ? String(p.seasonLabel).slice(0, 24) : '',
          pos: String(p?.slot || p?.boardPos || p?.primaryPos || p?.pos || '').slice(0, 8),
          capCost: Number.isFinite(Number(p?.capCost)) ? Math.max(0, Math.round(Number(p.capCost))) : null,
          team: String(p?.team || '').slice(0, 8),
          teamColor: String(p?.teamColor || '#1D4ED8').slice(0, 16),
          secondaryColor: String(p?.secondaryColor || '#111827').slice(0, 16),
          jersey: String(p?.jersey || '0').slice(0, 4),
        }))
      : [];

    const meta = {
      rings: ringCount,
      record: `${Math.max(0, Math.round(Number(totalWins) || 0))}-${Math.max(0, Math.round(Number(totalLosses) || 0))}`,
      houseRule: String(houseRule || '').slice(0, 64),
      boardLayout: String(boardLayout || '').slice(0, 64),
      houseRuleId: String(houseRuleId || '').slice(0, 16),
      boardLayoutId: String(boardLayoutId || '').slice(0, 16),
      challengeNumber: Number(challengeNumber) || getDailyChallengeNumber(cleanDate),
      lineup: safeLineup,
    };
    const now = Date.now();
    const ownerSuffix = cleanUid ? `u_${cleanUid}` : `g_${cleanCid}`;

    if (this.pool) {
      for (let i = 0; i < kinds.length; i++) {
        const kind = kinds[i];
        const exists = cleanUid
          ? await this.pool.query(
              `SELECT id FROM user_milestones WHERE user_id = $1 AND kind = $2 AND date_key = $3 LIMIT 1`,
              [cleanUid, kind, cleanDate]
            )
          : await this.pool.query(
              `SELECT id FROM user_milestones WHERE user_id IS NULL AND client_id = $1 AND kind = $2 AND date_key = $3 LIMIT 1`,
              [cleanCid, kind, cleanDate]
            );
        if (exists.rowCount > 0) {
          await this.pool.query(
            `UPDATE user_milestones SET meta = $2::jsonb WHERE id = $1 AND COALESCE((meta->>'rings')::int, 0) < $3`,
            [exists.rows[0].id, JSON.stringify(meta), ringCount]
          );
          continue;
        }
        const id = `${kind}:${cleanDate}:${ownerSuffix}`.slice(0, 80);
        await this.pool.query(
          `INSERT INTO user_milestones (id, user_id, client_id, kind, date_key, meta, created_at)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
           ON CONFLICT (id) DO NOTHING`,
          [id, cleanUid, cleanCid, kind, cleanDate, JSON.stringify(meta), now + i]
        );
      }
      return this.listMilestones({ userId: cleanUid, clientId: cleanCid });
    }

    const snapshot = structuredClone(this.data);
    this.data.__userMilestones ??= {};
    let dirty = false;
    for (let i = 0; i < kinds.length; i++) {
      const kind = kinds[i];
      const existing = Object.values(this.data.__userMilestones).find((m) =>
        m &&
        m.kind === kind &&
        m.dateKey === cleanDate &&
        (cleanUid ? m.userId === cleanUid : (!m.userId && m.clientId === cleanCid))
      );
      if (existing) {
        if ((Number(existing.meta?.rings) || 0) < ringCount) {
          existing.meta = meta;
          dirty = true;
        }
        continue;
      }
      const id = `${kind}:${cleanDate}:${ownerSuffix}`.slice(0, 80);
      if (!this.data.__userMilestones[id]) {
        this.data.__userMilestones[id] = {
          id,
          userId: cleanUid,
          clientId: cleanCid,
          kind,
          dateKey: cleanDate,
          meta,
          createdAt: now + i,
        };
        dirty = true;
      }
    }
    if (dirty) {
      try { this._save(); } catch (err) { this.data = snapshot; throw err; }
    }
    return this.listMilestones({ userId: cleanUid, clientId: cleanCid });
  }

  // Everything a player has earned toward the three Mastery Ledgers, from their saved official runs.
  async getMasteryLedgers({ userId = null, clientId = null } = {}) {
    await this.ensureReady();
    this.requireStorage();
    const uid = userId ? String(userId).trim() : '';
    const cid = !uid && clientId ? sanitizeClientId(clientId) : '';
    if (!uid && !cid) return buildMasteryLedgers();

    if (this.pool) {
      const owner = uid ? 'user_id = $1' : 'client_id = $1 AND user_id IS NULL';
      const [rings, dynasty, final24] = await Promise.all([
        this.pool.query(
          `SELECT date_key, meta FROM user_milestones WHERE ${owner} AND kind = 'dynasty_ring_1'`,
          [uid || cid]
        ),
        this.pool.query(
          `SELECT date_key FROM ranked_dynasty_attempts
           WHERE ${owner} AND superseded_by_merge = FALSE AND COALESCE((state->>'rings')::numeric, 0) >= 1`,
          [uid || cid]
        ),
        this.pool.query(
          `SELECT date_key, state->>'version' AS version, state->'officialResult' AS result FROM ranked_final24_attempts
           WHERE ${owner} AND superseded_by_merge = FALSE AND state->>'status' = 'complete'`,
          [uid || cid]
        ),
      ]);
      return buildMasteryLedgers({
        ringMilestones: rings.rows.map((r) => ({ dateKey: r.date_key, meta: r.meta })),
        ringDates: dynasty.rows.map((r) => r.date_key),
        final24Runs: final24.rows.map((r) => this._masteryFinal24Run(r.date_key, r.result, r.version)),
      });
    }

    const isOwn = (row) => (uid ? row?.userId === uid : !row?.userId);
    const ownAttempts = (attempts = {}, metaByKey = {}) => Object.entries(attempts)
      .map(([key, state]) => ({ dateKey: key.slice(0, key.indexOf(':')), owner: key.slice(key.indexOf(':') + 1), state, meta: metaByKey[key] }))
      .filter((a) => a.state && !a.meta?.supersededByMerge && isOwn(a.meta) && (uid || a.owner === cid));
    return buildMasteryLedgers({
      ringMilestones: Object.values(this.data.__userMilestones || {})
        .filter((m) => m?.kind === 'dynasty_ring_1' && isOwn(m) && (uid || m.clientId === cid)),
      ringDates: ownAttempts(this.data._dynastyAttempts, this.data._dynastyMeta)
        .filter((a) => Number(a.state.rings) >= 1)
        .map((a) => a.dateKey),
      final24Runs: ownAttempts(this.data._final24Attempts, this.data._final24Meta)
        .filter((a) => a.state.status === 'complete')
        .map((a) => this._masteryFinal24Run(a.dateKey, a.state.officialResult, a.state.version)),
    });
  }

  _masteryFinal24Run(dateKey, result, version = null) {
    return {
      dateKey,
      winProb: Number(result?.winProb) || 0,
      targetWinProb: result?.targetWinProb,
      defenseId: result?.defenseId || null,
      strongClear: Boolean(result?.strongClear),
      isDraft: version === FINAL24_DRAFT_RUN_VERSION,
    };
  }

  _extractFinal24OfficialTry(state) {
    if (!state || state.status !== 'complete') return null;
    const bestNum = state.officialResult?.bestTryNumber;
    const fromTries = Array.isArray(state.tries)
      ? state.tries.find((t) => t && t.tryNumber === bestNum)
      : null;
    return fromTries || state.lastTry || (Array.isArray(state.tries) ? state.tries[state.tries.length - 1] : null);
  }

  async getGmProfile(rawHandle, { viewerUserId = null } = {}) {
    await this.ensureReady();
    this.requireStorage();
    const profile = await this.getProfileByHandle(rawHandle);
    if (!profile) return null;
    const isOwner = Boolean(viewerUserId && viewerUserId === profile.userId);
    if (!profile.isPublic && !isOwner) return null;

    const uid = profile.userId;
    const todayDate = getTodayDateKey();
    const graceDate = getEasternGraceDate();
    const [streak, milestones, mastery, career] = await Promise.all([
      this.getDailyStreak({ userId: uid, todayDate, graceDate }),
      this.listMilestones({ userId: uid }),
      this.getMasteryLedgers({ userId: uid }),
      this.getDraftCareer(uid),
    ]);

    let f24States = [];
    let f24LbScores = [];
    let dynastyStates = [];
    let linkedClientIds = [];
    let liveDraftDays = 0;
    let leagueDrafts = 0;
    let leagueTitles = 0;
    let leagueBestOvr = 0;

    if (this.pool) {
      const [f24Res, f24LbRes, dynRes, linksRes, actLiveRes] = await Promise.all([
        this.pool.query(
          `SELECT date_key, state FROM ranked_final24_attempts
           WHERE user_id = $1 AND superseded_by_merge = FALSE`,
          [uid]
        ),
        this.pool.query(
          `SELECT date_key, score FROM final24_leaderboard_entries
           WHERE user_id = $1 AND scope_key = '' AND superseded_by_merge = FALSE`,
          [uid]
        ),
        this.pool.query(
          `SELECT date_key, state FROM ranked_dynasty_attempts
           WHERE user_id = $1 AND superseded_by_merge = FALSE`,
          [uid]
        ),
        this.pool.query(`SELECT client_id FROM user_client_links WHERE user_id = $1`, [uid]),
        this.pool.query(
          `SELECT count(*)::int AS cnt FROM user_daily_activity WHERE owner_key = $1 AND did_live_draft = TRUE`,
          [`u:${uid}`]
        ),
      ]);
      f24States = f24Res.rows.map((r) => ({ dateKey: r.date_key, state: r.state })).filter((x) => x.state?.status === 'complete');
      f24LbScores = f24LbRes.rows.map((r) => ({ dateKey: r.date_key, score: Number(r.score || 0) }));
      dynastyStates = dynRes.rows
        .map((r) => ({ dateKey: r.date_key, state: r.state }))
        .filter((x) => x.state && (x.state.status === 'complete' || (Number(x.state.rings) || 0) > 0));
      linkedClientIds = linksRes.rows.map((r) => r.client_id).filter(Boolean);
      liveDraftDays = Number(actLiveRes.rows[0]?.cnt || 0);

      if (linkedClientIds.length > 0) {
        const playerKeys = linkedClientIds.map((cid) => `member:${sanitizeClientId(cid)}`);
        const lgRes = await this.pool.query(
          `SELECT COALESCE(SUM(drafts_played), 0)::int AS drafts,
                  COALESCE(SUM(titles), 0)::int AS titles,
                  COALESCE(MAX(best_ovr), 0)::double precision AS best_ovr
           FROM league_standings WHERE player_key = ANY($1::text[])`,
          [playerKeys]
        );
        leagueDrafts = Number(lgRes.rows[0]?.drafts || 0);
        leagueTitles = Number(lgRes.rows[0]?.titles || 0);
        leagueBestOvr = Number(lgRes.rows[0]?.best_ovr || 0);
      }
    } else {
      const f24Meta = this.data._final24Meta || {};
      for (const [k, st] of Object.entries(this.data._final24Attempts || {})) {
        const meta = f24Meta[k];
        if (meta?.userId === uid && !meta?.supersededByMerge && st?.status === 'complete') {
          f24States.push({ dateKey: k.slice(0, k.indexOf(':')), state: st });
        }
      }
      for (const [dk, scopes] of Object.entries(this.data.final24 || {})) {
        const list = scopes?.[''] || [];
        const own = list.find((e) => !e.seeded && !e.supersededByMerge && e.userId === uid);
        if (own) f24LbScores.push({ dateKey: dk, score: Number(own.score || 0) });
      }
      const dynMeta = this.data._dynastyMeta || {};
      for (const [k, st] of Object.entries(this.data._dynastyAttempts || {})) {
        const meta = dynMeta[k];
        if (meta?.userId === uid && !meta?.supersededByMerge && st && (st.status === 'complete' || (Number(st.rings) || 0) > 0)) {
          dynastyStates.push({ dateKey: k.slice(0, k.indexOf(':')), state: st });
        }
      }
      for (const [cid, link] of Object.entries(this.data.__userClientLinks || {})) {
        if (link?.userId === uid) linkedClientIds.push(cid);
      }
      const actMap = this.data.__userDailyActivity?.[`u:${uid}`] || {};
      liveDraftDays = Object.values(actMap).filter((a) => a?.didLiveDraft).length;

      const keySet = new Set(linkedClientIds.map((cid) => `member:${sanitizeClientId(cid)}`));
      for (const league of Object.values(this.data._leagues || {})) {
        for (const row of Object.values(league || {})) {
          if (row && keySet.has(row.playerKey)) {
            leagueDrafts += Number(row.draftsPlayed || 0);
            leagueTitles += Number(row.titles || 0);
            leagueBestOvr = Math.max(leagueBestOvr, Number(row.bestOvr || 0));
          }
        }
      }
    }

    // Final 24: 3 numbers + most-picked Signature Player
    // Best and average use new-rules runs only, once there is at least one. Signature pick counts both.
    const f24AllByDate = new Map();
    const f24DraftByDate = new Map();
    const f24PickCounts = new Map();
    for (const item of f24States) {
      const score = Number(item.state.officialResult?.score ?? 0);
      const isDraftRun = item.state.version === FINAL24_DRAFT_RUN_VERSION || isFinal24DraftDay(item.dateKey);
      f24AllByDate.set(item.dateKey, score);
      if (isDraftRun) {
        f24DraftByDate.set(item.dateKey, Math.round(score));
        const picks = Array.isArray(item.state.officialResult?.picks) ? item.state.officialResult.picks : [];
        for (const pid of picks) {
          if (pid) f24PickCounts.set(pid, (f24PickCounts.get(pid) || 0) + 1);
        }
      } else {
        const tryEntry = this._extractFinal24OfficialTry(item.state);
        const recalled = Array.isArray(tryEntry?.recalledIds) ? tryEntry.recalledIds : [];
        for (const pid of recalled) {
          if (pid) f24PickCounts.set(pid, (f24PickCounts.get(pid) || 0) + 1);
        }
      }
    }
    for (const lb of f24LbScores) {
      if (!f24AllByDate.has(lb.dateKey)) f24AllByDate.set(lb.dateKey, lb.score);
      if (isFinal24DraftDay(lb.dateKey) && !f24DraftByDate.has(lb.dateKey)) {
        f24DraftByDate.set(lb.dateKey, Math.round(lb.score));
      }
    }
    const useDraftStats = f24DraftByDate.size > 0;
    const f24Runs = f24AllByDate.size;
    const f24ScoresForAvg = Array.from((useDraftStats ? f24DraftByDate : f24AllByDate).values());
    const f24Best = f24ScoresForAvg.length
      ? (useDraftStats ? Math.round(Math.max(...f24ScoresForAvg)) : Math.round(Math.max(...f24ScoresForAvg) * 10) / 10)
      : 0;
    const f24Avg = f24ScoresForAvg.length
      ? (useDraftStats
          ? Math.round(f24ScoresForAvg.reduce((a, b) => a + b, 0) / f24ScoresForAvg.length)
          : Math.round((f24ScoresForAvg.reduce((a, b) => a + b, 0) / f24ScoresForAvg.length) * 10) / 10)
      : 0;

    let sigFinal24 = null;
    if (f24PickCounts.size > 0) {
      const [topId, picks] = Array.from(f24PickCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      const p = resolveFinal24Player(topId);
      if (p) {
        sigFinal24 = {
          id: p.id,
          name: p.name,
          team: p.team || '',
          teamColor: p.teamColor || '#1D4ED8',
          secondaryColor: p.secondaryColor || '#111827',
          jersey: p.jersey || '0',
          nbaId: p.nbaId || null,
          picks,
        };
      }
    }

    // $15 Dynasty: 3 numbers + winningest Signature Cornerstone
    let totalRings = 0;
    let bestRunRings = 0;
    let dynWins = 0;
    let dynLosses = 0;
    const cornerStats = new Map();
    for (const item of dynastyStates) {
      const st = item.state;
      const r = Math.max(0, Math.round(Number(st.rings) || 0));
      const w = Math.max(0, Math.round(Number(st.totalWins) || 0));
      const l = Math.max(0, Math.round(Number(st.totalLosses) || 0));
      totalRings += r;
      if (r > bestRunRings) bestRunRings = r;
      dynWins += w;
      dynLosses += l;
      const ids = Array.isArray(st.lastLineupIds) ? st.lastLineupIds : [];
      for (const pid of new Set(ids)) {
        if (!pid) continue;
        const prev = cornerStats.get(pid) || { runs: 0, rings: 0, wins: 0 };
        prev.runs += 1;
        prev.rings += r;
        prev.wins += w;
        cornerStats.set(pid, prev);
      }
    }

    let sigDynasty = null;
    if (cornerStats.size > 0) {
      const [topId, stat] = Array.from(cornerStats.entries()).sort((a, b) => {
        const sa = a[1].rings * 100 + a[1].wins * 5 + a[1].runs;
        const sb = b[1].rings * 100 + b[1].wins * 5 + b[1].runs;
        return sb - sa || a[0].localeCompare(b[0]);
      })[0];
      const p = findDynastyPlayer(topId);
      if (p) {
        sigDynasty = {
          id: p.id,
          name: p.name,
          seasonLabel: p.seasonLabel || '',
          team: p.team || '',
          teamColor: p.teamColor || '#98002E',
          secondaryColor: p.secondaryColor || '#111827',
          jersey: p.jersey || '0',
          nbaId: p.nbaId || null,
          rings: stat.rings,
          wins: stat.wins,
          runs: stat.runs,
        };
      }
    }

    const pinnedIds = Array.isArray(profile.pinnedBanners) ? profile.pinnedBanners : [];
    const pinned = pinnedIds
      .map((id) => milestones.find((m) => m.id === id))
      .filter(Boolean)
      .slice(0, 3);

    return {
      profile: {
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        handle: profile.handle,
        jerseyConfig: profile.jerseyConfig || {},
        isPublic: profile.isPublic,
        createdAt: profile.createdAt,
      },
      isOwner,
      streak,
      stats: {
        final24: {
          runsCompleted: f24Runs,
          bestScore: f24Best,
          avgScore: f24Avg,
          ...(useDraftStats ? { scoringVersion: FINAL24_DRAFT_VERSION } : {}),
        },
        dynasty: {
          totalRings,
          bestRunRings,
          runsCompleted: dynastyStates.length,
          record: `${dynWins}-${dynLosses}`,
        },
        liveDrafts: {
          // Crew totals predate career records, so crew drafts take whichever count is higher.
          draftsPlayed: Math.max(Math.max(leagueDrafts, career.crewDrafts) + career.otherDrafts, liveDraftDays),
          titles: Math.max(leagueTitles, career.crewTitles) + career.otherTitles,
          bestOvr: Math.round(Math.max(leagueBestOvr, career.bestOvr) * 10) / 10,
          recent: career.recent,
        },
      },
      signaturePlayers: {
        final24: sigFinal24,
        dynasty: sigDynasty,
      },
      rafters: {
        pinned,
        all: milestones,
      },
      mastery,
    };
  }

  async getCompletedRunSnapshot({ mode, dateKey, userId = null, clientId = null }) {
    await this.ensureReady();
    this.requireStorage();
    const cleanDate = sanitizeDateKey(dateKey);
    const cleanUid = userId ? String(userId).trim() : '';
    const cleanCid = clientId ? sanitizeClientId(clientId) : '';
    if (!cleanUid && !cleanCid) return null;

    let state = null;
    if (mode === 'final24') {
      if (this.pool) {
        if (cleanUid) {
          const r = await this.pool.query(
            `SELECT state FROM ranked_final24_attempts
             WHERE date_key = $1 AND user_id = $2 AND superseded_by_merge = FALSE LIMIT 1`,
            [cleanDate, cleanUid]
          );
          state = r.rows[0]?.state || null;
        }
        if (!state && cleanCid) {
          const r = await this.pool.query(
            `SELECT state FROM ranked_final24_attempts
             WHERE date_key = $1 AND client_id = $2 AND superseded_by_merge = FALSE LIMIT 1`,
            [cleanDate, cleanCid]
          );
          state = r.rows[0]?.state || null;
        }
      } else {
        const metaMap = this.data._final24Meta || {};
        for (const [k, st] of Object.entries(this.data._final24Attempts || {})) {
          if (!k.startsWith(`${cleanDate}:`)) continue;
          const m = metaMap[k];
          if (m?.supersededByMerge) continue;
          if (cleanUid && m?.userId === cleanUid) { state = st; break; }
          if (!state && cleanCid && k === `${cleanDate}:${cleanCid}`) state = st;
        }
      }
      if (!state || state.status !== 'complete' || !state.officialResult) return null;
      if (state.version === FINAL24_DRAFT_RUN_VERSION) {
        const puzzle = await this.getFinal24DraftPuzzle(cleanDate);
        const off = state.officialResult;
        const def = resolveDefense(off.defenseId || puzzle.defense.id);
        const fiveIds = [...puzzle.locked, ...(Array.isArray(off.picks) ? off.picks : [])];
        const summary = {
          version: FINAL24_DRAFT_VERSION,
          score: Math.round(Number(off.score || 0)),
          beats: Math.round(Number(off.beats || 0)),
          triesUsed: Math.max(1, Math.min(2, Math.round(Number(off.triesUsed || 1)))),
          defenseName: def.name,
          scenarioLabel: 'Down 2',
          challengeNumber: puzzle.challengeNumber || getDailyChallengeNumber(cleanDate),
        };
        const full = {
          ...summary,
          call: off.call,
          callName: FINAL24_DRAFT_CALL_NAMES[off.call] || off.call,
          shooterId: off.shooterId,
          shooterName: publicCard(off.shooterId).name,
          five: fiveIds.map(publicCard),
          lockedIds: [...puzzle.locked],
        };
        return { summary, full };
      }
      // Compare links show picks, so a run with tries left can neither send nor unlock one
      if (state.finished === false) return null;
      const puzzle = getFinal24DailyPuzzle(cleanDate);
      const off = state.officialResult;
      const tryEntry = this._extractFinal24OfficialTry(state);
      const recalledPlayers = Array.isArray(tryEntry?.recalledBreakdown) && tryEntry.recalledBreakdown.length > 0
        ? tryEntry.recalledBreakdown.map((p) => ({
            id: p.id,
            name: p.name,
            role: p.role || '',
            primaryStrength: p.primaryStrength || '',
            underdogTier: p.underdogTier ?? null,
          }))
        : (Array.isArray(tryEntry?.recalledIds) ? tryEntry.recalledIds : []).map((id) => {
            const p = resolveFinal24Player(id);
            return { id, name: p?.name || id, role: '', primaryStrength: '', underdogTier: null };
          });
      const summary = {
        score: Math.round(Number(off.score || 0) * 10) / 10,
        winProb: Math.round(Number(off.winProb || 0)),
        multiplierDisplay: String(off.multiplierDisplay || Number(off.multiplier || 1).toFixed(2)),
        triesUsed: Math.max(1, Math.min(3, Math.round(Number(off.triesUsed || 1)))),
        made: Boolean(off.made),
        clockLeft: Number(off.clockLeft ?? 0.4),
        defenseName: puzzle.defense?.name || 'Classic Defense',
        scenarioLabel: puzzle.scenario.label,
        challengeNumber: puzzle.challengeNumber,
      };
      const full = {
        ...summary,
        playId: off.playId || 'flare',
        playName: off.playName || 'Flare Screen 3',
        formulaText: off.formulaText || '',
        takeaway: off.takeaway || '',
        lockedPair: (puzzle.lockedPair || []).map((p) => ({
          id: p.id,
          name: p.name,
          pos: p.pos || '',
          team: p.team || '',
          teamColor: p.teamColor || '#1D4ED8',
          secondaryColor: p.secondaryColor || '#111827',
          jersey: p.jersey || '0',
        })),
        recalledPlayers,
      };
      return { summary, full };
    }

    if (mode === 'dynasty') {
      if (this.pool) {
        if (cleanUid) {
          const r = await this.pool.query(
            `SELECT state FROM ranked_dynasty_attempts
             WHERE date_key = $1 AND user_id = $2 AND superseded_by_merge = FALSE LIMIT 1`,
            [cleanDate, cleanUid]
          );
          state = r.rows[0]?.state || null;
        }
        if (!state && cleanCid) {
          const r = await this.pool.query(
            `SELECT state FROM ranked_dynasty_attempts
             WHERE date_key = $1 AND client_id = $2 AND superseded_by_merge = FALSE LIMIT 1`,
            [cleanDate, cleanCid]
          );
          state = r.rows[0]?.state || null;
        }
      } else {
        const metaMap = this.data._dynastyMeta || {};
        for (const [k, st] of Object.entries(this.data._dynastyAttempts || {})) {
          if (!k.startsWith(`${cleanDate}:`)) continue;
          const m = metaMap[k];
          if (m?.supersededByMerge) continue;
          if (cleanUid && m?.userId === cleanUid) { state = st; break; }
          if (!state && cleanCid && k === `${cleanDate}:${cleanCid}`) state = st;
        }
      }
      if (!state || state.status !== 'complete') return null;
      const board = getDynastyV22Board('daily', cleanDate);
      const lastRound = Array.isArray(state.roundResults) ? state.roundResults[state.roundResults.length - 1] : null;
      const rings = Math.max(0, Math.round(Number(state.rings) || 0));
      const summary = {
        rings,
        totalWins: Math.max(0, Math.round(Number(state.totalWins) || 0)),
        totalLosses: Math.max(0, Math.round(Number(state.totalLosses) || 0)),
        round: Math.max(1, Math.round(Number(state.round) || 1)),
        stageLabel: rings >= 1 ? `${rings} ${rings === 1 ? 'Ring' : 'Rings'}` : String(lastRound?.stage || `Round ${state.round || 1}`),
        houseRule: board.schedule?.rule?.name || '',
        boardLayout: board.schedule?.board?.name || '',
        challengeNumber: getDailyChallengeNumber(cleanDate),
      };
      const lineup = (Array.isArray(state.lastLineupIds) ? state.lastLineupIds : []).slice(0, 5).map((id) => {
        const p = board.players.find((bp) => bp.id === id) || findDynastyPlayer(id);
        return {
          id,
          name: p?.name || id,
          seasonLabel: p?.seasonLabel || '',
          capCost: Number.isFinite(Number(p?.capCost)) ? Math.round(Number(p.capCost)) : null,
          pos: p?.slot || p?.boardPos || p?.primaryPos || '',
          team: p?.team || '',
          teamColor: p?.teamColor || '#98002E',
          secondaryColor: p?.secondaryColor || '#111827',
          jersey: p?.jersey || '0',
        };
      });
      const coachObj = state.coach ? ALL_MODIFIER_LOOKUP.get(state.coach) : null;
      const systemNames = Array.isArray(state.systems)
        ? state.systems.map((sid) => ALL_MODIFIER_LOOKUP.get(sid)?.name || sid).filter(Boolean)
        : [];
      const full = {
        ...summary,
        signature: board.schedule?.finals?.signature?.name || '',
        coachName: coachObj?.name || null,
        systemNames,
        lineup,
        roundResults: (Array.isArray(state.roundResults) ? state.roundResults : []).map((rr) => ({
          round: rr.round,
          stage: rr.stage,
          wins: rr.wins,
          losses: rr.losses,
          won: Boolean(rr.won),
        })),
      };
      return { summary, full };
    }

    return null;
  }

  _mintCompareToken() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const bytes = crypto.randomBytes(10);
    let out = '';
    for (let i = 0; i < 10; i++) out += alphabet[bytes[i] % alphabet.length];
    return out;
  }

  async createOrGetCompareToken({ userId: rawUserId, mode, dateKey, payload }) {
    await this.ensureReady();
    this.requireStorage();
    const userId = String(rawUserId || '').trim();
    const cleanDate = sanitizeDateKey(dateKey);
    if (!userId || (mode !== 'final24' && mode !== 'dynasty')) {
      throw new Error('Invalid compare token parameters.');
    }
    const now = Date.now();

    if (this.pool) {
      const existing = await this.pool.query(
        `SELECT token, mode, date_key, user_id, payload, created_at
         FROM share_compare_tokens WHERE user_id = $1 AND mode = $2 AND date_key = $3 LIMIT 1`,
        [userId, mode, cleanDate]
      );
      if (existing.rows[0]) {
        const tok = existing.rows[0].token;
        await this.pool.query(
          `UPDATE share_compare_tokens SET payload = $2::jsonb WHERE token = $1`,
          [tok, JSON.stringify(payload)]
        );
        return {
          token: tok,
          mode,
          dateKey: cleanDate,
          userId,
          payload,
          createdAt: Number(existing.rows[0].created_at || now),
        };
      }
      const token = this._mintCompareToken();
      await this.pool.query(
        `INSERT INTO share_compare_tokens (token, mode, date_key, user_id, payload, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)
         ON CONFLICT (user_id, mode, date_key) DO UPDATE SET payload = EXCLUDED.payload`,
        [token, mode, cleanDate, userId, JSON.stringify(payload), now]
      );
      const saved = await this.pool.query(
        `SELECT token, mode, date_key, user_id, payload, created_at
         FROM share_compare_tokens WHERE user_id = $1 AND mode = $2 AND date_key = $3 LIMIT 1`,
        [userId, mode, cleanDate]
      );
      const row = saved.rows[0];
      return {
        token: row.token,
        mode: row.mode,
        dateKey: row.date_key,
        userId: row.user_id,
        payload: row.payload,
        createdAt: Number(row.created_at || now),
      };
    }

    const snapshot = structuredClone(this.data);
    this.data.__shareCompareTokens ??= {};
    const existing = Object.values(this.data.__shareCompareTokens).find(
      (r) => r && r.userId === userId && r.mode === mode && r.dateKey === cleanDate
    );
    if (existing) {
      existing.payload = payload;
      try { this._save(); } catch (err) { this.data = snapshot; throw err; }
      return structuredClone(existing);
    }
    const token = this._mintCompareToken();
    const row = { token, mode, dateKey: cleanDate, userId, payload, createdAt: now };
    this.data.__shareCompareTokens[token] = row;
    try { this._save(); } catch (err) { this.data = snapshot; throw err; }
    return structuredClone(row);
  }

  async getCompareToken(rawToken) {
    await this.ensureReady();
    this.requireStorage();
    const token = String(rawToken || '').trim();
    if (!token || !/^[a-zA-Z0-9_-]{6,32}$/.test(token)) return null;

    if (this.pool) {
      const res = await this.pool.query(
        `SELECT t.token, t.mode, t.date_key, t.user_id, t.payload, t.created_at,
                p.display_name, p.handle, p.jersey_config, p.is_public
         FROM share_compare_tokens t
         LEFT JOIN profiles p ON p.user_id = t.user_id
         WHERE t.token = $1 LIMIT 1`,
        [token]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        token: r.token,
        mode: r.mode,
        dateKey: r.date_key,
        userId: r.user_id,
        payload: r.payload,
        createdAt: Number(r.created_at || 0),
        sender: {
          displayName: r.display_name || 'Hooper',
          handle: r.handle || null,
          jerseyConfig: r.jersey_config && typeof r.jersey_config === 'object' ? r.jersey_config : {},
          isPublic: Boolean(r.is_public),
        },
      };
    }

    const row = this.data.__shareCompareTokens?.[token];
    if (!row) return null;
    const p = this.data.__profiles?.[row.userId] || null;
    return {
      token: row.token,
      mode: row.mode,
      dateKey: row.dateKey,
      userId: row.userId,
      payload: row.payload,
      createdAt: Number(row.createdAt || 0),
      sender: {
        displayName: p?.displayName || 'Hooper',
        handle: p?.handle || null,
        jerseyConfig: p?.jerseyConfig && typeof p.jerseyConfig === 'object' ? p.jerseyConfig : {},
        isPublic: Boolean(p?.isPublic),
      },
    };
  }

  // One link per finished team: sharing the same draft again returns the same challenge.
  async createOrGetDraftChallenge({ matchId, managerId, ownerName, clientId = null, userId = null, payload }) {
    await this.ensureReady();
    this.requireStorage();
    const row = {
      id: this._mintCompareToken(),
      matchId: String(matchId),
      managerId: String(managerId),
      ownerName: sanitizeName(ownerName),
      clientId: clientId ? sanitizeClientId(clientId) : null,
      userId: userId || null,
      payload,
      createdAt: Date.now(),
    };
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO draft_challenges (id, match_id, manager_id, owner_name, client_id, user_id, payload, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8) ON CONFLICT (match_id, manager_id) DO NOTHING`,
        [row.id, row.matchId, row.managerId, row.ownerName, row.clientId, row.userId, JSON.stringify(payload), row.createdAt]
      );
      const saved = await this.pool.query(
        `SELECT id FROM draft_challenges WHERE match_id = $1 AND manager_id = $2`,
        [row.matchId, row.managerId]
      );
      return saved.rows[0].id;
    }
    this.data.__draftChallenges ??= {};
    const existing = Object.values(this.data.__draftChallenges)
      .find((item) => item.matchId === row.matchId && item.managerId === row.managerId);
    if (existing) return existing.id;
    const snapshot = structuredClone(this.data);
    this.data.__draftChallenges[row.id] = structuredClone({ ...row, results: [] });
    const stale = Object.values(this.data.__draftChallenges).sort((a, b) => b.createdAt - a.createdAt).slice(200);
    for (const item of stale) delete this.data.__draftChallenges[item.id];
    try { this._save(); } catch (error) { this.data = snapshot; throw error; }
    return row.id;
  }

  async getDraftChallenge(rawId) {
    await this.ensureReady();
    this.requireStorage();
    const id = String(rawId || '');
    if (!/^[a-zA-Z0-9]{10}$/.test(id)) return null;
    if (this.pool) {
      const res = await this.pool.query(
        `SELECT id, owner_name, client_id, user_id, payload, created_at FROM draft_challenges WHERE id = $1`,
        [id]
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        ownerName: row.owner_name,
        clientId: row.client_id,
        userId: row.user_id,
        payload: row.payload,
        createdAt: Number(row.created_at),
      };
    }
    const row = this.data.__draftChallenges?.[id];
    if (!row) return null;
    const { results: _results, ...challenge } = structuredClone(row);
    return challenge;
  }

  // Everyone's first try, best first, plus the viewer's own row.
  async getDraftChallengeResults(id, { clientIds = [], userId = null } = {}) {
    await this.ensureReady();
    this.requireStorage();
    const toPublic = (row) => row && {
      name: row.name, won: row.won, wins: row.wins, losses: row.losses, attempts: row.attempts, matchId: row.matchId,
    };
    if (this.pool) {
      const columns = 'display_name AS name, won, wins, losses, attempts, match_id AS "matchId"';
      const [board, tally, mine] = await Promise.all([
        this.pool.query(
          `SELECT ${columns} FROM draft_challenge_results WHERE challenge_id = $1
           ORDER BY won DESC, wins - losses DESC, created_at ASC LIMIT 25`,
          [id]
        ),
        this.pool.query(
          `SELECT COUNT(*)::int AS played, COUNT(*) FILTER (WHERE won)::int AS beaten
           FROM draft_challenge_results WHERE challenge_id = $1`,
          [id]
        ),
        this.pool.query(
          `SELECT ${columns} FROM draft_challenge_results
           WHERE challenge_id = $1 AND (client_id = ANY($2::text[]) OR user_id = $3)
           ORDER BY created_at ASC LIMIT 1`,
          [id, clientIds, userId]
        ),
      ]);
      return { results: board.rows.map(toPublic), tally: tally.rows[0], mine: toPublic(mine.rows[0]) || null };
    }
    const rows = [...(this.data.__draftChallenges?.[id]?.results || [])].sort((a, b) =>
      Number(b.won) - Number(a.won) || (b.wins - b.losses) - (a.wins - a.losses) || a.createdAt - b.createdAt);
    return {
      results: rows.slice(0, 25).map(toPublic),
      tally: { played: rows.length, beaten: rows.filter((row) => row.won).length },
      mine: toPublic(rows.find((row) => clientIds.includes(row.clientId) || (userId && row.userId === userId))) || null,
    };
  }

  // The first try stands. Later tries on the same board only raise the attempt count.
  async recordDraftChallengeResult({ challengeId, matchId, clientId, userId = null, name, won, wins, losses }) {
    await this.ensureReady();
    this.requireStorage();
    const cleanClient = sanitizeClientId(clientId);
    const cleanName = sanitizeName(name);
    const now = Date.now();
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO draft_challenge_results
           (challenge_id, client_id, user_id, display_name, won, wins, losses, attempts, match_id, last_match_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8, $8, $9)
         ON CONFLICT (challenge_id, client_id) DO UPDATE
           SET attempts = draft_challenge_results.attempts + 1,
               user_id = COALESCE(draft_challenge_results.user_id, EXCLUDED.user_id),
               last_match_id = EXCLUDED.last_match_id
           WHERE draft_challenge_results.last_match_id <> EXCLUDED.last_match_id`,
        [challengeId, cleanClient, userId, cleanName, Boolean(won), wins, losses, matchId, now]
      );
      return;
    }
    const challenge = this.data.__draftChallenges?.[challengeId];
    if (!challenge) throw new Error('Challenge not found.');
    const previous = challenge.results.find((row) => row.clientId === cleanClient);
    if (previous?.lastMatchId === matchId) return;
    const snapshot = structuredClone(this.data);
    if (previous) {
      previous.attempts += 1;
      previous.userId ??= userId;
      previous.lastMatchId = matchId;
    } else {
      challenge.results.push({
        clientId: cleanClient, userId, name: cleanName, won: Boolean(won), wins, losses,
        attempts: 1, matchId, lastMatchId: matchId, createdAt: now,
      });
    }
    try { this._save(); } catch (error) { this.data = snapshot; throw error; }
  }

  // One row per person per finished live draft. Saving the same match twice changes nothing.
  async recordMatchParticipants({ matchId, mode, leagueCode = '', teams, dateKey }, seats) {
    await this.ensureReady();
    this.requireStorage();
    const now = Date.now();
    const rows = seats.map((seat) => ({
      matchId: String(matchId), clientId: sanitizeClientId(seat.clientId), userId: seat.userId || null, name: sanitizeName(seat.name),
      mode, leagueCode: sanitizeGroupCode(leagueCode), teams, place: seat.place, won: Boolean(seat.won),
      wins: seat.wins, losses: seat.losses, ovr: Number(seat.ovr) || 0, dateKey: sanitizeDateKey(dateKey), createdAt: now,
    }));
    if (!rows.length) return;
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO match_participants
           (match_id, client_id, user_id, display_name, mode, league_code, teams, place, won, wins, losses, ovr, date_key, created_at)
         SELECT "matchId", "clientId", "userId", name, mode, "leagueCode", teams, place, won, wins, losses, ovr, "dateKey", "createdAt"
         FROM jsonb_to_recordset($1::jsonb) AS r("matchId" text, "clientId" text, "userId" text, name text, mode text,
           "leagueCode" text, teams int, place int, won boolean, wins int, losses int, ovr float8, "dateKey" text, "createdAt" bigint)
         ON CONFLICT (match_id, client_id) DO NOTHING`,
        [JSON.stringify(rows)]
      );
      return;
    }
    const snapshot = structuredClone(this.data);
    const list = (this.data.__matchParticipants ??= []);
    for (const row of rows) {
      if (!list.some((item) => item.matchId === row.matchId && item.clientId === row.clientId)) list.push(row);
    }
    if (list.length > 5000) list.splice(0, list.length - 5000);
    try { this._save(); } catch (error) { this.data = snapshot; throw error; }
  }

  // Live draft totals and the latest results for one account.
  async getDraftCareer(userId) {
    if (this.pool) {
      const [totals, recent] = await Promise.all([
        this.pool.query(
          `SELECT COUNT(DISTINCT match_id) FILTER (WHERE league_code <> '')::int AS "crewDrafts",
                  COUNT(DISTINCT match_id) FILTER (WHERE league_code = '')::int AS "otherDrafts",
                  COUNT(DISTINCT match_id) FILTER (WHERE won AND league_code <> '')::int AS "crewTitles",
                  COUNT(DISTINCT match_id) FILTER (WHERE won AND league_code = '')::int AS "otherTitles",
                  COALESCE(MAX(ovr), 0)::float8 AS "bestOvr"
           FROM match_participants WHERE user_id = $1`,
          [userId]
        ),
        this.pool.query(
          `SELECT p.mode, p.teams, p.place, p.won, p.wins, p.losses, p.date_key AS "dateKey", r.id AS "recapId"
           FROM match_participants p LEFT JOIN match_recaps r ON r.id = p.match_id
           WHERE p.user_id = $1 ORDER BY p.created_at DESC LIMIT 5`,
          [userId]
        ),
      ]);
      return { ...totals.rows[0], recent: recent.rows };
    }
    const rows = (this.data.__matchParticipants || []).filter((row) => row.userId === userId).sort((a, b) => b.createdAt - a.createdAt);
    const count = (test) => new Set(rows.filter(test).map((row) => row.matchId)).size;
    return {
      crewDrafts: count((row) => row.leagueCode),
      otherDrafts: count((row) => !row.leagueCode),
      crewTitles: count((row) => row.won && row.leagueCode),
      otherTitles: count((row) => row.won && !row.leagueCode),
      bestOvr: Math.max(0, ...rows.map((row) => row.ovr)),
      recent: rows.slice(0, 5).map(({ mode, teams, place, won, wins, losses, dateKey, matchId }) => ({
        mode, teams, place, won, wins, losses, dateKey, recapId: this.data.__matchRecaps?.[matchId] ? matchId : null,
      })),
    };
  }

  // Everything a crew's cup and head-to-head records are built from. Holds browser identities, so never send it to a client.
  async getCrewActivity(rawCode) {
    await this.ensureReady();
    this.requireStorage();
    const code = sanitizeGroupCode(rawCode);
    const rowLimit = 5000; // per source, newest first: years of results for a friend crew
    if (this.pool) {
      const person = `date_key AS "dateKey", client_id AS "clientId", user_id AS "userId"`;
      const [final24, dynasty, drafts] = (await Promise.all([
        this.pool.query(
          `SELECT ${person}, name, score, win_prob AS tiebreaker, updated_at::float8 AS at FROM final24_leaderboard_entries
           WHERE scope_key = $1 AND superseded_by_merge = FALSE ORDER BY date_key DESC LIMIT ${rowLimit}`,
          [code]
        ),
        this.pool.query(
          `SELECT ${person}, name, score, tiebreaker, updated_at::float8 AS at FROM daily_leaderboard_entries
           WHERE scope_key = $1 AND mode = 'dynasty' AND superseded_by_merge = FALSE ORDER BY date_key DESC LIMIT ${rowLimit}`,
          [code]
        ),
        this.pool.query(
          `SELECT ${person}, display_name AS name, match_id AS "matchId", place, created_at::float8 AS at FROM match_participants
           WHERE league_code = $1 ORDER BY created_at DESC LIMIT ${rowLimit}`,
          [code]
        ),
      ])).map((result) => result.rows);
      const clientIds = [...new Set([...final24, ...dynasty, ...drafts].map((row) => row.clientId))];
      const links = await this.pool.query(
        `SELECT client_id AS "clientId", user_id AS "userId" FROM user_client_links WHERE client_id = ANY($1::text[])`,
        [clientIds]
      );
      return { final24, dynasty, drafts, links: links.rows };
    }
    const daily = (mode) => Object.entries(this.data[mode] || {}).flatMap(([dateKey, scopes]) =>
      (scopes?.[code] || []).filter((row) => !row.seeded && !row.supersededByMerge).map((row) => ({
        dateKey, clientId: row.clientId, userId: row.userId || null, name: row.name,
        score: row.score, tiebreaker: row.tiebreaker || 0, at: row.updatedAt || 0,
      })));
    return {
      final24: daily('final24'),
      dynasty: daily('dynasty'),
      drafts: (this.data.__matchParticipants || []).filter((row) => row.leagueCode === code).map((row) => ({ ...row, at: row.createdAt })),
      links: Object.entries(this.data.__userClientLinks || {}).map(([clientId, link]) => ({ clientId, userId: link.userId })),
    };
  }

  async recordVisitSource({ clientId: rawClientId, source: rawSource, dateKey = getTodayDateKey(), createdAt = Date.now() }) {
    await this.ensureReady();
    this.requireStorage();
    const clientId = String(rawClientId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const source = String(rawSource || '').trim().toLowerCase();
    if (!clientId || !/^[a-z0-9-]{1,24}$/.test(source)) return { saved: false };
    const cleanDate = sanitizeDateKey(dateKey);

    if (this.pool) {
      const res = await this.pool.query(
        `INSERT INTO player_sources (client_id, source, date_key, created_at)
         SELECT $1, $2, $3, $4
         WHERE NOT EXISTS (SELECT 1 FROM player_sources WHERE client_id = $1)
           AND NOT EXISTS (SELECT 1 FROM user_client_links WHERE client_id = $1)
           AND NOT EXISTS (
             SELECT 1 FROM user_daily_activity
             WHERE owner_key = $5 OR client_id = $1
           )
         ON CONFLICT (client_id) DO NOTHING`,
        [clientId, source, cleanDate, createdAt, `g:${clientId}`]
      );
      return { saved: (res.rowCount || 0) > 0 };
    }

    this.data.__playerSources ??= {};
    if (this.data.__playerSources[clientId]) return { saved: false };
    if (this.data.__userClientLinks?.[clientId]) return { saved: false };
    const activity = this.data.__userDailyActivity || {};
    if (activity[`g:${clientId}`] && Object.keys(activity[`g:${clientId}`]).length > 0) return { saved: false };
    for (const byDay of Object.values(activity)) {
      if (byDay && Object.values(byDay).some((row) => row?.clientId === clientId)) return { saved: false };
    }
    const snapshot = structuredClone(this.data);
    this.data.__playerSources[clientId] = { clientId, source, dateKey: cleanDate, createdAt };
    try {
      this._save();
    } catch (err) {
      this.data = snapshot;
      throw err;
    }
    return { saved: true };
  }

  async recordLiveDraftStart({ matchId: rawMatchId, dateKey = getTodayDateKey(), people: rawPeople, startedAt = Date.now() }) {
    await this.ensureReady();
    this.requireStorage();
    const matchId = String(rawMatchId || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
    const people = Math.floor(Number(rawPeople) || 0);
    if (!matchId || people < 2) return { saved: false };
    const cleanDate = sanitizeDateKey(dateKey);

    if (this.pool) {
      const res = await this.pool.query(
        `INSERT INTO live_drafts (match_id, date_key, people, started_at, finished_at)
         VALUES ($1, $2, $3, $4, NULL)
         ON CONFLICT (match_id) DO NOTHING`,
        [matchId, cleanDate, people, startedAt]
      );
      return { saved: (res.rowCount || 0) > 0 };
    }

    this.data.__liveDrafts ??= {};
    if (this.data.__liveDrafts[matchId]) return { saved: false };
    const snapshot = structuredClone(this.data);
    this.data.__liveDrafts[matchId] = { matchId, dateKey: cleanDate, people, startedAt, finishedAt: null };
    try {
      this._save();
    } catch (err) {
      this.data = snapshot;
      throw err;
    }
    return { saved: true };
  }

  async recordLiveDraftFinish({ matchId: rawMatchId, finishedAt = Date.now() }) {
    await this.ensureReady();
    this.requireStorage();
    const matchId = String(rawMatchId || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
    if (!matchId) return { updated: false };

    if (this.pool) {
      const res = await this.pool.query(
        `UPDATE live_drafts
         SET finished_at = COALESCE(finished_at, $2)
         WHERE match_id = $1 AND finished_at IS NULL`,
        [matchId, finishedAt]
      );
      return { updated: (res.rowCount || 0) > 0 };
    }

    const row = this.data.__liveDrafts?.[matchId];
    if (!row || row.finishedAt != null) return { updated: false };
    const snapshot = structuredClone(this.data);
    row.finishedAt = finishedAt;
    try {
      this._save();
    } catch (err) {
      this.data = snapshot;
      throw err;
    }
    return { updated: true };
  }

  async getOwnerNumbers({ todayDate: rawToday = getTodayDateKey() } = {}) {
    await this.ensureReady();
    this.requireStorage();
    const todayDate = sanitizeDateKey(rawToday);

    const addDaysUtc = (dateKey, delta) => {
      const d = new Date(`${dateKey}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + delta);
      return d.toISOString().slice(0, 10);
    };
    const daysDiffUtc = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

    let linkRows = [];
    let activityRows = [];
    let draftRows = [];
    let sourceRows = [];

    if (this.pool) {
      const [linksRes, actRes, draftsRes, srcRes] = await Promise.all([
        this.pool.query(`SELECT client_id, user_id FROM user_client_links`),
        this.pool.query(
          `SELECT owner_key, date_key, user_id, client_id, did_final24, did_dynasty, did_live_draft
           FROM user_daily_activity
           WHERE date_key <= $1`,
          [todayDate]
        ),
        this.pool.query(
          `SELECT date_key, finished_at FROM live_drafts WHERE date_key <= $1`,
          [todayDate]
        ),
        this.pool.query(
          `SELECT client_id, source, date_key FROM player_sources WHERE date_key <= $1`,
          [todayDate]
        ),
      ]);
      linkRows = linksRes.rows.map((r) => ({ clientId: r.client_id, userId: r.user_id }));
      activityRows = actRes.rows.map((r) => ({
        ownerKey: r.owner_key,
        dateKey: r.date_key,
        userId: r.user_id,
        clientId: r.client_id,
        didFinal24: Boolean(r.did_final24),
        didDynasty: Boolean(r.did_dynasty),
        didLiveDraft: Boolean(r.did_live_draft),
      }));
      draftRows = draftsRes.rows.map((r) => ({ dateKey: r.date_key, finished: r.finished_at != null }));
      sourceRows = srcRes.rows.map((r) => ({ clientId: r.client_id, source: r.source, dateKey: r.date_key }));
    } else {
      linkRows = Object.entries(this.data.__userClientLinks || {})
        .filter(([, link]) => link?.userId)
        .map(([clientId, link]) => ({ clientId, userId: link.userId }));
      for (const [ownerKey, byDay] of Object.entries(this.data.__userDailyActivity || {})) {
        for (const row of Object.values(byDay || {})) {
          if (!row?.dateKey || row.dateKey > todayDate) continue;
          activityRows.push({
            ownerKey,
            dateKey: row.dateKey,
            userId: row.userId || null,
            clientId: row.clientId || null,
            didFinal24: Boolean(row.didFinal24),
            didDynasty: Boolean(row.didDynasty),
            didLiveDraft: Boolean(row.didLiveDraft),
          });
        }
      }
      draftRows = Object.values(this.data.__liveDrafts || {})
        .filter((r) => r?.dateKey && r.dateKey <= todayDate)
        .map((r) => ({ dateKey: r.dateKey, finished: r.finishedAt != null }));
      sourceRows = Object.values(this.data.__playerSources || {})
        .filter((r) => r?.clientId && r?.source && r?.dateKey && r.dateKey <= todayDate)
        .map((r) => ({ clientId: r.clientId, source: r.source, dateKey: r.dateKey }));
    }

    const clientToUser = new Map();
    for (const l of linkRows) {
      if (l.clientId && l.userId) clientToUser.set(l.clientId, l.userId);
    }

    const resolvePersonKey = ({ ownerKey = '', userId = null, clientId = null }) => {
      if (ownerKey && ownerKey.startsWith('u:')) return ownerKey;
      if (userId) return `u:${userId}`;
      const cid = ownerKey && ownerKey.startsWith('g:') ? ownerKey.slice(2) : clientId;
      if (!cid) return null;
      const linked = clientToUser.get(cid);
      return linked ? `u:${linked}` : `g:${cid}`;
    };

    const personDays = new Map(); // personKey -> Set(dateKey)
    const daySets = new Map(); // dateKey -> { final24: Set, dynasty: Set, liveDraft: Set }
    const ensureDaySets = (d) => {
      let s = daySets.get(d);
      if (!s) {
        s = { final24: new Set(), dynasty: new Set(), liveDraft: new Set() };
        daySets.set(d, s);
      }
      return s;
    };

    for (const row of activityRows) {
      if (!row.didFinal24 && !row.didDynasty && !row.didLiveDraft) continue;
      const pk = resolvePersonKey(row);
      if (!pk) continue;
      let ds = personDays.get(pk);
      if (!ds) {
        ds = new Set();
        personDays.set(pk, ds);
      }
      ds.add(row.dateKey);
      const games = ensureDaySets(row.dateKey);
      if (row.didFinal24) games.final24.add(pk);
      if (row.didDynasty) games.dynasty.add(pk);
      if (row.didLiveDraft) games.liveDraft.add(pk);
    }

    const cohortByDay = new Map(); // dateKey -> { newPlayers, nextDayReturned, within7Returned }
    for (const ds of personDays.values()) {
      const sorted = [...ds].sort();
      const firstDay = sorted[0];
      if (!firstDay) continue;
      let cohort = cohortByDay.get(firstDay);
      if (!cohort) {
        cohort = { newPlayers: 0, nextDayReturned: 0, within7Returned: 0 };
        cohortByDay.set(firstDay, cohort);
      }
      cohort.newPlayers += 1;
      const nextDay = addDaysUtc(firstDay, 1);
      if (ds.has(nextDay)) cohort.nextDayReturned += 1;
      if (sorted.some((d) => {
        const diff = daysDiffUtc(firstDay, d);
        return diff >= 1 && diff <= 7;
      })) {
        cohort.within7Returned += 1;
      }
    }

    const draftsByDay = new Map();
    let firstTrackingDate = null;
    const noteTrackingDate = (d) => {
      if (!d) return;
      if (!firstTrackingDate || d < firstTrackingDate) firstTrackingDate = d;
    };

    for (const dr of draftRows) {
      noteTrackingDate(dr.dateKey);
      const cur = draftsByDay.get(dr.dateKey) || { started: 0, finished: 0 };
      cur.started += 1;
      if (dr.finished) cur.finished += 1;
      draftsByDay.set(dr.dateKey, cur);
    }

    const sourceMap = new Map();
    for (const sr of sourceRows) {
      noteTrackingDate(sr.dateKey);
      const cur = sourceMap.get(sr.source) || { source: sr.source, arrived: 0, finishedGame: 0, cameBackLater: 0 };
      cur.arrived += 1;
      const pk = resolvePersonKey({ clientId: sr.clientId });
      const ds = pk ? personDays.get(pk) : null;
      if (ds && ds.size >= 1) {
        cur.finishedGame += 1;
        if (ds.size >= 2) cur.cameBackLater += 1;
      }
      sourceMap.set(sr.source, cur);
    }

    const buildDayRow = (dateKey) => {
      const cohort = cohortByDay.get(dateKey) || { newPlayers: 0, nextDayReturned: 0, within7Returned: 0 };
      const games = daySets.get(dateKey);
      const drafts = draftsByDay.get(dateKey) || { started: 0, finished: 0 };
      const nextDayReady = addDaysUtc(dateKey, 1) < todayDate;
      const within7Ready = addDaysUtc(dateKey, 7) < todayDate;
      return {
        dateKey,
        isToday: dateKey === todayDate,
        newPlayers: cohort.newPlayers,
        nextDayReady,
        nextDayReturned: nextDayReady ? cohort.nextDayReturned : null,
        within7Ready,
        within7Returned: within7Ready ? cohort.within7Returned : null,
        final24Players: games ? games.final24.size : 0,
        dynastyPlayers: games ? games.dynasty.size : 0,
        liveDraftPlayers: games ? games.liveDraft.size : 0,
        draftsStarted: drafts.started,
        draftsFinished: drafts.finished,
      };
    };

    const days = [];
    for (let i = 0; i < 30; i += 1) {
      days.push(buildDayRow(addDaysUtc(todayDate, -i)));
    }

    let summaryNewPlayers = 0;
    let summaryDraftsStarted = 0;
    let summaryDraftsFinished = 0;
    for (let i = 1; i <= 7; i += 1) {
      const row = buildDayRow(addDaysUtc(todayDate, -i));
      summaryNewPlayers += row.newPlayers;
      summaryDraftsStarted += row.draftsStarted;
      summaryDraftsFinished += row.draftsFinished;
    }

    let nextDayRet = 0;
    let nextDayTot = 0;
    for (let i = 2; i <= 8; i += 1) {
      const row = buildDayRow(addDaysUtc(todayDate, -i));
      nextDayTot += row.newPlayers;
      nextDayRet += row.nextDayReturned || 0;
    }

    let within7Ret = 0;
    let within7Tot = 0;
    for (let i = 8; i <= 14; i += 1) {
      const row = buildDayRow(addDaysUtc(todayDate, -i));
      within7Tot += row.newPlayers;
      within7Ret += row.within7Returned || 0;
    }

    const sources = [...sourceMap.values()].sort(
      (a, b) => b.arrived - a.arrived || a.source.localeCompare(b.source)
    );

    return {
      todayDate,
      firstTrackingDate,
      summary: {
        newPlayers: summaryNewPlayers,
        nextDay: { returned: nextDayRet, total: nextDayTot },
        within7: { returned: within7Ret, total: within7Tot },
        drafts: { finished: summaryDraftsFinished, started: summaryDraftsStarted },
      },
      days,
      sources,
    };
  }
}
