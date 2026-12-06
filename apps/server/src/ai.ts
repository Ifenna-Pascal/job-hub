import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import { db, save, UPLOAD_DIR } from './db.js';
import { cvForJob } from './roles.js';
import type { CvFile, Job, JobDetails, Track } from './types.js';

export type DraftKind = 'cover_letter' | 'answer' | 'pitch';

/** Plain text of a PDF, Word (.docx) or text file; '' when it can't be read. */
export async function fileText(file: string): Promise<string> {
  if (!fs.existsSync(file)) return '';
  try {
    if (/\.pdf$/i.test(file)) {
      const { text } = await extractText(new Uint8Array(fs.readFileSync(file)), { mergePages: true as const });
      return tidy(String(text));
    }
    if (/\.docx$/i.test(file)) return tidy((await mammoth.extractRawText({ path: file })).value);
    if (/\.(txt|md)$/i.test(file)) return tidy(fs.readFileSync(file, 'utf8'));
  } catch { /* unreadable */ }
  return '';
}
const tidy = (t: string) => t.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export async function cvText(cv: CvFile | undefined): Promise<string> {
  if (!cv) return '';
  if (cv.text) return cv.text;
  const text = await fileText(path.join(UPLOAD_DIR, cv.storedName));
  if (text) { cv.text = text; save(); }
  return text;
}

function jobText(job: Job | undefined, details: JobDetails | undefined) {
  if (!job) return '';
  const desc = (details?.sections ?? [])
    .map((s) => [`## ${s.heading}`, ...s.paragraphs, ...s.bullets.map((b) => `- ${b}`)].join('\n'))
    .join('\n\n');
  return [`Title: ${job.title}`, `Company: ${job.company}`, job.pay && `Pay: ${job.pay}`, job.location && `Location: ${job.location}`, '', desc || job.overview]
    .filter((l): l is string => typeof l === 'string')
    .join('\n');
}

const TASK: Record<DraftKind, string> = {
  cover_letter:
    'Write a cover letter for this job. 180–260 words, plain text, no placeholders like [Company]. Open with the specific fit, back it with 2–3 concrete achievements from the CV that map to the job, close with availability. Confident, warm, no clichés.',
  answer:
    'Answer the application question below, in first person, as the candidate. Be specific and use real details from the CV. 80–180 words unless the question clearly needs less. Plain text.',
  pitch: 'Write a 2–3 sentence pitch the candidate can paste into a short "Why are you a good fit?" field. Plain text.',
};

/** Draft with Claude when credentials are available; otherwise a template from the info bank. */
export async function draft(opts: { track: Track; kind: DraftKind; job?: Job; question?: string; cvId?: string; letter?: string }) {
  const bank = db.banks[opts.track];
  const cv = db.cvs.find((c) => c.id === opts.cvId) ?? cvForJob(opts.track, opts.job);
  const details = opts.job ? db.jobDetails[opts.job.id] : undefined;
  const p = bank.profile;

  const context = [
    `<candidate>\nName: ${p.fullName}\nHeadline: ${p.headline}\nLocation: ${p.location}\nLinks: ${[p.linkedin, p.github, p.portfolio].filter(Boolean).join(', ')}\nAvailability: ${p.availability}\n${bank.customFields.map((f) => `${f.label}: ${f.value}`).join('\n')}\n</candidate>`,
    `<cv>\n${await cvText(cv)}\n</cv>`,
    bank.answers.length ? `<approved_answers>\n${bank.answers.map((a) => `Q: ${a.question}\nA: ${a.answer}`).join('\n\n')}\n</approved_answers>` : '',
    opts.job ? `<job>\n${jobText(opts.job, details)}\n</job>` : '',
    opts.letter ? `<my_cover_letter>\n${opts.letter}\n</my_cover_letter>` : '',
  ].filter(Boolean).join('\n\n');

  const task = opts.letter
    ? 'Adapt the candidate\'s own cover letter above to this job. Keep their voice, structure and length; keep every fact as written; change only what makes it fit this company and role (names, the opening, which achievements lead). No placeholders.'
    : TASK[opts.kind];
  const prompt = `${context}\n\n${task}${opts.question ? `\n\nQuestion: ${opts.question}` : ''}\n\nReturn only the text to paste — no preamble.`;

  try {
    const client = new Anthropic(db.ai.apiKey ? { apiKey: db.ai.apiKey } : {});
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system:
        'You write job-application text for the candidate described. Only use facts present in the candidate profile, CV and approved answers — never invent employers, numbers or skills.',
      messages: [{ role: 'user', content: prompt }],
    });
    if (response.stop_reason === 'refusal') throw new Error('The model declined this request');
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim();
    if (!text) throw new Error('Empty response');
    return { text, ai: true as const };
  } catch (e) {
    return { text: opts.letter ?? template(opts.kind, opts.track, opts.job, opts.question), ai: false as const, error: aiError(e) };
  }
}

function aiError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Your Anthropic API key was rejected — check it in Settings.';
  if (e instanceof Anthropic.RateLimitError) return 'Rate limited by the Claude API — try again in a minute.';
  if (e instanceof Anthropic.APIError) return `Claude API error ${e.status ?? ''}: ${e.message}`;
  const msg = (e as Error)?.message ?? String(e);
  if (/api ?key|auth|credential/i.test(msg)) return 'No Anthropic API key set — add one in Settings to get AI drafts. Showing a template instead.';
  return msg;
}

function template(kind: DraftKind, track: Track, job?: Job, question?: string) {
  const p = db.banks[track].profile;
  const role = job ? `the ${job.title} role${job.company ? ` at ${job.company}` : ''}` : 'this role';
  const ai = track === 'ai';
  const fit = ai
    ? 'I currently review and grade model-generated code (TypeScript, JavaScript, Go) on Claude training projects, write coding prompts with reference solutions, and rank model responses with written rationales — on top of 5+ years shipping production payment and commerce systems.'
    : 'I have 5+ years shipping production software in TypeScript, React, Next.js, Node.js and Go, including a payment gateway that grew transaction volume 2.3× and offline-capable PWAs that grew mobile users 1.5×.';
  if (kind === 'pitch') return `${p.headline}. ${fit}`;
  if (kind === 'answer') {
    const saved = db.banks[track].answers.find((a) => question && a.question.toLowerCase().includes(question.toLowerCase().slice(0, 20)));
    return saved?.answer ?? `${fit}\n\n(Template answer — add an Anthropic API key in Settings for tailored drafts${question ? ` to "${question}"` : ''}.)`;
  }
  return `Hello${job?.company ? ` ${job.company} team` : ''},\n\nI'm applying for ${role}. ${fit}\n\nI'm a careful, clear written communicator who follows detailed guidelines and rubrics, and I'm comfortable working remotely and asynchronously.\n\n${p.availability}. You can see my work at ${p.github} and ${p.portfolio}.\n\nThank you for your time,\n${p.fullName}`;
}
