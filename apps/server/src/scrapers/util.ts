import { createHash } from 'node:crypto';

export const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export async function fetchText(url: string, timeoutMs = 15000): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.text();
}

export const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);

/** Parse "$30–60/hr", "$240 - $280/hour", "$100/hr" → hourly min/max. */
export function parsePay(pay: string): { payMin: number | null; payMax: number | null } {
  const m = pay.match(/\$\s?(\d+(?:\.\d+)?)\s*(?:[-–—to]+\s*\$?\s?(\d+(?:\.\d+)?))?\s*\/\s*(?:hr|hour|h)\b/i);
  if (!m) return { payMin: null, payMax: null };
  const min = Number(m[1]);
  return { payMin: min, payMax: m[2] ? Number(m[2]) : min };
}

export const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Next.js App Router pages stream their data as self.__next_f.push([1,"..."]) chunks ("flight"). */
export function decodeFlight(html: string): string {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)];
  return chunks.map((m) => JSON.parse(m[1]) as string).join('');
}

/** Resolve a flight text reference like "$17" → the body of the `17:T<hexLen>,` row. */
export function flightText(flight: string, ref: string): string | null {
  const m = new RegExp(`(?:^|\\n)${ref}:T([0-9a-f]+),`).exec(flight);
  if (!m) return null;
  return Buffer.from(flight.slice(m.index + m[0].length)).subarray(0, parseInt(m[1], 16)).toString();
}
