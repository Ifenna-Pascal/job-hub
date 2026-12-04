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

type Seed = { title: string; notes?: string; category: TaskCategory; site?: string; link?: string };

/**
 * A starter plan for the AI track: daily scouting and applying, plus one or two focused
 * tasks a day that get every Nigerian AI platform from "not started" to "active".
 */
export function buildAiPlan(sites: Site[], from = lagosToday()): Planner {
  const ng = sites.filter((s) => s.track === 'ai' && s.region === 'nigerian');
  const byName = (n: string) => ng.find((s) => s.name.toLowerCase().replace(/[^a-z0-9]/g, '') === n.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const has = (n: string) => !!byName(n);
  const noLink = ng.filter((s) => !s.url).map((s) => s.name);
  const siteLink = (n: string) => (byName(n) ? `/ai/sites/${byName(n)!.id}` : '/ai/sites');

  const list: Seed[] = [
    ...(noLink.length ? [{ title: `Find and save the official links for ${noLink.join(', ')}`, notes: 'Search each name plus "AI training" or "careers"; paste the link into the site page in Job Sites.', category: 'admin' as const, link: '/ai/sites' }] : []),
    { title: 'Fill in "Account email used" and the status on every Nigerian site', category: 'admin', link: '/ai/sites' },
    { title: 'Mercor: finish your profile, upload the AI Training CV and complete the AI interview', category: 'profile', site: 'Mercor' },
    { title: 'Micro-1: complete your profile and the AI screening interview', notes: 'Keep answers concrete — name projects, languages and numbers.', category: 'profile', site: 'Micro-1' },
    { title: 'Begun (formerly Ethos): sign up and finish onboarding', category: 'profile', site: 'Begun' },
    { title: 'Turing: create your developer profile and take the vetting / coding test (TypeScript, Go)', category: 'assessment', site: 'Turing' },
    { title: 'After Query: apply to open coding-expert roles (filter Job Scout by AfterQuery)', category: 'apply', site: 'After Query', link: '/ai/scout' },
    { title: 'Testlo: sign up and complete onboarding', category: 'profile', site: 'Testlo' },
    { title: 'Curatrain: sign up and complete onboarding', category: 'profile', site: 'Curatrain' },
    { title: 'SME-Careers: register as a software-engineering subject-matter expert and upload your CV', category: 'profile', site: 'SME-Careers' },
    { title: 'SME Careers: register as a software-engineering subject-matter expert and upload your CV', category: 'profile', site: 'SME Careers' },
    { title: 'Mevidial: sign up and complete your profile', category: 'profile', site: 'Mevidial' },
    { title: 'Vetto Platform: sign up and complete your profile', category: 'profile', site: 'Vetto Platform' },
    { title: 'Write 3 reusable answers in the Info Bank (why AI training, how you review code, availability)', category: 'profile', link: '/ai/bank' },
    { title: "Add each Nigerian platform's X handle and pin any new project announcements", category: 'scout', link: '/ai/sites' },
    { title: 'Prepare for assessments: practise grading model-written code against a rubric for 45 minutes', category: 'learn' },
    { title: "Check every Nigerian site's Assessments tab; finish or book anything pending", category: 'assessment', link: '/ai/sites' },
    { title: 'Mercor: apply to every new Mercor match in Job Scout', category: 'apply', site: 'Mercor', link: '/ai/scout' },
    { title: 'Micro-1: apply to every new micro1 match in Job Scout', category: 'apply', site: 'Micro-1', link: '/ai/scout' },
    { title: 'Turing: follow up on vetting results; finish or retake pending tests', category: 'followup', site: 'Turing' },
    { title: 'After Query & Begun: check application status and follow up', category: 'followup', link: '/ai/applications' },
    { title: 'Draft tailored cover letters for your top 5 roles with the Writing assistant', category: 'apply', link: '/ai/applications' },
    { title: 'Log the outcome of every assessment so far and note what each platform tested', category: 'assessment', link: '/ai/sites' },
    { title: 'Review the Applications board: which platforms replied? Double down on the top 2', category: 'review', link: '/ai/applications' },
    { title: 'Update your CV with new AI-training work and upload it as a new CV version', category: 'profile', link: '/ai/bank' },
  ];
  const focus = list.filter((t) => !t.site || has(t.site));

  const days = planDays(from);
  const work = days.filter((d) => !HOLIDAYS[d.slice(5)]);
  const tasks: PlannerTask[] = [];
  const add = (date: string, s: Seed) => {
    const site = s.site ? byName(s.site) : undefined;
    tasks.push({
      id: uid(), date, title: s.title, notes: s.notes ?? '', category: s.category,
      siteId: site?.id ?? null, link: s.link ?? (site ? siteLink(site.name) : ''), done: false,
      order: tasks.filter((t) => t.date === date).length,
    });
  };

  // Spread the focused tasks evenly over the working days (last day is kept for the month review).
  const slots = work.slice(0, -1);
  const focusByDay = new Map<string, Seed[]>();
  focus.forEach((f, i) => {
    const day = slots[Math.min(slots.length - 1, Math.floor((i * slots.length) / focus.length))];
    focusByDay.set(day, [...(focusByDay.get(day) ?? []), f]);
  });

  for (const date of days) {
    const holiday = HOLIDAYS[date.slice(5)];
    if (holiday) { add(date, { title: `${holiday} — rest. Optional: a 10-minute look at new matches`, category: 'rest', link: '/ai/scout' }); continue; }
    const dow = parse(date).getUTCDay();
    add(date, { title: 'Scout: review new matches on Nigerian platforms', category: 'routine', link: '/ai/scout' });
    for (const f of focusByDay.get(date) ?? []) add(date, f);
    add(date, { title: 'Apply to the 3 best matches and log each one', category: 'routine', link: '/ai/applications' });
    if (dow === 3 || dow === 6) add(date, { title: 'Follow up on applications that are due', category: 'followup', link: '/ai/applications' });
    if (dow === 6) add(date, { title: "Weekly review: update site statuses, log assessments & earnings, set next week's goal", category: 'review', link: '/ai/sites' });
    if (date === work.at(-1)) add(date, { title: "Month review: earnings, wins, what to change — write January's goals", category: 'review', link: '/ai/earnings' });
  }

  const WEEK_GOALS = [
    ['Every Nigerian platform has a working link, an account and a started profile'],
    ['Profiles complete and vetting started on Mercor, Micro-1, Turing and After Query', '15+ applications logged'],
    ['Pass at least 2 assessments or interviews', '30+ applications logged in total'],
    ['Active on at least one platform with first earnings logged', 'Keep applying to 3 roles a day'],
    ['Review what converted, double down on the best platforms', "January's plan written"],
  ];
  const weeks = [...new Set(days.map(weekOf))];
  const goals: WeekGoal[] = weeks.flatMap((week, i) =>
    (WEEK_GOALS[Math.min(i, WEEK_GOALS.length - 1)]).map((text) => ({ id: uid(), week, text, done: false })),
  );

  return { tasks, goals, createdAt: new Date().toISOString() };
}

export const emptyPlanner = (): Planner => ({ tasks: [], goals: [], createdAt: '' });

export function starterPlan(track: Track, sites: Site[]): Planner {
  return track === 'ai' ? buildAiPlan(sites) : { ...emptyPlanner(), createdAt: new Date().toISOString() };
}
