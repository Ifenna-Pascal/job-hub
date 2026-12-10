import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import multer from 'multer';
import { log } from './auth.js';
import { db, save, storeFile, UPLOAD_DIR } from './db.js';
import type { TaskImage, User } from './types.js';

const IMAGE = /\.(png|jpe?g|webp|gif)$/i;
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, `img-${Date.now()}-${randomBytes(4).toString('hex')}${path.extname(file.originalname).toLowerCase() || '.png'}`),
  }),
  fileFilter: (_req, file, cb) => cb(null, IMAGE.test(file.originalname) || /^image\/(png|jpeg|webp|gif)$/.test(file.mimetype)),
  limits: { fileSize: 10 * 1024 * 1024 },
});

/** Keep only pictures that were really uploaded (at most 12 per task). */
export function cleanImages(v: unknown): TaskImage[] {
  return (Array.isArray(v) ? v : []).filter((x) => x && typeof x.id === 'string' && db.images[x.id]).slice(0, 12)
    .map((x) => ({ id: x.id as string, name: String(x.name || db.images[x.id].name).slice(0, 120) }));
}

/** May this user see this picture? Clients only see pictures on their own tasks; staff only those of clients they work on. */
function maySee(u: User, id: string) {
  const onClientTask = db.clientTasks.filter((t) => t.images?.some((i) => i.id === id));
  if (u.role === 'client') return onClientTask.some((t) => t.clientId === u.clientId);
  if (u.role === 'owner' || !onClientTask.length) return true;
  return onClientTask.some((t) => db.clients.find((c) => c.id === t.clientId)?.staffIds.includes(u.id));
}

export function imageRoutes(app: Express) {
  app.post('/api/images', upload.single('file'), async (req, res) => {
    if (req.user!.role === 'client') return res.status(403).json({ error: 'Only your team can add pictures' });
    if (!req.file) return res.status(400).json({ error: 'Choose a PNG, JPG, WebP or GIF image (up to 10 MB)' });
    const id = randomBytes(12).toString('base64url');
    const name = (req.file.originalname || 'screenshot.png').slice(0, 120);
    db.images[id] = { storedName: req.file.filename, name, by: req.user!.name, at: new Date().toISOString() };
    await storeFile(req.file.filename);
    save();
    log(req, 'Added a picture', name);
    res.json({ id, name });
  });

  app.get('/api/images/:id', (req, res) => {
    const img = db.images[req.params.id];
    if (!img || !maySee(req.user!, req.params.id)) return res.status(404).end();
    const file = path.join(UPLOAD_DIR, img.storedName);
    if (!fs.existsSync(file)) return res.status(404).end();
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(file);
  });
}
