#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_DIR = path.resolve(__dirname, '../../../..');
const GH_REPO = process.env.GH_REPO || 'jaderjy/court-call-nba-draft';
const BRANCH = process.env.GH_BRANCH || 'main';
const DEFAULT_WIN_GH = 'C:\\Users\\jiayu\\.gemini\\config\\plugins\\github\\skills\\github\\scripts\\gh.cmd';
const GH_CMD = process.env.GH_CLI || (fs.existsSync(DEFAULT_WIN_GH) ? DEFAULT_WIN_GH : 'gh');

const BLOCKED_PREFIXES = ['node_modules/', 'dist/', 'server/data/', '.git/'];

function usage() {
  console.error('Usage: node push-to-main.mjs [--dry-run] [--owner-approved] [--message "<msg>"] [--delete <relpath>]... <file1> [file2 ...]');
  process.exit(1);
}

function normalizeRel(inputPath) {
  const raw = String(inputPath || '').trim();
  if (!raw) throw new Error('Empty file path provided.');
  const abs = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(REPO_DIR, raw);
  const rel = path.relative(REPO_DIR, abs).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Refusing path outside repo root: ${raw}`);
  }
  for (const prefix of BLOCKED_PREFIXES) {
    if (rel === prefix.slice(0, -1) || rel.startsWith(prefix)) {
      throw new Error(`Refusing blocked path (${prefix}): ${rel}`);
    }
  }
  return { abs, rel };
}

function parseArgs(argv) {
  let dryRun = false;
  let ownerApproved = false;
  let message = '';
  const files = [];
  const deletes = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--owner-approved') {
      ownerApproved = true;
    } else if (arg === '--message' || arg === '-m') {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      message = argv[++i];
    } else if (arg === '--delete') {
      if (i + 1 >= argv.length) throw new Error('Missing value for --delete');
      deletes.push(normalizeRel(argv[++i]));
    } else if (arg === '--help' || arg === '-h') {
      usage();
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    } else {
      files.push(normalizeRel(arg));
    }
  }

  if (files.length === 0 && deletes.length === 0) {
    throw new Error('Provide at least one file path or --delete <path>.');
  }
  if (!dryRun && !ownerApproved) {
    throw new Error('This puts changes on the live site. Pass --owner-approved only when the owner asked for that.');
  }
  if (!dryRun && !message.trim()) {
    throw new Error('Missing --message "<commit message>" (or pass --dry-run).');
  }

  // Deduplicate by normalized relative path
  const seenUpload = new Set();
  const uniqueFiles = [];
  for (const item of files) {
    if (!seenUpload.has(item.rel)) {
      seenUpload.add(item.rel);
      uniqueFiles.push(item);
    }
  }
  const seenDelete = new Set();
  const uniqueDeletes = [];
  for (const item of deletes) {
    if (seenUpload.has(item.rel)) {
      throw new Error(`Path listed for both upload and --delete: ${item.rel}`);
    }
    if (!seenDelete.has(item.rel)) {
      seenDelete.add(item.rel);
      uniqueDeletes.push(item);
    }
  }

  return { dryRun, message: message.trim(), files: uniqueFiles, deletes: uniqueDeletes };
}

function ghApi(endpoint, method = 'GET', body = null) {
  const isWinCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(GH_CMD);
  const cmd = isWinCmd ? 'cmd.exe' : GH_CMD;
  const args = isWinCmd ? ['/c', GH_CMD, 'api', endpoint] : ['api', endpoint];
  if (method !== 'GET') args.push('-X', method);
  if (body !== null) args.push('--input', '-');

  const res = spawnSync(cmd, args, {
    input: body !== null ? JSON.stringify(body) : undefined,
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`gh api ${method} ${endpoint} failed (exit ${res.status}): ${res.stderr || res.stdout}`);
  }
  return JSON.parse(res.stdout);
}

function gitBlobSha(buf) {
  const header = Buffer.from(`blob ${buf.length}\0`, 'utf8');
  return crypto.createHash('sha1').update(header).update(buf).digest('hex');
}

function main() {
  const { dryRun, message, files, deletes } = parseArgs(process.argv.slice(2));

  // Verify local files before making network writes
  const prepared = files.map(({ abs, rel }) => {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`File not found or not a regular file: ${rel}`);
    }
    const buf = fs.readFileSync(abs);
    return { rel, buf, expectedSha: gitBlobSha(buf) };
  });

  if (dryRun) {
    console.log(JSON.stringify({
      dryRun: true,
      repo: GH_REPO,
      branch: BRANCH,
      repoDir: REPO_DIR,
      ghCmd: GH_CMD,
      message: message || null,
      files: prepared.map((f) => ({ path: f.rel, bytes: f.buf.length, sha1: f.expectedSha })),
      deletes: deletes.map((d) => d.rel),
    }, null, 2));
    return;
  }

  const branchRef = ghApi(`repos/${GH_REPO}/git/ref/heads/${BRANCH}`);
  const parentSha = branchRef?.object?.sha;
  if (!parentSha) throw new Error(`Could not resolve HEAD SHA for ${BRANCH}`);

  const baseCommit = ghApi(`repos/${GH_REPO}/git/commits/${parentSha}`);
  const baseTreeSha = baseCommit?.tree?.sha;
  if (!baseTreeSha) throw new Error(`Could not resolve tree SHA for commit ${parentSha}`);

  const treeEntries = [];
  const uploaded = [];
  for (const item of prepared) {
    const created = ghApi(`repos/${GH_REPO}/git/blobs`, 'POST', {
      content: item.buf.toString('base64'),
      encoding: 'base64',
    });
    if (created?.sha !== item.expectedSha) {
      throw new Error(`Blob SHA mismatch for ${item.rel}: remote=${created?.sha} local=${item.expectedSha}`);
    }
    uploaded.push({ path: item.rel, bytes: item.buf.length, sha: created.sha });
    treeEntries.push({ path: item.rel, mode: '100644', type: 'blob', sha: created.sha });
  }

  const deleted = [];
  for (const d of deletes) {
    deleted.push(d.rel);
    treeEntries.push({ path: d.rel, mode: '100644', type: 'blob', sha: null });
  }

  const newTree = ghApi(`repos/${GH_REPO}/git/trees`, 'POST', {
    base_tree: baseTreeSha,
    tree: treeEntries,
  });
  const newCommit = ghApi(`repos/${GH_REPO}/git/commits`, 'POST', {
    message,
    tree: newTree.sha,
    parents: [parentSha],
  });
  const updatedRef = ghApi(`repos/${GH_REPO}/git/refs/heads/${BRANCH}`, 'PATCH', {
    sha: newCommit.sha,
    force: false,
  });

  console.log(JSON.stringify({
    parentSha,
    baseTreeSha,
    newCommitSha: newCommit.sha,
    newTreeSha: newTree.sha,
    ref: updatedRef.ref,
    refSha: updatedRef.object.sha,
    commitUrl: `https://github.com/${GH_REPO}/commit/${newCommit.sha}`,
    filesUploaded: uploaded,
    filesDeleted: deleted,
  }, null, 2));
}

main();
