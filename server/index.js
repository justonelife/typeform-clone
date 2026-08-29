/**
 * index.js — Express: static client + REST API.
 *
 * createApp({ db }) tra ve app chua listen -> test dung truc tiep,
 * phan bootstrap o cuoi file chi chay khi file duoc goi nhu entrypoint.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

import { openDatabase, defaultDataDir } from './db.js';
import { normalizeFormInput, validateSubmission, ValidationError } from './validate.js';
import {
  createForm,
  getForm,
  listForms,
  updateForm,
  publishForm,
  deleteForm,
  insertResponse,
  getResults,
  publicForm,
} from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = path.join(__dirname, '..', 'client');

/** Owner key do client tu sinh va giu trong localStorage. Server chi kiem tra hinh thuc. */
function ownerKeyOf(req) {
  const raw = req.get('x-owner-key') || req.query.owner || '';
  const key = String(raw).trim();
  if (key.length < 8 || key.length > 64 || !/^[A-Za-z0-9_-]+$/.test(key)) return null;
  return key;
}

function requireOwnerKey(req, res) {
  const key = ownerKeyOf(req);
  if (!key) {
    res.status(401).json({ error: 'Thiếu hoặc sai owner key' });
    return null;
  }
  return key;
}

/** Lay form + chan neu khong phai chu. Tra ve null va da gui response khi that bai. */
function loadOwnedForm(db, req, res) {
  const key = requireOwnerKey(req, res);
  if (!key) return null;
  const form = getForm(db, req.params.id);
  if (!form) {
    res.status(404).json({ error: 'Không tìm thấy form' });
    return null;
  }
  if (form.ownerKey !== key) {
    // 404 thay vi 403: khong tiet lo form id nay co ton tai hay khong.
    res.status(404).json({ error: 'Không tìm thấy form' });
    return null;
  }
  return form;
}

export function createApp({ db }) {
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use(express.static(CLIENT_DIR, { extensions: ['html'] }));

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, uptime: process.uptime() });
  });

  // Danh sach form cua chinh minh
  app.get('/api/forms', (req, res) => {
    const key = requireOwnerKey(req, res);
    if (!key) return;
    res.json({ forms: listForms(db, key) });
  });

  app.post('/api/forms', (req, res, next) => {
    try {
      const key = requireOwnerKey(req, res);
      if (!key) return;
      const input = normalizeFormInput(req.body);
      const form = createForm(db, { ownerKey: key, ...input });
      res.status(201).json({ form: publicForm(form) });
    } catch (err) {
      next(err);
    }
  });

  // Doc form. Ban published ai cung xem duoc; ban draft chi chu form xem duoc.
  app.get('/api/forms/:id', (req, res) => {
    const form = getForm(db, req.params.id);
    if (!form) return res.status(404).json({ error: 'Không tìm thấy form' });
    if (form.status !== 'published' && form.ownerKey !== ownerKeyOf(req)) {
      return res.status(404).json({ error: 'Không tìm thấy form' });
    }
    res.json({ form: publicForm(form), isOwner: form.ownerKey === ownerKeyOf(req) });
  });

  app.put('/api/forms/:id', (req, res, next) => {
    try {
      if (!loadOwnedForm(db, req, res)) return;
      const input = normalizeFormInput(req.body);
      const form = updateForm(db, req.params.id, input);
      res.json({ form: publicForm(form) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/forms/:id/publish', (req, res, next) => {
    try {
      if (!loadOwnedForm(db, req, res)) return;
      const form = publishForm(db, req.params.id);
      res.json({ form: publicForm(form) });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/forms/:id', (req, res) => {
    if (!loadOwnedForm(db, req, res)) return;
    deleteForm(db, req.params.id);
    res.json({ ok: true });
  });

  // Nop bai — cong khai, khong can owner key.
  app.post('/api/forms/:id/responses', (req, res, next) => {
    try {
      const form = getForm(db, req.params.id);
      if (!form) return res.status(404).json({ error: 'Không tìm thấy form' });
      if (form.status !== 'published') {
        return res.status(403).json({ error: 'Form chưa được xuất bản' });
      }
      const answers = validateSubmission(form, req.body?.answers);
      const responseId = insertResponse(db, form.id, answers);
      res.status(201).json({ ok: true, responseId });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/forms/:id/results', (req, res) => {
    if (!loadOwnedForm(db, req, res)) return;
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    res.json(getResults(db, req.params.id, { limit, offset }));
  });

  // SPA fallback: trang quan ly dung index.html, trang dien form dung fill.html
  app.get(['/', '/form/:id/edit', '/form/:id/results'], (req, res) => {
    res.sendFile(path.join(CLIENT_DIR, 'index.html'));
  });
  app.get('/f/:id', (req, res) => {
    res.sendFile(path.join(CLIENT_DIR, 'fill.html'));
  });

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line no-unused-vars -- Express nhan dien error handler qua 4 tham so
  app.use((err, req, res, next) => {
    if (err instanceof ValidationError || err?.name === 'ValidationError') {
      return res.status(err.status || 400).json({ error: err.message, details: err.details });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'JSON không hợp lệ' });
    }
    console.error('[error]', err);
    res.status(500).json({ error: 'Lỗi máy chủ' });
  });

  return app;
}

const isEntrypoint = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isEntrypoint) {
  const PORT = Number(process.env.PORT || 3300);
  const HOST = process.env.HOST || '0.0.0.0';
  const db = openDatabase(path.join(defaultDataDir(), 'forms.db'));
  createApp({ db }).listen(PORT, HOST, () => {
    console.log(`[typeform-clone] http://localhost:${PORT}`);
  });
}
