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
export const PLAN_VERSION = 2;

const shuffle = <T,>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
};

/** Apply targets per working day: 5 or 6 applications, split over 2–3 platforms, balanced across all platforms. */
function roundRobin(platforms: Site[], days: string[]) {
  const count = new Map(platforms.map((p) => [p.id, 0]));
  let yesterday = new Set<string>();
  return days.map((date) => {
    const total = Math.random() < 0.5 ? 5 : 6;
    const k = Math.min(platforms.length, Math.random() < 0.6 ? 2 : 3);
    // Least-used first (ties broken at random), and avoid repeating yesterday's platforms when possible.
    const ranked = shuffle(platforms).sort((a, b) =>
      count.get(a.id)! - count.get(b.id)! || Number(yesterday.has(a.id)) - Number(yesterday.has(b.id)));
    const picked = ranked.slice(0, k);
    const base = Math.floor(total / k);
    let extra = total - base * k;
    const split = picked.map((site) => {
      const n = base + (extra-- > 0 ? 1 : 0);
      count.set(site.id, count.get(site.id)! + n);
      return { site, n };
    });
    yesterday = new Set(picked.map((p) => p.id));
    return { date, split };
  });
}

/**
 * The AI track plan, focused on the Nigerian AI platforms:
 *  1. The first two working days: update the profile on every platform.
 *  2. Every working day after that: 5–6 applications, rotated so each platform gets about the same number.
 *  3. Saturdays: a short weekly review. Christmas Day: rest.
 */
export function buildAiPlan(sites: Site[], from = lagosToday()): Planner {
  const seen = new Set<string>();
  const ng = sites.filter((s) => {
    const key = s.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (s.track !== 'ai' || s.region !== 'nigerian' || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const link = (s: Site) => `/ai/sites/${s.id}`;

  const days = planDays(from);
  const work = days.filter((d) => !HOLIDAYS[d.slice(5)]);
  const profileDays = work.slice(0, 2);
  const applyDays = work.slice(2);

  const tasks: PlannerTask[] = [];
  const add = (date: string, t: Seed) => tasks.push({
    id: uid(), date, title: t.title, notes: t.notes ?? '', category: t.category, siteId: t.siteId ?? null,
    link: t.link ?? '', done: false, order: tasks.filter((x) => x.date === date).length,
  });

  // 1. Profiles, split evenly over the first two working days.
  const PROFILE_NOTES: Record<string, string> = {
    mercor: 'Upload the AI Training CV and finish the AI interview.',
    micro1: 'Finish the AI screening interview — name projects, languages and numbers.',
    turing: 'Fill in the developer profile and book the vetting test (TypeScript, Go).',
  };
  const perDay = Math.ceil(ng.length / Math.max(1, profileDays.length));
  ng.forEach((s, i) => {
    const date = profileDays[Math.min(profileDays.length - 1, Math.floor(i / perDay))];
    if (!date) return;
    add(date, {
      title: `Update your ${s.name} profile`,
      notes: PROFILE_NOTES[s.name.toLowerCase().replace(/[^a-z0-9]/g, '')] ?? 'Headline, skills, latest CV, availability and payout details.',
      category: 'profile', siteId: s.id, link: link(s),
    });
  });

  // 2. Round-robin applications.
  const perWeek = new Map<string, number>();
  const rr = roundRobin(ng, applyDays);
  for (const { date, split } of rr) {
    for (const { site, n } of split) {
      add(date, {
        title: `Apply to ${n} ${site.name} role${n === 1 ? '' : 's'}`,
        notes: `Job Scout → Nigerian → ${site.name}, or the ${site.name} dashboard. Log each one in Applications.`,
        category: 'apply', siteId: site.id, link: link(site),
      });
      perWeek.set(weekOf(date), (perWeek.get(weekOf(date)) ?? 0) + n);
    }
  }

  // 3. Saturday review and holidays.
  for (const date of days) {
    const holiday = HOLIDAYS[date.slice(5)];
    if (holiday) add(date, { title: `${holiday} — rest`, category: 'rest' });
    else if (parse(date).getUTCDay() === 6 && !profileDays.includes(date)) {
      add(date, { title: 'Weekly review: log replies, assessments and earnings; follow up where due', category: 'review', link: '/ai/applications' });
    }
  }

  // Goals per week, from what the plan actually schedules.
  const goals: WeekGoal[] = [];
  const goal = (week: string, text: string) => goals.push({ id: uid(), week, text, done: false });
  for (const week of [...new Set(days.map(weekOf))]) {
    if (profileDays.some((d) => weekOf(d) === week)) goal(week, `Every Nigerian platform profile updated (${ng.length} platforms)`);
    const n = perWeek.get(week);
    if (n) goal(week, `${n} applications sent and logged`);
  }

  return { tasks, goals, createdAt: new Date().toISOString(), version: PLAN_VERSION };
}

/** Rebuild an older AI plan from today onwards, keeping everything dated before today. */
export function upgradeAiPlan(old: Planner, sites: Site[], from = lagosToday()): Planner {
  const fresh = buildAiPlan(sites, from);
  const thisWeek = weekOf(from);
  return {
    tasks: [...old.tasks.filter((t) => t.date < from), ...fresh.tasks],
    goals: [...old.goals.filter((g) => g.week < thisWeek), ...fresh.goals],
    createdAt: old.createdAt || fresh.createdAt,
    version: PLAN_VERSION,
  };
}

export const emptyPlanner = (): Planner => ({ tasks: [], goals: [], createdAt: '' });

export function starterPlan(track: Track, sites: Site[]): Planner {
  return track === 'ai' ? buildAiPlan(sites) : { ...emptyPlanner(), createdAt: new Date().toISOString() };
}
