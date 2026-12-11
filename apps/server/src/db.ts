import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withChecklists } from './checklist.js';
import { PLAN_VERSION, SOFTWARE_PLAN_VERSION, emptyPlanner, starterPlan, upgradeAiPlan, upgradeSoftwarePlan } from './planner.js';
import { pgDeleteFile, pgFiles, pgGet, pgInit, pgPutFile, pgSet, usePg } from './pgstore.js';
import {
  GLOBAL_AI_SITES, NIGERIAN_AI_SITES, OLD_FRONTEND_FILTER, OLD_FRONTEND_PROFILE, SOFTWARE_AVAILABILITY, SOFTWARE_COMPANY_BOARDS, SOFTWARE_FILTER,
  SOFTWARE_HEADLINE, SOFTWARE_NOTES, SOFTWARE_SITES, TELEGRAM_CHANNELS, TWITTER_HANDLES, defaultSources, makeSite, makeSoftwareSite, seed, uid,
} from './seed.js';
import { TRACKS, type Application, type DB, type Site, type SiteGroup } from './types.js';

/**
 * Local: apps/server/data. DATA_DIR can point at a persistent disk. If that folder can't be
 * created (e.g. DATA_DIR=/var/data on a plan without a disk), fall back to the app's own
 * folder instead of crashing — with Postgres in use, it only holds temporary copies anyway.
 */
function pickDataDir() {
  const fallback = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data');
  const wanted = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : fallback;
  try {
    fs.mkdirSync(path.join(wanted, 'uploads'), { recursive: true });
    return wanted;
  } catch (e) {
    console.warn(`DATA_DIR ${wanted} is not writable (${(e as Error).message}); using ${fallback} instead.`);
    fs.mkdirSync(path.join(fallback, 'uploads'), { recursive: true });
    return fallback;
  }
}
export const DATA_DIR = pickDataDir();
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const DB_FILE = path.join(DATA_DIR, 'db.json');

/* eslint-disable @typescript-eslint/no-explicit-any */
/** v1 (single AI track, one CV, no auth) → v2. Keeps everything the user already entered. */
function migrateV1(old: any): DB {
  const next = seed();
  next.banks.ai = {
    profile: { ...next.banks.ai.profile, ...old.profile },
    customFields: old.customFields ?? next.banks.ai.customFields,
    answers: old.answers ?? next.banks.ai.answers,
    drafts: [],
    coverLetters: [],
  };
  if (old.cv) {
    next.cvs.push(
      { id: uid(), track: 'ai', label: 'AI Training CV', fileName: old.cv.fileName, storedName: old.cv.storedName, uploadedAt: old.cv.uploadedAt, isDefault: true },
      { id: uid(), track: 'frontend', label: 'Main CV', fileName: old.cv.fileName, storedName: old.cv.storedName, uploadedAt: old.cv.uploadedAt, isDefault: true },
    );
  }

  // Old AI sites: keep their data; the ones on the user's own list become "Nigerian" and take its naming/order.
  const oldSites: any[] = old.sites ?? [];
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const upgrade = (s: any, patch: Partial<Site>): Site => ({ earnings: [], assessments: [], ...s, track: 'ai', ...patch });
  const used = new Set<string>();
  const nigerian = NIGERIAN_AI_SITES.map(([name, url, hints]) => {
    const match = oldSites.find((s) => norm(s.name) === norm(name));
    if (match) { used.add(match.id); return upgrade(match, { name, region: 'nigerian' }); }
    return makeSite('ai', 'nigerian', name, url, hints);
  });
  const globals = oldSites.filter((s) => !used.has(s.id)).map((s) => upgrade(s, { region: 'global' }));
  for (const [name, url, hints] of GLOBAL_AI_SITES) {
    if (!globals.some((s) => norm(s.name) === norm(name))) globals.push(makeSite('ai', 'global', name, url, hints));
  }
  next.sites = [...nigerian, ...globals, ...next.sites.filter((s) => s.track === 'frontend')];

  for (const j of Object.values<any>(old.jobs ?? {})) next.jobs[j.id] = { ...j, tracks: ['ai'] };
  next.jobDetails = old.jobDetails ?? {};
  next.jobState = old.jobState ?? {};
  if (old.filter) next.filters.ai = old.filter;
  next.lastScrape = old.lastScrape ?? null;

  for (const [jobId, st] of Object.entries<any>(next.jobState)) {
    const job = next.jobs[jobId];
    if (st.status !== 'applied' || !job) continue;
    const app: Application = {
      id: uid(), track: 'ai', jobId, siteId: null, title: job.title, company: job.company, url: job.applyUrl, pay: job.pay,
      stage: 'applied', cvId: next.cvs.find((c) => c.track === 'ai')?.id ?? null, appliedAt: st.at, followUpAt: null,
      notes: '', history: [{ stage: 'applied', at: st.at, by: 'Owner' }], createdBy: 'Owner', updatedAt: st.at,
    };
    next.applications.push(app);
  }
  return next;
}

