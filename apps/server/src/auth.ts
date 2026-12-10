import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, save } from './db.js';
import { uid } from './seed.js';
import type { Activity, Track, User } from './types.js';
import { seal } from './vault.js';

const COOKIE = 'jh_session';
const MAX_AGE_DAYS = 30;
const PROD = process.env.NODE_ENV === 'production';
/** In production, creating the first owner needs this code (set SETUP_CODE on the host) so strangers can't claim the site. */
const SETUP_CODE = process.env.SETUP_CODE ?? '';
const SECURE = PROD ? '; Secure' : '';

declare module 'express-serve-static-core' {
  interface Request { user?: User }
}

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function verify(user: User, password: string) {
  const { hash } = hashPassword(password, user.salt);
  return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'));
}

function readCookie(req: Request): string | null {
  const m = (req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

function startSession(res: Response, user: User) {
  const token = randomBytes(32).toString('hex');
  db.sessions[token] = { userId: user.id, createdAt: new Date().toISOString() };
  save();
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_DAYS * 86400}${SECURE}`);
}

export const publicUser = (u: User) => ({ id: u.id, name: u.name, username: u.username, role: u.role, createdAt: u.createdAt, ...(u.clientId ? { clientId: u.clientId } : {}) });

export function currentUser(req: Request): User | null {
  const token = readCookie(req);
  const session = token ? db.sessions[token] : null;
  if (!session) return null;
  if (Date.now() - new Date(session.createdAt).getTime() > MAX_AGE_DAYS * 864e5) {
    delete db.sessions[token!];
    return null;
  }
  return db.users.find((u) => u.id === session.userId) ?? null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  req.user = user;
  next();
}

export function requireOwner(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== 'owner') return res.status(403).json({ error: 'Only the owner can do that' });
  next();
}

export function log(req: Request, action: string, detail: string, track?: Track) {
  const entry: Activity = {
    id: uid(),
    at: new Date().toISOString(),
    userId: req.user?.id ?? '',
    userName: req.user?.name ?? 'System',
    action,
    detail,
    track,
  };
  db.activity.unshift(entry);
  db.activity.length = Math.min(db.activity.length, 2000);
  save();
}

export const validUsername = (s: unknown) => typeof s === 'string' && /^[a-z0-9_.-]{3,32}$/i.test(s);
export const validPassword = (s: unknown) => typeof s === 'string' && s.length >= 8;

export function createUser(name: string, username: string, password: string, role: User['role']): User {
  const user: User = { id: uid(), name: name.trim() || username, username: username.toLowerCase(), role, ...hashPassword(password), createdAt: new Date().toISOString() };
  db.users.push(user);
  save();
  return user;
}

export function authRoutes(app: import('express').Express) {
  app.get('/api/auth/status', (req, res) => {
    const user = currentUser(req);
    res.json({ needsSetup: db.users.length === 0, setupCode: db.users.length === 0 && (PROD || !!SETUP_CODE), user: user ? publicUser(user) : null });
  });

  app.post('/api/auth/setup', (req, res) => {
    if (db.users.length) return res.status(400).json({ error: 'Already set up' });
    const { name, username, password, setupCode } = req.body ?? {};
    if (PROD && !SETUP_CODE) return res.status(403).json({ error: 'Set the SETUP_CODE environment variable on the server first.' });
    if (SETUP_CODE && !safeEqual(String(setupCode ?? ''), SETUP_CODE)) return res.status(403).json({ error: 'Wrong setup code' });
    if (!validUsername(username)) return res.status(400).json({ error: 'Username: 3–32 letters, numbers, . _ -' });
    if (!validPassword(password)) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    const user = createUser(name ?? '', username, password, 'owner');
    startSession(res, user);
    req.user = user;
    log(req, 'Created owner account', user.name);
    res.json({ user: publicUser(user) });
  });

  /* Client invites: the link the owner shares (/join/<code>) lets a client create their own sign-in. */
  const inviteFor = (code: unknown) => (typeof code === 'string' && code.length >= 8 ? db.clients.find((c) => c.inviteCode && safeEqual(c.inviteCode, code)) : undefined);

  app.get('/api/auth/invite/:code', (req, res) => {
    const client = inviteFor(req.params.code);
    if (!client) return res.status(404).json({ error: 'This invite link is not valid any more. Ask for a new one.' });
    res.json({ clientName: client.name, fullName: client.profile.fullName || client.name });
  });

  app.post('/api/auth/join', (req, res) => {
    const { code, name, username, password } = req.body ?? {};
    const client = inviteFor(code);
    if (!client) return res.status(404).json({ error: 'This invite link is not valid any more. Ask for a new one.' });
    if (!validUsername(username)) return res.status(400).json({ error: 'Username: 3–32 letters, numbers, . _ -' });
    if (db.users.some((u) => u.username === String(username).toLowerCase())) return res.status(400).json({ error: 'Username taken' });
    if (!validPassword(password)) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    const user = createUser(String(name || client.profile.fullName || client.name), username, password, 'client');
    user.clientId = client.id;
    user.shownPassword = seal(password);
    client.inviteCode = null;
    save();
    startSession(res, user);
    req.user = user;
    log(req, 'Client joined', client.name);
    res.json({ user: publicUser(user) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body ?? {};
    const user = db.users.find((u) => u.username === String(username ?? '').toLowerCase());
    if (!user || !verify(user, String(password ?? ''))) return res.status(401).json({ error: 'Wrong username or password' });
    startSession(res, user);
    req.user = user;
    log(req, 'Signed in', '');
    res.json({ user: publicUser(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = readCookie(req);
    if (token) delete db.sessions[token];
    save();
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${SECURE}`);
    res.json({ ok: true });
  });

  app.post('/api/auth/password', requireAuth, (req, res) => {
    const { current, next } = req.body ?? {};
    if (!verify(req.user!, String(current ?? ''))) return res.status(400).json({ error: 'Current password is wrong' });
    if (!validPassword(next)) return res.status(400).json({ error: 'New password must be at least 8 characters' });
    Object.assign(req.user!, hashPassword(next));
    if (req.user!.role === 'client') req.user!.shownPassword = seal(next);
    save();
    res.json({ ok: true });
  });

  app.put('/api/auth/me', requireAuth, (req, res) => {
    const { name, username } = req.body ?? {};
    const u = req.user!;
    if (username !== undefined) {
      const lower = String(username).trim().toLowerCase();
      if (!validUsername(lower)) return res.status(400).json({ error: 'Username: 3–32 letters, numbers, . _ -' });
      if (db.users.some((x) => x.id !== u.id && x.username === lower)) return res.status(400).json({ error: 'Username taken' });
      u.username = lower;
    }
    if (typeof name === 'string' && name.trim()) u.name = name.trim();
    save();
    res.json({ user: publicUser(u) });
  });

  /* Team management (owner only) */
  app.get('/api/users', requireAuth, requireOwner, (_req, res) => res.json(db.users.map(publicUser)));

  app.post('/api/users', requireAuth, requireOwner, (req, res) => {
    const { name, username, password } = req.body ?? {};
    if (!validUsername(username)) return res.status(400).json({ error: 'Username: 3–32 letters, numbers, . _ -' });
    if (db.users.some((u) => u.username === String(username).toLowerCase())) return res.status(400).json({ error: 'Username taken' });
    if (!validPassword(password)) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    const user = createUser(name ?? '', username, password, 'assistant');
    log(req, 'Added assistant', user.name);
    res.json(publicUser(user));
  });

  app.delete('/api/users/:id', requireAuth, requireOwner, (req, res) => {
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user || user.role === 'owner') return res.status(400).json({ error: 'Cannot remove this user' });
    db.users = db.users.filter((u) => u.id !== user.id);
    for (const c of db.clients) c.staffIds = c.staffIds.filter((id) => id !== user.id);
    for (const [t, s] of Object.entries(db.sessions)) if (s.userId === user.id) delete db.sessions[t];
    log(req, user.role === 'client' ? 'Removed client sign-in' : 'Removed assistant', user.name);
    res.json({ ok: true });
  });
}
