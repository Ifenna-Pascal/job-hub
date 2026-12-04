import { db, save } from './db.js';
import type { Tweet } from './types.js';

const CACHE_MS = 30 * 60 * 1000;
const API = 'https://api.x.com/2';

export const cleanHandle = (h: string) => h.trim().replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '').replace(/^@/, '').split(/[/?#]/)[0];

async function xGet(path: string) {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${db.x.bearerToken}` }, signal: AbortSignal.timeout(15000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.detail || body?.title || body?.errors?.[0]?.message || `HTTP ${res.status}`;
    throw new Error(res.status === 401 ? 'X rejected the bearer token' : res.status === 429 ? 'X rate limit reached — try again later' : res.status === 402 || res.status === 403 ? `X API plan does not allow reading posts (${msg})` : msg);
  }
  return body;
}

/** Latest original posts from a handle, cached for 30 minutes to save API credits. */
export async function latestTweets(handle: string, force = false): Promise<{ tweets: Tweet[]; at: string; error?: string; needsToken?: boolean }> {
  const h = cleanHandle(handle);
  if (!db.x.bearerToken) return { tweets: [], at: new Date().toISOString(), needsToken: true };
  const key = h.toLowerCase();
  const cached = db.tweetCache[key];
  if (cached && !force && Date.now() - new Date(cached.at).getTime() < CACHE_MS) return cached;
  try {
    const user = await xGet(`/users/by/username/${encodeURIComponent(h)}`);
    if (!user?.data?.id) throw new Error(`@${h} was not found on X`);
    const tl = await xGet(`/users/${user.data.id}/tweets?max_results=10&exclude=replies&tweet.fields=created_at,public_metrics`);
    const tweets: Tweet[] = (tl.data ?? []).map((t: any) => ({
      id: t.id,
      text: t.text,
      createdAt: t.created_at,
      url: `https://x.com/${h}/status/${t.id}`,
      likes: t.public_metrics?.like_count,
      reposts: t.public_metrics?.retweet_count,
    }));
    db.tweetCache[key] = { at: new Date().toISOString(), tweets };
    save();
    return db.tweetCache[key];
  } catch (e) {
    return { tweets: cached?.tweets ?? [], at: cached?.at ?? new Date().toISOString(), error: (e as Error).message };
  }
}