function loadFile(): DB {
  if (!fs.existsSync(DB_FILE)) {
    const fresh = backfill(seed());
    fs.writeFileSync(DB_FILE, JSON.stringify(fresh, null, 2));
    return fresh;
  }
  const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  if (raw.version !== 2) {
    fs.copyFileSync(DB_FILE, DB_FILE.replace(/\.json$/, `.v1-backup.json`));
    const migrated = migrateV1(raw);
    fs.writeFileSync(DB_FILE, JSON.stringify(migrated, null, 2));
    return migrated;
  }
  return backfill({ ...seed(), ...raw });
}

/** Fill fields added after the store was created, without touching user data. */
function backfill(d: DB): DB {
  const def = defaultSources();
  const seededBefore = d.sources?.seededChannels;
  d.sources = { ...def, ...d.sources, companyBoards: d.sources.companyBoards ?? def.companyBoards };
  // New built-in Telegram channels: add each one once.
  const offered = new Set((seededBefore ?? ['GigFinderNG']).map((c) => c.toLowerCase()));
  for (const name of TELEGRAM_CHANNELS) {
    if (offered.has(name.toLowerCase())) continue;
    if (!d.sources.telegramChannels.some((c) => c.name.toLowerCase() === name.toLowerCase())) d.sources.telegramChannels.push({ id: uid(), name, track: 'ai', enabled: true });
    offered.add(name.toLowerCase());
  }
  d.sources.seededChannels = [...offered];
  for (const s of d.sites) {
    s.twitter ??= TWITTER_HANDLES[s.name.toLowerCase()] ?? '';
    s.updates ??= [];
  }
  for (const t of TRACKS) { d.banks[t].drafts ??= []; d.banks[t].coverLetters ??= []; }
  d.planners ??= { ai: emptyPlanner(), frontend: emptyPlanner() };
  d.ownerTasks ??= [];
  d.preps ??= [];
  d.images ??= {};
  d.clients ??= [];
  d.clientTasks ??= [];
  for (const t of d.clientTasks) t.links ??= [];
  for (const a of d.clientApps) if (a.track === undefined) a.track = (a.jobId && d.jobs[a.jobId]?.tracks?.[0]) || null;
  d.clientApps ??= [];
  d.vaultKey ??= randomBytes(32).toString('hex');
  d.ownerReminderDay ??= '';
  d.migrations ??= [];
  if (!d.migrations.includes('software-track-v1')) { toSoftwareTrack(d); d.migrations.push('software-track-v1'); }
  // First time only: give each track its starter plan (later edits are never overwritten).
  for (const t of TRACKS) if (!d.planners[t]?.createdAt) d.planners[t] = starterPlan(t, d.sites);
  // The AI starter plan changed: rebuild it once from today, keeping earlier days as they were.
  if ((d.planners.ai.version ?? 1) < PLAN_VERSION) d.planners.ai = upgradeAiPlan(d.planners.ai, d.sites);
  if ((d.planners.frontend.version ?? 0) < SOFTWARE_PLAN_VERSION) d.planners.frontend = upgradeSoftwarePlan(d.planners.frontend, d.sites);
  for (const t of TRACKS) withChecklists(d.planners[t]);
  return d;
}

/**
 * Front-end Jobs became Software Jobs (front end, back end, full stack). Runs once. Your own edits win:
 * match rules and profile text change only if they are still the old defaults.
 */
