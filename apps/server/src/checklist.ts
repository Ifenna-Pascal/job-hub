import { uid } from './seed.js';
import type { ChecklistItem, Planner, PlannerTask } from './types.js';

/**
 * Definitions of done: what has to be true before a task counts as finished.
 * Matched on the task title first (specific setup tasks), then on its category.
 */
const BY_TITLE: [RegExp, string[]][] = [
  [/upload your 3 cvs/i, ['Front-end CV uploaded', 'Back-end CV uploaded', 'Full-stack CV uploaded', 'Text read from each CV checked and fixed', 'Contact details and links are current in every CV']],
  [/cover letters?/i, ['Front-end cover letter added', 'Back-end cover letter added', 'Full-stack cover letter added', '{company} and {role} blanks put in each letter', 'Each letter proofread once']],
  [/refresh linkedin/i, ['Headline matches the Info Bank headline', 'About section rewritten for the roles you want', '"Open to work" on (recruiters only)', '2–3 shipped projects in Featured', 'Latest CV uploaded', 'Top 5 skills pinned']],
  [/polish github/i, ['Profile README written', '4–6 repos pinned', 'Each pinned repo has a README with screenshots', 'Live links added where there is a demo', 'Photo, bio and location set']],
  [/set up wellfound/i, ['Profile filled in (roles, stack, experience)', 'Salary and remote preferences set', 'Payments, e-commerce and web3 work mentioned', 'CV uploaded', 'Status updated in Job Sites']],
  [/reactiflux|gophers|join .*slack/i, ['Joined the community', 'Introduced yourself', 'Read the jobs channels', 'Replied to any post that fits']],
  [/^apply to (arc|turing|lemon|braintrust|toptal)/i, ['Profile filled in', 'CV uploaded', 'Rate and availability set', 'Application submitted', 'Test or interview booked (if offered)', 'Status updated in Job Sites']],
  [/weekly review/i, ['Replies, assessments and interviews logged', 'Stages updated in Applications', 'Earnings logged', 'Follow-ups sent where due', 'Next week’s goals checked']],
  [/follow up/i, ['Due follow-ups listed (Applications)', 'A short check-in sent to each', 'Next follow-up dates set', 'Stages updated for any replies']],
];

const applyCount = (title: string) => Number(/apply to (\d+)/i.exec(title)?.[1] ?? 0);

function itemsFor(t: Pick<PlannerTask, 'title' | 'category'>): string[] {
  for (const [re, items] of BY_TITLE) if (re.test(t.title)) return items;
  switch (t.category) {
    case 'profile':
      return ['Headline and summary match your Info Bank', 'Latest CV uploaded', 'Skills, languages and experience filled in', 'Availability and rate set', 'Payout details added (if it pays out)', 'Any screening or AI interview finished or booked', 'Status updated in Job Sites'];
    case 'apply': {
      const n = applyCount(t.title);
      return [
        n ? `${n} role${n === 1 ? '' : 's'} picked that fit` : 'Roles picked that fit',
        'The right CV used for each one',
        'Cover letter edited for each job (where asked)',
        'Screening questions answered',
        'Each one logged in Applications with a follow-up date',
      ];
    }
    case 'scout':
      return ['Targets found (as many as the task says)', 'A short, specific message sent to each', 'Each contact noted (Applications or site notes)', 'Follow-up date set'];
    case 'followup':
      return ['Due follow-ups listed', 'A short check-in sent to each', 'Next follow-up dates set'];
    case 'review':
      return ['Replies and results logged', 'Stages updated in Applications', 'Next week planned'];
    case 'assessment':
      return ['Assessment finished', 'Result noted in Job Sites', 'Next step booked'];
    case 'learn':
      return ['Material finished', 'Notes written', 'One thing put into practice'];
    case 'rest':
      return [];
    default:
      return ['Task finished as described', 'Anything left over noted'];
  }
}

export function defaultChecklist(t: Pick<PlannerTask, 'title' | 'category' | 'done'>): ChecklistItem[] {
  return itemsFor(t).map((text) => ({ id: uid(), text, done: !!t.done }));
}

/** Give every task its definition of done (tasks made before checklists existed). */
export function withChecklists(p: Planner): Planner {
  for (const t of p.tasks) if (!Array.isArray(t.checklist)) t.checklist = defaultChecklist(t);
  return p;
}

/** Next day the plan works on (Monday–Saturday), from a YYYY-MM-DD date. */
const workday = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * Unfinished tasks from earlier days move to today (Monday if today is Sunday), at the top of the day,
 * remembering the day they were first planned for. Rest days don't carry. Returns how many moved.
 */
export function carryOver(p: Planner, today: string): number {
  const target = workday(today);
  const late = p.tasks
    .filter((t) => !t.done && t.date < target && t.category !== 'rest')
    .sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
  if (!late.length) return 0;
  for (const t of p.tasks) if (t.date === target) t.order += late.length;
  late.forEach((t, i) => {
    t.carriedFrom ??= t.date;
    t.date = target;
    t.order = i;
  });
  return late.length;
}
