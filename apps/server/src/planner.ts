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
 * Rebuild an older AI plan from today onwards. Keeps every earlier day and every ticked task,
 * and treats platforms whose profile task was ticked as already updated.
 */
export function upgradeAiPlan(old: Planner, sites: Site[], from = lagosToday()): Planner {
  const updated = new Set(old.tasks.filter((t) => t.done && t.category === 'profile' && t.siteId).map((t) => t.siteId!));
  const fresh = buildAiPlan(sites, from, updated);
  const thisWeek = weekOf(from);
  const kept = old.tasks.filter((t) => t.date < from || t.done);
  return {
    tasks: [...kept, ...fresh.tasks.map((t) => ({ ...t, order: t.order + kept.filter((k) => k.date === t.date).length }))],
    goals: [...old.goals.filter((g) => g.week < thisWeek), ...fresh.goals],
    createdAt: old.createdAt || fresh.createdAt,
    version: PLAN_VERSION,
  };
}

export const emptyPlanner = (): Planner => ({ tasks: [], goals: [], createdAt: '' });

export function starterPlan(track: Track, sites: Site[]): Planner {
  return track === 'ai' ? buildAiPlan(sites) : { ...emptyPlanner(), createdAt: new Date().toISOString() };
}
