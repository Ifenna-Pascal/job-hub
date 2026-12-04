import { db } from './db.js';
import type { Job, Track } from './types.js';

const TRACK_LABEL: Record<Track, string> = { ai: 'AI', frontend: 'Front-end' };
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export async function sendTelegram(text: string, botToken = db.notify.botToken, chatId = db.notify.chatId) {
  if (!botToken || !chatId) throw new Error('Bot token and chat ID are required');
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    signal: AbortSignal.timeout(15000),
  });
  const body = (await res.json()) as { ok: boolean; description?: string };
  if (!body.ok) throw new Error(body.description ?? `Telegram error ${res.status}`);
}

/** One message per scrape, listing up to 10 new matches per track. */
export async function notifyNewMatches(matches: { job: Job; track: Track }[]) {
  if (!db.notify.enabled || !matches.length) return;
  const lines: string[] = [`🔔 <b>${matches.length} new job match${matches.length > 1 ? 'es' : ''}</b>`];
  for (const track of db.notify.tracks) {
    const list = matches.filter((m) => m.track === track);
    if (!list.length) continue;
    lines.push('', `<b>${TRACK_LABEL[track]}</b>`);
    for (const { job } of list.slice(0, 10)) {
      lines.push(`• <a href="${esc(job.applyUrl)}">${esc(job.title)}</a>${job.company ? ` — ${esc(job.company)}` : ''}${job.pay ? ` · ${esc(job.pay)}` : ''}`);
    }
    if (list.length > 10) lines.push(`…and ${list.length - 10} more in Job Hub`);
  }
  await sendTelegram(lines.join('\n'));
}
