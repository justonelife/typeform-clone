/** stats.test.js — thong ke: dem phieu, phan tram, trung binh sao. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, publishSampleForm, answersFor, OWNER } from './helpers.js';

/** 4 luot nop voi lua chon co chu dich de con so kiem tra duoc bang tay. */
const SUBMISSIONS = [
  { choice: 0, checkbox: [0], short_text: 'A', long_text: 'aa', rating: 5 },
  { choice: 0, checkbox: [0, 1], short_text: 'B', long_text: 'bb', rating: 5 },
  { choice: 1, checkbox: [1, 2], short_text: 'C', long_text: 'cc', rating: 3 },
  { choice: 1, checkbox: [0], short_text: 'D', long_text: 'dd', rating: 1 },
];

async function seed(srv) {
  const form = await publishSampleForm(srv.api);
  for (const picks of SUBMISSIONS) {
    const res = await srv.api('POST', `/api/forms/${form.id}/responses`, {
      body: { answers: answersFor(form, picks) },
    });
    assert.equal(res.status, 201);
  }
  const results = await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`);
  return { form, results: results.body };
}

test('choice: dem dung so phieu va phan tram tren so nguoi da tra loi', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const { form, results } = await seed(srv);

  assert.equal(results.responseCount, 4);
  const q = form.questions.find((x) => x.type === 'choice');
  const stat = results.stats.find((s) => s.questionId === q.id);

  assert.equal(stat.answered, 4);
  assert.deepEqual(
    stat.options.map((o) => [o.label, o.count, o.percent]),
    [
      ['1 lần', 2, 50],
      ['2 lần', 2, 50],
      ['Hơn 3 lần', 0, 0],
    ]
  );
  // 1 nguoi = 1 phieu -> tong phieu bang tong luot tra loi
  assert.equal(
    stat.options.reduce((sum, o) => sum + o.count, 0),
    4
  );
});

test('checkbox: mot nguoi chon nhieu o -> tong phan tram co the vuot 100', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const { form, results } = await seed(srv);

  const q = form.questions.find((x) => x.type === 'checkbox');
  const stat = results.stats.find((s) => s.questionId === q.id);

  assert.equal(stat.answered, 4);
  // Den da: luot 1,2,4 -> 3/4 = 75% | Sua da: luot 2,3 -> 50% | Latte: luot 3 -> 25%
  assert.deepEqual(
    stat.options.map((o) => [o.label, o.count, o.percent]),
    [
      ['Đen đá', 3, 75],
      ['Sữa đá', 2, 50],
      ['Latte', 1, 25],
    ]
  );
  assert.equal(
    stat.options.reduce((sum, o) => sum + o.count, 0),
    6
  );
});

test('rating: phan bo 1-5 va diem trung binh', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const { form, results } = await seed(srv);

  const q = form.questions.find((x) => x.type === 'rating');
  const stat = results.stats.find((s) => s.questionId === q.id);

  assert.equal(stat.answered, 4);
  assert.deepEqual(
    stat.distribution.map((d) => [d.value, d.count]),
    [
      [1, 1],
      [2, 0],
      [3, 1],
      [4, 0],
      [5, 2],
    ]
  );
  assert.equal(stat.distribution.find((d) => d.value === 5).percent, 50);
  assert.equal(stat.average, 3.5, '(5+5+3+1)/4 = 3.5');
});

test('cau text: gom du cau tra loi, moi nhat truoc', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const { form, results } = await seed(srv);

  const q = form.questions.find((x) => x.type === 'short_text');
  const stat = results.stats.find((s) => s.questionId === q.id);
  assert.equal(stat.answered, 4);
  assert.deepEqual(
    stat.texts.map((x) => x.text),
    ['D', 'C', 'B', 'A']
  );
});

test('form chua co luot nop: moi con so ve 0, khong chia cho 0', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  const res = await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`);

  assert.equal(res.body.responseCount, 0);
  assert.equal(res.body.responses.length, 0);
  for (const stat of res.body.stats) {
    assert.equal(stat.answered, 0);
    if (stat.options) for (const o of stat.options) assert.deepEqual([o.count, o.percent], [0, 0]);
    if (stat.distribution) for (const d of stat.distribution) assert.equal(d.percent, 0);
    if (stat.type === 'rating') assert.equal(stat.average, 0);
  }
});

test('phan tram lam tron 1 chu so thap phan (3 nguoi chia deu)', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  for (const choice of [0, 1, 2]) {
    await srv.api('POST', `/api/forms/${form.id}/responses`, {
      body: {
        answers: answersFor(form, {
          choice,
          checkbox: [0],
          short_text: 'x',
          long_text: 'y',
          rating: 3,
        }),
      },
    });
  }

  const results = await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`);
  const q = form.questions.find((x) => x.type === 'choice');
  const stat = results.body.stats.find((s) => s.questionId === q.id);
  assert.deepEqual(
    stat.options.map((o) => o.percent),
    [33.3, 33.3, 33.3]
  );
});

test('doi loai cau hoi thi xoa cau tra loi cu de thong ke khong doc nham', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const { form } = await seed(srv);

  const ratingQ = form.questions.find((x) => x.type === 'rating');
  const rewritten = form.questions.map((q) =>
    q.id === ratingQ.id ? { ...q, type: 'short_text', options: [] } : q
  );
  await srv.api('PUT', `/api/forms/${form.id}`, {
    owner: OWNER,
    body: { title: form.title, description: form.description, questions: rewritten },
  });

  const results = await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`);
  const stat = results.body.stats.find((s) => s.questionId === ratingQ.id);
  assert.equal(stat.type, 'short_text');
  assert.equal(stat.answered, 0);
  assert.deepEqual(stat.texts, []);
  assert.equal(results.body.responseCount, 4, 'cac cau khac van giu nguyen luot nop');
});
