import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { getEasternGraceDate, getTodayDateKey } from '../shared/dailyCalendar.js';
import { computeUnifiedStreak, isDynastyR1Won } from '../shared/streakEngine.js';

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
             AND to_regclass('public.final24_leaderboard_entries') IS NOT NULL
             AND to_regclass('public.profiles') IS NOT NULL
             AND to_regclass('public.user_client_links') IS NOT NULL
             AND to_regclass('public.user_daily_activity') IS NOT NULL
             AND to_regclass('public.user_streaks') IS NOT NULL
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
    if (this.pool) {
      const res = await this.pool.query(
        `WITH own AS (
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
           (SELECT jsonb_agg(leaders ORDER BY score DESC, win_prob DESC, updated_at ASC, client_id COLLATE "C") FROM leaders) AS leaders`,
        [cleanDate, cleanGroup, cleanId, cleanUserId]
      );
      const row = res.rows[0];
      const mapEntry = (v) => ({
        clientId: v.client_id,
        userId: v.user_id || null,
        name: v.name,
        cleared: Boolean(v.cleared),
        score: Number(v.score),
        tiebreaker: Number(v.win_prob),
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
        totalEntries,
        myRank,
        myEntry: own ? { name: own.name, cleared: own.cleared, score: own.score, tiebreaker: own.tiebreaker, meta: own.meta, updatedAt: own.updatedAt, rank: myRank, isYou: true } : null,
        percentile,
        top: leaders.map((e, i) => ({
          rank: i + 1, name: e.name, cleared: e.cleared, score: e.score, tiebreaker: e.tiebreaker, meta: e.meta,
          isYou: isOwn(e), updatedAt: e.updatedAt,
        })),
      };
    }
    const bucket = this._getBucket('final24', cleanDate, cleanGroup).filter((e) => !e.supersededByMerge);
    const sorted = this._sortFinal24Entries(bucket);
    const isOwn = (e) => Boolean((cleanUserId && e.userId === cleanUserId) || (cleanId && e.clientId === cleanId));
    const myIdx = (cleanId || cleanUserId) ? sorted.findIndex(isOwn) : -1;
    const myRank = myIdx !== -1 ? myIdx + 1 : null;
    const totalEntries = sorted.length;
    const percentile = myRank && totalEntries > 0 ? Math.max(1, Math.min(100, Math.ceil((myRank / totalEntries) * 100))) : null;
    const myRaw = myIdx !== -1 ? sorted[myIdx] : null;
    return {
      mode: 'final24',
      dateKey: cleanDate,
      groupCode: cleanGroup,
      storage: this.storageMode,
      totalEntries,
      myRank,
      myEntry: myRaw ? { name: myRaw.name, cleared: Boolean(myRaw.cleared), score: myRaw.score, tiebreaker: myRaw.tiebreaker, meta: sanitizeMeta('final24', myRaw.meta), updatedAt: myRaw.updatedAt, rank: myRank, isYou: true } : null,
      percentile,
      top: sorted.slice(0, 20).map((e, i) => ({
        rank: i + 1, name: e.name, cleared: Boolean(e.cleared), score: e.score, tiebreaker: e.tiebreaker,
        meta: sanitizeMeta('final24', e.meta), isYou: isOwn(e), updatedAt: e.updatedAt,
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
        const result = update(current);
        if (current) {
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
    if (initial && (!this.data._final24Attempts[key] || existingMeta?.supersededByMerge)) {
      this.data._final24Attempts[key] = structuredClone(initial);
      this.data._final24Meta[key] = { userId, supersededByMerge: false };
    }
    const isSuperseded = Boolean(this.data._final24Meta[key]?.supersededByMerge);
    const current = isSuperseded ? null : (this.data._final24Attempts[key] ?? null);
    const result = update(current);
    if (current && userId) {
      this.data._final24Meta[key] = {
        ...(this.data._final24Meta[key] || {}),
        userId: this.data._final24Meta[key]?.userId || userId,
        supersededByMerge: false,
      };
    }
    try { this._save(); } catch (error) { this.data = snapshot; throw error; }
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

  async updateProfile({ userId: rawUserId, displayName, avatarUrl }) {
    await this.ensureReady();
    this.requireStorage();
    const userId = String(rawUserId || '').trim();
    if (!userId) throw new Error('Missing userId for profile update.');
    const cleanName = String(displayName || 'Hooper').replace(/\s+/g, ' ').trim().slice(0, 32) || 'Hooper';
    const cleanAvatar = String(avatarUrl || '').trim().slice(0, 500);
    const now = Date.now();

    if (this.pool) {
      const res = await this.pool.query(
        `INSERT INTO profiles (user_id, display_name, avatar_url, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $4)
         ON CONFLICT (user_id) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               avatar_url = EXCLUDED.avatar_url,
               updated_at = EXCLUDED.updated_at
         RETURNING user_id, display_name, avatar_url, handle, jersey_config, pinned_banners, preferences, is_public, created_at, updated_at`,
        [userId, cleanName, cleanAvatar, now]
      );
      return this._mapProfileRow(res.rows[0], true);
    }

    if (!this.data.__profiles || typeof this.data.__profiles !== 'object') {
      this.data.__profiles = {};
    }
    const prev = this.data.__profiles[userId] ? { ...this.data.__profiles[userId] } : null;
    const row = {
      userId,
      displayName: cleanName,
      avatarUrl: cleanAvatar,
      handle: prev?.handle || null,
      jerseyConfig: prev?.jerseyConfig || {},
      pinnedBanners: prev?.pinnedBanners || [],
      preferences: prev?.preferences || {},
      isPublic: Boolean(prev?.isPublic),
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
      const res = await this.pool.query(`DELETE FROM profiles WHERE user_id = $1`, [userId]);
      await this.pool.query(`DELETE FROM user_daily_activity WHERE user_id = $1`, [userId]).catch(() => {});
      await this.pool.query(`DELETE FROM user_streaks WHERE user_id = $1`, [userId]).catch(() => {});
      return (res.rowCount || 0) > 0;
    }

    if (!this.data.__profiles || !this.data.__profiles[userId]) return false;
    const snapshot = structuredClone(this.data);
    delete this.data.__profiles[userId];
    if (this.data.__userClientLinks) {
      for (const [cid, link] of Object.entries(this.data.__userClientLinks)) {
        if (link?.userId === userId) delete this.data.__userClientLinks[cid];
      }
    }
    if (this.data.__userDailyActivity) delete this.data.__userDailyActivity[`u:${userId}`];
    if (this.data.__userStreaks) delete this.data.__userStreaks[`u:${userId}`];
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
            if (row.state?.status === 'complete') backfilledActivity.push({ dateKey: row.date_key, mode: 'final24' });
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

        // 6. Union user_daily_activity (past days union all; active days skip superseded modes)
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

        await connection.query('COMMIT');
        return { ok: true, claimed: !wasAlreadyLinked, mergedConflict, streak };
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
        if (state?.status === 'complete') backfilledActivity.push({ dateKey: dk, mode: 'final24' });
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

    // 6. Union activity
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
    return { ok: true, claimed: !wasAlreadyLinked, mergedConflict, streak };
  }
}
