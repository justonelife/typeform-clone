/** helpers.js — tien ich chung cho test: DB in-memory + server HTTP tren cong ngau nhien. */

import { openDatabase } from '../server/db.js';
import { createApp } from '../server/index.js';

export const OWNER = 'test-owner-key-0001';
export const OTHER_OWNER = 'other-owner-key-9999';

export function freshDb() {
  return openDatabase(':memory:');
}

/** Mo server tren cong 0 (OS tu chon) -> khong bao gio dam cong voi test khac. */
export async function startServer(db = freshDb()) {
  const app = createApp({ db });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const api = async (method, pathname, { body, owner } = {}) => {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (owner) headers['x-owner-key'] = owner;
    const res = await fetch(base + pathname, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    return { status: res.status, body: json };
  };

  return {
    db,
    base,
    api,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export const SAMPLE_FORM = {
  title: 'Khảo sát cà phê',
  description: 'Vài câu ngắn thôi',
  questions: [
    {
      type: 'choice',
      title: 'Bạn uống cà phê mấy lần mỗi ngày?',
      options: [{ label: '1 lần' }, { label: '2 lần' }, { label: 'Hơn 3 lần' }],
    },
    {
      type: 'checkbox',
      title: 'Bạn thích loại nào?',
      options: [{ label: 'Đen đá' }, { label: 'Sữa đá' }, { label: 'Latte' }],
    },
    { type: 'short_text', title: 'Quán quen của bạn?' },
    { type: 'long_text', title: 'Kể một kỷ niệm với cà phê' },
    { type: 'rating', title: 'Chấm điểm cà phê văn phòng' },
  ],
};

/** Tao form + xuat ban, tra ve form day du (co id cua tung cau/dap an). */
export async function publishSampleForm(api, owner = OWNER) {
  const created = await api('POST', '/api/forms', { body: SAMPLE_FORM, owner });
  const id = created.body.form.id;
  const published = await api('POST', `/api/forms/${id}/publish`, { owner });
  return published.body.form;
}

/** Dung form da xuat ban de sinh payload tra loi hop le. */
export function answersFor(form, picks) {
  return form.questions.map((q) => {
    const pick = picks[q.type];
    if (q.type === 'choice') return { questionId: q.id, optionIds: [q.options[pick].id] };
    if (q.type === 'checkbox')
      return { questionId: q.id, optionIds: pick.map((i) => q.options[i].id) };
    if (q.type === 'rating') return { questionId: q.id, rating: pick };
    return { questionId: q.id, text: pick };
  });
}
