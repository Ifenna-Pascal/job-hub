import { withChecklists } from './checklist.js';
import { uid } from './seed.js';
import type { Planner, PlannerTask, Site, TaskCategory, Track, WeekGoal } from './types.js';

/** Today's date in Lagos (YYYY-MM-DD), whatever timezone the server runs in. */
export const lagosToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());

const iso = (d: Date) => d.toISOString().slice(0, 10);
const parse = (s: string) => new Date(`${s}T00:00:00Z`);

/** Monday (YYYY-MM-DD) of the week a date falls in. */
export function weekOf(date: string) {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return iso(d);
}

/** Monday–Saturday dates from `from` to the last day of that month. */
export function planDays(from: string) {
  const d = parse(from);
  const month = d.getUTCMonth();
  const out: string[] = [];
  while (d.getUTCMonth() === month) {
    if (d.getUTCDay() !== 0) out.push(iso(d));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const HOLIDAYS: Record<string, string> = { '12-25': 'Christmas Day', '01-01': "New Year's Day" };

type Seed = { title: string; notes?: string; category: TaskCategory; siteId?: string | null; link?: string };

/** Bump when the starter plan changes shape: existing AI plans are rebuilt once from today onwards. */
export const PLAN_VERSION = 3;

const shuffle = <T,>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
};
const pick = <T,>(...xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

/** Split `n` items into `parts` near-equal sizes, larger first (10, 3 → 4, 3, 3). */
const evenSizes = (n: number, parts: number) =>
  Array.from({ length: parts }, (_, i) => Math.floor(n / parts) + (i < n % parts ? 1 : 0));

/**
 * Hands out a day's applications over 2–3 platforms, always topping up the least-used eligible
 * platforms first (ties at random, avoiding yesterday's), so every platform ends up with about the same total.
 */
function makeRotation(all: Site[]) {
  const count = new Map(all.map((p) => [p.id, 0]));
  let yesterday = new Set<string>();
  return (eligible: Site[], total: number, k: number) => {
    const ranked = shuffle(eligible).sort((a, b) =>
      count.get(a.id)! - count.get(b.id)! || Number(yesterday.has(a.id)) - Number(yesterday.has(b.id)));
    const picked = ranked.slice(0, Math.max(1, Math.min(k, eligible.length)));
    const sizes = evenSizes(total, picked.length);
    yesterday = new Set(picked.map((p) => p.id));
    return picked.map((site, i) => {
      count.set(site.id, count.get(site.id)! + sizes[i]);
      return { site, n: sizes[i] };
    });
  };
}

const PROFILE_NOTES: Record<string, string> = {
  mercor: 'Upload the AI Training CV and finish the AI interview.',
  micro1: 'Finish the AI screening interview — name projects, languages and numbers.',
  turing: 'Fill in the developer profile and book the vetting test (TypeScript, Go).',
};
const keyOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The AI track plan, focused on the Nigerian AI platforms:
 *  1. The first few working days: 3–4 profile updates a day, then 2–3 applications on platforms
 *     whose profile is already done (including the ones updated that morning).
 *  2. Every working day after that: 5–6 applications, rotated so each platform gets about the same number.
 *  3. Saturdays: a short weekly review. Christmas Day: rest.
 * `updated` = platforms whose profile is already done (they get no profile task and can be applied to at once).
 */
export function buildAiPlan(sites: Site[], from = lagosToday(), updated = new Set<string>()): Planner {
  const seen = new Set<string>();
  const ng = sites.filter((s) => {
    const key = keyOf(s.name);
    if (s.track !== 'ai' || s.region !== 'nigerian' || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const link = (s: Site) => `/ai/sites/${s.id}`;

  const days = planDays(from);
  const work = days.filter((d) => !HOLIDAYS[d.slice(5)]);

  const todo = ng.filter((s) => !updated.has(s.id));
  const profileDayCount = todo.length ? Math.min(work.length, Math.max(1, Math.round(todo.length / 3.5))) : 0;
  const sizes = evenSizes(todo.length, profileDayCount);
  const profilePlan = new Map<string, Site[]>();
  let cursor = 0;
  work.slice(0, profileDayCount).forEach((d, i) => { profilePlan.set(d, todo.slice(cursor, cursor + sizes[i])); cursor += sizes[i]; });

  const tasks: PlannerTask[] = [];
  const add = (date: string, t: Seed) => tasks.push({
    id: uid(), date, title: t.title, notes: t.notes ?? '', category: t.category, siteId: t.siteId ?? null,
    link: t.link ?? '', done: false, order: tasks.filter((x) => x.date === date).length,
  });

  const rotate = makeRotation(ng);
  const ready = new Set(updated);
  const perWeek = new Map<string, number>();

  for (const date of days) {
    const holiday = HOLIDAYS[date.slice(5)];
    if (holiday) { add(date, { title: `${holiday} — rest`, category: 'rest' }); continue; }

    // Profiles first…
    const profiles = profilePlan.get(date) ?? [];
    for (const s of profiles) {
      add(date, {
        title: `Update your ${s.name} profile`,
        notes: PROFILE_NOTES[keyOf(s.name)] ?? 'Headline, skills, latest CV, availability and payout details.',
        category: 'profile', siteId: s.id, link: link(s),
      });
      ready.add(s.id);
    }

    // …then applications, only on platforms whose profile is done.
    const eligible = ng.filter((s) => ready.has(s.id));
    if (eligible.length) {
      const total = profiles.length ? pick(2, 3) : pick(5, 6);
      const k = profiles.length ? pick(1, 2) : pick(2, 2, 3);
      for (const { site, n } of rotate(eligible, total, k)) {
        add(date, {
          title: `Apply to ${n} ${site.name} role${n === 1 ? '' : 's'}`,
          notes: `Job Scout → Nigerian → ${site.name}, or the ${site.name} dashboard. Log each one in Applications.`,
          category: 'apply', siteId: site.id, link: link(site),
        });
        perWeek.set(weekOf(date), (perWeek.get(weekOf(date)) ?? 0) + n);
      }
    }

    if (parse(date).getUTCDay() === 6 && !profiles.length) {
      add(date, { title: 'Weekly review: log replies, assessments and earnings; follow up where due', category: 'review', link: '/ai/applications' });
    }
  }

  // Goals per week, from what the plan actually schedules.
  const goals: WeekGoal[] = [];
  const goal = (week: string, text: string) => goals.push({ id: uid(), week, text, done: false });
  const profileDays = [...profilePlan.keys()];
  for (const week of [...new Set(days.map(weekOf))]) {
    const n = profileDays.filter((d) => weekOf(d) === week).reduce((a, d) => a + profilePlan.get(d)!.length, 0);
    if (n) goal(week, `${n} platform profile${n === 1 ? '' : 's'} updated`);
    const apps = perWeek.get(week);
    if (apps) goal(week, `${apps} applications sent and logged`);
  }

  return { tasks, goals, createdAt: new Date().toISOString(), version: PLAN_VERSION };
}

/**
 * Rebuild an older plan from today onwards. Keeps every earlier day and every ticked task,
 * and treats platforms whose profile task was ticked as already updated.
 */
export function upgradeAiPlan(old: Planner, sites: Site[], from = lagosToday()): Planner {
  return upgradePlan(old, (updated) => buildAiPlan(sites, from, updated), from);
}
export function upgradeSoftwarePlan(old: Planner, sites: Site[], from = lagosToday()): Planner {
  return upgradePlan(old, (updated) => buildSoftwarePlan(sites, from, updated), from);
}
function upgradePlan(old: Planner, build: (updated: Set<string>) => Planner, from: string): Planner {
  const updated = new Set(old.tasks.filter((t) => t.done && t.category === 'profile').map((t) => t.siteId ?? t.title));
  const fresh = build(updated);
  const thisWeek = weekOf(from);
  const kept = old.tasks.filter((t) => t.date < from || t.done);
  return {
    tasks: [...kept, ...fresh.tasks.map((t) => ({ ...t, order: t.order + kept.filter((k) => k.date === t.date).length }))],
    goals: [...old.goals.filter((g) => g.week < thisWeek), ...fresh.goals],
    createdAt: old.createdAt || fresh.createdAt,
    version: fresh.version,
  };
}

/* ---------------- Software Jobs ---------------- */

export const SOFTWARE_PLAN_VERSION = 1;

const ROLE_LABEL = { frontend: 'front-end', backend: 'back-end', fullstack: 'full-stack' } as const;
const CV_LABEL = { frontend: 'Front-end', backend: 'Back-end', fullstack: 'Full-stack' } as const;
type Kind = keyof typeof ROLE_LABEL;

/** One-off setup tasks, in order. `site` names a Job Sites entry to link to. */
const SOFTWARE_SETUP: { title: string; notes: string; site?: string; link?: string }[] = [
  { title: 'Upload your 3 CVs: front end, back end, full stack', notes: 'Info Bank → CVs. Check the text read from each file; AI drafts and cover letters use it.', link: '/software/bank#cvs' },
  { title: 'Add your cover letters (one per role kind)', notes: 'Info Bank → Cover letters: upload or paste them. Use {company} and {role} where the job details go.', link: '/software/bank#cover-letters' },
  { title: 'Refresh LinkedIn: headline, "Open to work", featured projects', notes: 'Headline from Info Bank; Open to work visible to recruiters only; pin 2–3 shipped projects.', site: 'LinkedIn Jobs' },
  { title: 'Polish GitHub: profile README and pinned repos', notes: 'Pin 4–6 repos with a clear README, screenshots and a live link. Recent commits help.' },
  { title: 'Set up Wellfound: profile, salary and remote preferences', notes: 'Startups read this instead of a CV; mention payments, e-commerce and web3 work.', site: 'Wellfound' },
  { title: 'Apply to Arc.dev', notes: 'Profile review, then a technical interview.', site: 'Arc.dev' },
  { title: 'Apply to Turing (developer vetting)', notes: 'Take the TypeScript and Go tests when ready.', site: 'Turing' },
  { title: 'Apply to Lemon.io and Braintrust', notes: 'Contract work with startups; keep rates in Info Bank → Expected rate.', site: 'Lemon.io' },
  { title: 'Join Reactiflux and Gophers Slack; read the jobs channels', notes: 'Introduce yourself; help someone before asking for anything.', site: 'Reactiflux (Discord)' },
];

/**
 * Outreach that finds work before it's posted (from the job-hunting thread): one a day, in turn.
 * The "Job hunting website feasibility" test found HN and company boards gave the best results,
 * so they come up most often.
 */
const SOFTWARE_OUTREACH: { title: string; notes: string; site?: string }[] = [
  { title: 'Hacker News "Who is hiring?": contact 3 companies that fit', notes: 'Job Scout → source "Hacker News". Email or apply directly; mention the HN post.', site: 'Hacker News: Who is hiring?' },
  { title: 'LinkedIn post search: reply to 3 hiring posts', notes: 'Comment first, then message the poster with a 2-line intro and one relevant project.', site: 'LinkedIn post search: hiring' },
  { title: 'Ask for 2 referrals', notes: 'Message people at companies you applied to (ex-colleagues, community friends). Log who you asked in the application notes.' },
  { title: 'Hacker News "Who is hiring?": contact 3 more companies', notes: 'Prefer posts written by founders or engineers; keep the note short and specific.', site: 'Hacker News: Who is hiring?' },
  { title: 'X live search: reply to 2 fresh "hiring" posts', notes: 'Only posts from the last day or two; offer one concrete idea, not just "DM me".', site: 'X live search: hiring' },
  { title: 'Communities: check jobs channels and r/forhire', notes: 'Reactiflux, Gophers Slack, r/forhire, r/remotejs. Reply fast to [Hiring] posts that fit.', site: 'r/forhire (Reddit)' },
  { title: 'Funded startups: pitch 3 founders on Wellfound', notes: '"Recently funded" filter → a 50-word intro offering hands-on help with their stack.', site: 'Wellfound' },
  { title: 'Open source: one Algora bounty or issue in a funded project', notes: 'Contribute before you pitch: a merged PR is the best intro to a maintainer.', site: 'Algora' },
];

/**
 * The Software Jobs plan:
 *  1. The first few working days: 3 setup tasks a day (CVs, cover letters, profiles), plus 2 applications.
 *  2. Every working day after that: 5–6 applications over two role kinds (front end, back end, full stack in turn,
 *     so each gets about the same number), and one outreach task.
 *  3. Wednesdays: follow-ups. Saturdays: a weekly review. Christmas Day: rest.
 */
export function buildSoftwarePlan(sites: Site[], from = lagosToday(), done = new Set<string>()): Planner {
  const mine = sites.filter((s) => s.track === 'frontend');
  const siteByName = (n?: string) => (n ? mine.find((s) => s.name.toLowerCase() === n.toLowerCase()) : undefined);
  const days = planDays(from);
  const work = days.filter((d) => !HOLIDAYS[d.slice(5)]);

  const setup = SOFTWARE_SETUP.filter((t) => !done.has(t.title) && !(siteByName(t.site) && done.has(siteByName(t.site)!.id)));
  const setupDays = new Map<string, typeof setup>();
  work.slice(0, Math.ceil(setup.length / 3)).forEach((d, i) => setupDays.set(d, setup.slice(i * 3, i * 3 + 3)));

  const tasks: PlannerTask[] = [];
  const add = (date: string, t: Seed) => tasks.push({
    id: uid(), date, title: t.title, notes: t.notes ?? '', category: t.category, siteId: t.siteId ?? null,
    link: t.link ?? '', done: false, order: tasks.filter((x) => x.date === date).length,
  });

  const count: Record<Kind, number> = { frontend: 0, backend: 0, fullstack: 0 };
  let lastKinds: Kind[] = [];
  const perWeek = new Map<string, { apps: number; outreach: number }>();
  const week = (d: string) => { const w = weekOf(d); if (!perWeek.has(w)) perWeek.set(w, { apps: 0, outreach: 0 }); return perWeek.get(w)!; };
  let outreach = 0;

  for (const date of days) {
    const holiday = HOLIDAYS[date.slice(5)];
    if (holiday) { add(date, { title: `${holiday} — rest`, category: 'rest' }); continue; }
    const dow = parse(date).getUTCDay();
    const setupToday = setupDays.get(date) ?? [];
    for (const t of setupToday) {
      const site = siteByName(t.site);
      add(date, { title: t.title, notes: t.notes, category: 'profile', siteId: site?.id ?? null, link: t.link ?? (site ? `/software/sites/${site.id}` : '') });
    }

    // Applications: the two role kinds with the fewest so far (ties at random, not yesterday's pair).
    const total = setupToday.length ? 2 : pick(5, 6);
    const kinds = setupToday.length ? [shuffle(['frontend', 'backend', 'fullstack'] as Kind[]).sort((a, b) => count[a] - count[b])[0]]
      : shuffle(['frontend', 'backend', 'fullstack'] as Kind[]).sort((a, b) => count[a] - count[b] || Number(lastKinds.includes(a)) - Number(lastKinds.includes(b))).slice(0, 2);
    lastKinds = kinds;
    const sizes = evenSizes(total, kinds.length);
    kinds.forEach((k, i) => {
      count[k] += sizes[i];
      add(date, {
        title: `Apply to ${sizes[i]} ${ROLE_LABEL[k]} role${sizes[i] === 1 ? '' : 's'}`,
        notes: `Job Scout → Matches (search "${ROLE_LABEL[k]}"). Use the ${CV_LABEL[k]} CV and start from your ${CV_LABEL[k]} cover letter, edited for the job. Log each one in Applications.`,
        category: 'apply', link: '/software/scout',
      });
      week(date).apps += sizes[i];
    });

    if (!setupToday.length && dow !== 6) {
      const o = SOFTWARE_OUTREACH[outreach++ % SOFTWARE_OUTREACH.length];
      const site = siteByName(o.site);
      add(date, { title: o.title, notes: o.notes, category: 'scout', siteId: site?.id ?? null, link: site ? `/software/sites/${site.id}` : '/software/applications' });
      week(date).outreach += 1;
    }
    if (dow === 3) add(date, { title: 'Follow up on applications that are due', notes: 'Applications → anything past its follow-up date: a short, polite check-in.', category: 'followup', link: '/software/applications' });
    if (dow === 6) add(date, { title: 'Weekly review: what worked, by source', notes: 'Which sources and CVs got replies? Drop what gets none; do more of what works. Update stages in Applications.', category: 'review', link: '/software/applications' });
  }

  const goals: WeekGoal[] = [];
  for (const [w, n] of perWeek) {
    if (n.apps) goals.push({ id: uid(), week: w, text: `${n.apps} applications sent and logged`, done: false });
    if (n.outreach) goals.push({ id: uid(), week: w, text: `${n.outreach} outreach tasks (posts, referrals, founders)`, done: false });
  }
  const setupWeeks = new Set([...setupDays.keys()].map(weekOf));
  for (const w of setupWeeks) goals.push({ id: uid(), week: w, text: 'CVs, cover letters and profiles ready', done: false });

  return { tasks, goals, createdAt: new Date().toISOString(), version: SOFTWARE_PLAN_VERSION };
}

export const emptyPlanner = (): Planner => ({ tasks: [], goals: [], createdAt: '' });

export function starterPlan(track: Track, sites: Site[]): Planner {
  return withChecklists(track === 'ai' ? buildAiPlan(sites) : buildSoftwarePlan(sites));
}
