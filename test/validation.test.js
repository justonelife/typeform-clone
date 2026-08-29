/** validation.test.js — moi cau deu bat buoc + chan du lieu rac tu client. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, publishSampleForm, answersFor, OWNER, SAMPLE_FORM } from './helpers.js';

const OK_PICKS = {
  choice: 0,
  checkbox: [0],
  short_text: 'Quán quen',
  long_text: 'Kỷ niệm dài',
  rating: 5,
};

/** Nop bai thieu dung 1 cau -> phai bi tu choi vi cau nao cung required. */
async function submitMissing(srv, form, type) {
  const target = form.questions.find((q) => q.type === type);
  const answers = answersFor(form, OK_PICKS).filter((a) => a.questionId !== target.id);
  const res = await srv.api('POST', `/api/forms/${form.id}/responses`, { body: { answers } });
  return { res, target };
}

for (const type of ['choice', 'checkbox', 'short_text', 'long_text', 'rating']) {
  test(`bo trong cau loai "${type}" -> 400 kem ly do required`, async (t) => {
    const srv = await startServer();
    t.after(() => srv.close());

    const form = await publishSampleForm(srv.api);
    const { res, target } = await submitMissing(srv, form, type);

    assert.equal(res.status, 400);
    assert.match(res.body.error, /Chưa trả lời/);
    assert.equal(res.body.details.questionId, target.id);
    assert.equal(res.body.details.reason, 'required');
    assert.equal(
      (await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`)).body.responseCount,
      0,
      'bai loi khong duoc ghi mot phan xuong DB'
    );
  });
}

test('chuoi rong / toan khoang trang khong tinh la da tra loi', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  const shortQ = form.questions.find((q) => q.type === 'short_text');
  const answers = answersFor(form, OK_PICKS).map((a) =>
    a.questionId === shortQ.id ? { questionId: shortQ.id, text: '   ' } : a
  );

  const res = await srv.api('POST', `/api/forms/${form.id}/responses`, { body: { answers } });
  assert.equal(res.status, 400);
  assert.equal(res.body.details.reason, 'required');
});

test('rating ngoai khoang 1-5 bi tu choi', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  const ratingQ = form.questions.find((q) => q.type === 'rating');

  for (const bad of [0, 6, -1, 99]) {
    const answers = answersFor(form, OK_PICKS).map((a) =>
      a.questionId === ratingQ.id ? { questionId: ratingQ.id, rating: bad } : a
    );
    const res = await srv.api('POST', `/api/forms/${form.id}/responses`, { body: { answers } });
    assert.equal(res.status, 400, `rating=${bad} phai bi chan`);
    assert.equal(res.body.details.reason, 'out_of_range');
  }
});

test('cau 1 dap an: gui 2 lua chon -> 400', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  const choiceQ = form.questions.find((q) => q.type === 'choice');
  const answers = answersFor(form, OK_PICKS).map((a) =>
    a.questionId === choiceQ.id
      ? { questionId: choiceQ.id, optionIds: [choiceQ.options[0].id, choiceQ.options[1].id] }
      : a
  );

  const res = await srv.api('POST', `/api/forms/${form.id}/responses`, { body: { answers } });
  assert.equal(res.status, 400);
  assert.equal(res.body.details.reason, 'too_many');
});

test('optionId khong thuoc cau hoi -> 400', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  const choiceQ = form.questions.find((q) => q.type === 'choice');
  const foreignOption = form.questions.find((q) => q.type === 'checkbox').options[0].id;
  const answers = answersFor(form, OK_PICKS).map((a) =>
    a.questionId === choiceQ.id ? { questionId: choiceQ.id, optionIds: [foreignOption] } : a
  );

  const res = await srv.api('POST', `/api/forms/${form.id}/responses`, { body: { answers } });
  assert.equal(res.status, 400);
  assert.equal(res.body.details.reason, 'unknown_option');
});

test('questionId la cua form khac -> 400', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const formA = await publishSampleForm(srv.api);
  const formB = await publishSampleForm(srv.api);
  const answers = [...answersFor(formA, OK_PICKS), { questionId: formB.questions[0].id, text: 'x' }];

  const res = await srv.api('POST', `/api/forms/${formA.id}/responses`, { body: { answers } });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /không thuộc form này/);
});

test('text vuot gioi han do dai -> 400', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const form = await publishSampleForm(srv.api);
  const shortQ = form.questions.find((q) => q.type === 'short_text');
  const answers = answersFor(form, OK_PICKS).map((a) =>
    a.questionId === shortQ.id ? { questionId: shortQ.id, text: 'x'.repeat(501) } : a
  );

  const res = await srv.api('POST', `/api/forms/${form.id}/responses`, { body: { answers } });
  assert.equal(res.status, 400);
  assert.equal(res.body.details.reason, 'too_long');
});

test('"answers" khong phai mang -> 400', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const form = await publishSampleForm(srv.api);
  const res = await srv.api('POST', `/api/forms/${form.id}/responses`, {
    body: { answers: 'khong phai mang' },
  });
  assert.equal(res.status, 400);
});

test('tao form: tieu de rong, loai la, choice thieu dap an deu bi chan', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const cases = [
    [{ title: '   ', questions: [] }, /Tiêu đề form không được để trống/],
    [
      { title: 'T', questions: [{ type: 'dropdown', title: 'X' }] },
      /không được hỗ trợ/,
    ],
    [
      { title: 'T', questions: [{ type: 'choice', title: 'X', options: [{ label: 'chỉ 1' }] }] },
      /ít nhất 2 đáp án/,
    ],
    [
      { title: 'T', questions: [{ type: 'choice', title: 'X', options: [{ label: 'A' }, { label: '  ' }] }] },
      /đáp án #2 không được để trống/,
    ],
    [{ title: 'T', questions: [{ type: 'rating', title: '' }] }, /tiêu đề không được để trống/],
  ];

  for (const [body, pattern] of cases) {
    const res = await srv.api('POST', '/api/forms', { body, owner: OWNER });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match(res.body.error, pattern);
  }
});

test('owner key sai dinh dang -> 401', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  for (const key of ['short', 'has space here', 'x'.repeat(65)]) {
    const res = await srv.api('POST', '/api/forms', { body: SAMPLE_FORM, owner: key });
    assert.equal(res.status, 401, `key="${key}"`);
  }
});
