/** responses.test.js — nop bai va kiem tra du lieu luu xuong DB dung nhu gui len. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, publishSampleForm, answersFor, OWNER, SAMPLE_FORM } from './helpers.js';

const PICKS = {
  choice: 1, // "2 lần"
  checkbox: [0, 2], // "Đen đá" + "Latte"
  short_text: 'Quán góc phố',
  long_text: 'Lần đầu uống đen đá không đường, tỉnh tới 2h sáng.',
  rating: 4,
};

test('nop bai hop le -> 201 va luu dung tung loai cau tra loi', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  const res = await srv.api('POST', `/api/forms/${form.id}/responses`, {
    body: { answers: answersFor(form, PICKS) },
  });
  assert.equal(res.status, 201);
  assert.ok(Number.isInteger(res.body.responseId));

  const results = await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`);
  assert.equal(results.body.responseCount, 1);

  const saved = results.body.responses[0].answers;
  const [q1, q2, q3, q4, q5] = form.questions;
  assert.deepEqual(saved[q1.id].labels, ['2 lần']);
  assert.deepEqual(saved[q2.id].labels, ['Đen đá', 'Latte']);
  assert.equal(saved[q3.id].text, 'Quán góc phố');
  assert.equal(saved[q4.id].text, PICKS.long_text);
  assert.equal(saved[q5.id].number, 4);
  assert.ok(results.body.responses[0].submittedAt > 0);
});

test('nhieu luot nop deu duoc luu rieng, moi nhat len dau', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  for (const text of ['Quán A', 'Quán B', 'Quán C']) {
    const res = await srv.api('POST', `/api/forms/${form.id}/responses`, {
      body: { answers: answersFor(form, { ...PICKS, short_text: text }) },
    });
    assert.equal(res.status, 201);
  }

  const results = await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`);
  assert.equal(results.body.responseCount, 3);
  assert.equal(results.body.responses.length, 3);

  const shortTextQ = form.questions.find((q) => q.type === 'short_text');
  assert.deepEqual(
    results.body.responses.map((r) => r.answers[shortTextQ.id].text),
    ['Quán C', 'Quán B', 'Quán A']
  );
});

test('form chua xuat ban thi khong nhan bai nop', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const created = await srv.api('POST', '/api/forms', { body: SAMPLE_FORM, owner: OWNER });
  const draft = created.body.form;
  const res = await srv.api('POST', `/api/forms/${draft.id}/responses`, {
    body: { answers: answersFor(draft, PICKS) },
  });
  assert.equal(res.status, 403);
  assert.match(res.body.error, /chưa được xuất bản/);
});

test('form khong ton tai -> 404 khi nop', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const res = await srv.api('POST', '/api/forms/zzzzzz/responses', { body: { answers: [] } });
  assert.equal(res.status, 404);
});

test('chon trung 1 dap an checkbox khong tinh thanh 2 phieu', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  const checkboxQ = form.questions.find((q) => q.type === 'checkbox');
  const answers = answersFor(form, PICKS).map((a) =>
    a.questionId === checkboxQ.id
      ? { questionId: checkboxQ.id, optionIds: [checkboxQ.options[0].id, checkboxQ.options[0].id] }
      : a
  );

  assert.equal(
    (await srv.api('POST', `/api/forms/${form.id}/responses`, { body: { answers } })).status,
    201
  );

  const results = await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`);
  const stat = results.body.stats.find((s) => s.questionId === checkboxQ.id);
  assert.equal(stat.options[0].count, 1);
  assert.equal(stat.answered, 1);
});

test('xoa form thi xoa luon cau tra loi (cascade)', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  await srv.api('POST', `/api/forms/${form.id}/responses`, {
    body: { answers: answersFor(form, PICKS) },
  });
  await srv.api('DELETE', `/api/forms/${form.id}`, { owner: OWNER });

  const leftovers = srv.db.prepare('SELECT COUNT(*) AS n FROM answers').get().n;
  const responses = srv.db.prepare('SELECT COUNT(*) AS n FROM responses').get().n;
  assert.equal(leftovers, 0);
  assert.equal(responses, 0);
});

test('sua tieu de cau hoi khong lam mat cau tra loi da thu duoc', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  await srv.api('POST', `/api/forms/${form.id}/responses`, {
    body: { answers: answersFor(form, PICKS) },
  });

  const edited = form.questions.map((q) => ({ ...q, title: `${q.title} (sửa)` }));
  const res = await srv.api('PUT', `/api/forms/${form.id}`, {
    owner: OWNER,
    body: { title: form.title, description: form.description, questions: edited },
  });
  assert.equal(res.status, 200);

  const results = await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`);
  assert.equal(results.body.responseCount, 1);
  const ratingQ = form.questions.find((q) => q.type === 'rating');
  assert.equal(results.body.responses[0].answers[ratingQ.id].number, 4);
});
