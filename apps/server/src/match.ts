import type { FilterSettings, Job } from './types.js';

export interface Match { score: number; matched: string[]; blocked: string[] }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const re = (term: string) => new RegExp(`(^|[^a-z])${escape(term.toLowerCase())}`, 'i');

/**
 * Roles that need a language other than English / Igbo / Nigerian Pidgin. Matched in the
 * title only (e.g. "AI Trainers Network - Vietnamese", "Telugu Language AI Specialist").
 */
const OTHER_LANGUAGES = [
  'arabic', 'bengali', 'bulgarian', 'cantonese', 'catalan', 'chinese', 'croatian', 'czech', 'danish', 'dutch', 'estonian',
  'farsi', 'filipino', 'finnish', 'french', 'georgian', 'german', 'greek', 'gujarati', 'hausa', 'hebrew', 'hindi', 'hungarian',
  'icelandic', 'indonesian', 'italian', 'japanese', 'kannada', 'kazakh', 'khmer', 'korean', 'kyrgyz', 'lao', 'latvian',
  'lithuanian', 'malay', 'malayalam', 'mandarin', 'maori', 'marathi', 'mongolian', 'nepali', 'norwegian', 'oromo', 'pashto',
  'persian', 'polish', 'portuguese', 'punjabi', 'romanian', 'russian', 'serbian', 'slovak', 'slovenian', 'somali', 'spanish',
  'swahili', 'swedish', 'tagalog', 'tamil', 'telugu', 'thai', 'turkish', 'twi', 'ukrainian', 'urdu', 'uzbek', 'vietnamese',
  'welsh', 'xhosa', 'yoruba', 'zulu', 'linguist', 'translator', 'interpreter', 'voice actor',
];
const LANG_RE = new RegExp(`\\b(${OTHER_LANGUAGES.join('|')})\\b`, 'i');

/**
 * CV-based relevance score. Title hits count double so that, e.g., a marketing
 * "evaluation" role doesn't outrank an actual "AI Trainer" role.
 */
export function scoreJob(job: Job, f: FilterSettings): Match {
  const title = job.title.toLowerCase();
  const body = [job.company, job.category, job.location, job.overview, ...job.tags].join(' ').toLowerCase();
  let score = 0;
  const matched: string[] = [];
  const blocked: string[] = [];

  for (const k of f.include) {
    const r = re(k.term);
    if (r.test(title)) { score += k.weight * 2; matched.push(k.term); }
    // Body hits: strong stack terms (weight ≥ 4) count fully, generic words count half,
    // since many listings repeat boilerplate like "AI training" for every profession.
    else if (r.test(body)) { score += k.weight >= 4 ? k.weight : k.weight / 2; matched.push(k.term); }
  }
  for (const k of f.exclude) {
    const r = re(k.term);
    if (r.test(title) || r.test(body)) { score -= k.weight; blocked.push(k.term); }
  }
  const lang = LANG_RE.exec(job.title)?.[1]?.toLowerCase();
  if (lang) blocked.push(lang);
  // Strong exclusions (weight ≥ 5: other languages, medical, legal…) are hard blocks.
  if (lang || f.exclude.some((k) => k.weight >= 5 && blocked.includes(k.term))) score = Math.min(score, -1);
  return { score, matched, blocked };
}
