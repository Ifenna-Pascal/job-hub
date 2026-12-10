import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { db } from './db.js';

/** Client passwords are kept encrypted (AES-256-GCM) so the owner and the client's staff can look them up. */
const key = () => createHash('sha256').update(process.env.CLIENT_PASSWORD_KEY || db.vaultKey || '').digest();

export function seal(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

export function unseal(sealed: string | undefined): string | null {
  if (!sealed) return null;
  try {
    const [iv, tag, data] = sealed.split('.').map((x) => Buffer.from(x, 'base64url'));
    const d = createDecipheriv('aes-256-gcm', key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch { return null; }
}

/** Short invite codes without look-alike characters (no 0/o, 1/l/i). */
export function shortCode(n = 8) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return [...randomBytes(n)].map((b) => abc[b % abc.length]).join('');
}