function toSoftwareTrack(d: DB) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const groupOf: Record<string, SiteGroup> = { wellfound: 'board', linkedinjobs: 'board', remoteok: 'board', weworkremotely: 'board', arcdev: 'network', toptal: 'network', braintrust: 'network' };
  for (const s of d.sites.filter((x) => x.track === 'frontend')) s.group ??= s.region === 'nigerian' ? 'nigerian' : groupOf[norm(s.name)] ?? 'board';
  for (const entry of SOFTWARE_SITES) {
    if (!d.sites.some((s) => s.track === 'frontend' && norm(s.name) === norm(entry[1]))) d.sites.push(makeSoftwareSite(entry));
  }
  if (JSON.stringify(d.filters.frontend) === JSON.stringify(OLD_FRONTEND_FILTER)) d.filters.frontend = SOFTWARE_FILTER;
  const p = d.banks.frontend.profile;
  if (p.headline === OLD_FRONTEND_PROFILE.headline) p.headline = SOFTWARE_HEADLINE;
  if (p.availability === OLD_FRONTEND_PROFILE.availability) p.availability = SOFTWARE_AVAILABILITY;
  if (p.assistantNotes === OLD_FRONTEND_PROFILE.assistantNotes) p.assistantNotes = SOFTWARE_NOTES;
  for (const [name, ats, slug] of SOFTWARE_COMPANY_BOARDS) {
    if (!d.sources.companyBoards.some((b) => b.ats === ats && b.slug === slug)) d.sources.companyBoards.push({ id: uid(), name, ats, slug, track: 'frontend', enabled: true });
  }
}

/** Scraped data is large and changes only on scrapes, so Postgres stores it apart from your own data. */
const splitJobs = (d: DB) => {
  const { jobs, jobDetails, tweetCache, ...core } = d;
  return { core, jobs: { jobs, jobDetails, tweetCache } };
};

async function load(): Promise<DB> {
  if (!usePg) return loadFile();
  await pgInit();
  const core = await pgGet('core');
  const d = backfill(core ? { ...seed(), ...JSON.parse(core) } : seed());
  const jobs = await pgGet('jobs');
  if (jobs) Object.assign(d, JSON.parse(jobs));
  // The server's own disk is temporary on free hosting: bring CV files back from Postgres.
  for (const f of await pgFiles()) fs.writeFileSync(path.join(UPLOAD_DIR, f.name), f.data);
  console.log(`Loaded data from Postgres${core ? '' : ' (fresh start)'}`);
  return d;
}

export const db: DB = await load();

let timer: NodeJS.Timeout | null = null;
let lastJobs = '';
let writing: Promise<void> = Promise.resolve();

/** Debounced save: to Postgres when DATABASE_URL is set, otherwise an atomic write of db.json. */
export function save() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    if (!usePg) {
      const tmp = DB_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
      fs.renameSync(tmp, DB_FILE);
      return;
    }
    const parts = splitJobs(db);
    const core = JSON.stringify(parts.core);
    const jobs = JSON.stringify(parts.jobs);
    writing = writing
      .then(async () => {
        await pgSet('core', core);
        if (jobs !== lastJobs) { await pgSet('jobs', jobs); lastJobs = jobs; }
      })
      .catch((e) => console.error('Saving to Postgres failed:', (e as Error).message));
  }, usePg ? 400 : 150);
}
save(); // write the loaded data back once (first boot, or anything backfill added)

/** Keep an uploaded file (already in UPLOAD_DIR) in Postgres too, when Postgres is in use. */
export async function storeFile(name: string) {
  if (usePg) await pgPutFile(name, fs.readFileSync(path.join(UPLOAD_DIR, name)));
}
export async function dropFile(name: string) {
  if (usePg) await pgDeleteFile(name);
}

/** Swap the whole store for a restored backup (keeps the same object so every importer sees it). */
export function replaceDb(next: DB) {
  const filled = backfill({ ...seed(), ...next, version: 2 });
  for (const k of Object.keys(db)) delete (db as unknown as Record<string, unknown>)[k];
  Object.assign(db, filled);
  save();
}
