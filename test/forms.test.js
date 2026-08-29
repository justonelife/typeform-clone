/** forms.test.js — tao form, CRUD cau hoi, xuat ban, phan quyen chu form. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, OWNER, OTHER_OWNER, SAMPLE_FORM } from './helpers.js';

test('tao form: sinh id 6 ky tu, mac dinh draft, giu du 5 loai cau hoi', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const res = await srv.api('POST', '/api/forms', { body: SAMPLE_FORM, owner: OWNER });
  assert.equal(res.status, 201);

  const form = res.body.form;
  assert.match(form.id, /^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/);
  assert.equal(form.status, 'draft');
  assert.equal(form.title, 'Khảo sát cà phê');
  assert.equal(form.questions.length, 5);
  assert.deepEqual(
    form.questions.map((q) => q.type),
    ['choice', 'checkbox', 'short_text', 'long_text', 'rating']
  );
  assert.equal(form.questions[0].options.length, 3);
  assert.equal(form.questions[2].options.length, 0, 'cau text khong co dap an');
  assert.ok(!('ownerKey' in form), 'khong duoc lo owner key ra API');
});

test('tao form: thieu owner key -> 401', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const res = await srv.api('POST', '/api/forms', { body: SAMPLE_FORM });
  assert.equal(res.status, 401);
});

test('them / sua / xoa cau hoi qua PUT, giu id cua cau khong doi', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const created = await srv.api('POST', '/api/forms', { body: SAMPLE_FORM, owner: OWNER });
  const form = created.body.form;
  const keptId = form.questions[0].id;
  const keptOptionId = form.questions[0].options[0].id;

  const updated = await srv.api('PUT', `/api/forms/${form.id}`, {
    owner: OWNER,
    body: {
      title: 'Khảo sát cà phê v2',
      description: '',
      questions: [
        {
          // sua tieu de + doi 1 dap an + them 1 dap an, van gui kem id -> phai giu nguyen id
          id: keptId,
          type: 'choice',
          title: 'Mỗi ngày bạn uống mấy ly?',
          options: [
            { id: keptOptionId, label: '1 ly' },
            { label: '2 ly' },
            { label: '3 ly trở lên' },
            { label: 'Không uống' },
          ],
        },
        { type: 'rating', title: 'Câu mới thêm vào' },
      ],
    },
  });

  assert.equal(updated.status, 200);
  const after = updated.body.form;
  assert.equal(after.title, 'Khảo sát cà phê v2');
  assert.equal(after.questions.length, 2, '3 cau bi xoa khoi payload -> xoa that');
  assert.equal(after.questions[0].id, keptId, 'cau gui kem id thi giu nguyen id');
  assert.equal(after.questions[0].title, 'Mỗi ngày bạn uống mấy ly?');
  assert.equal(after.questions[0].options.length, 4);
  assert.equal(after.questions[0].options[0].id, keptOptionId);
  assert.equal(after.questions[0].options[0].label, '1 ly');
  assert.equal(after.questions[1].type, 'rating');
});

test('xuat ban: form rong bi tu choi, form co cau hoi doi sang published', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const empty = await srv.api('POST', '/api/forms', {
    owner: OWNER,
    body: { title: 'Form rỗng', questions: [] },
  });
  const emptyPublish = await srv.api('POST', `/api/forms/${empty.body.form.id}/publish`, {
    owner: OWNER,
  });
  assert.equal(emptyPublish.status, 400);
  assert.match(emptyPublish.body.error, /ít nhất 1 câu hỏi/);

  const ok = await srv.api('POST', '/api/forms', { body: SAMPLE_FORM, owner: OWNER });
  const published = await srv.api('POST', `/api/forms/${ok.body.form.id}/publish`, {
    owner: OWNER,
  });
  assert.equal(published.status, 200);
  assert.equal(published.body.form.status, 'published');
});

test('form draft an voi nguoi la, published thi ai cung doc duoc', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const created = await srv.api('POST', '/api/forms', { body: SAMPLE_FORM, owner: OWNER });
  const id = created.body.form.id;

  assert.equal((await srv.api('GET', `/api/forms/${id}`)).status, 404, 'draft: khach -> 404');
  assert.equal(
    (await srv.api('GET', `/api/forms/${id}`, { owner: OWNER })).status,
    200,
    'draft: chu form van xem duoc'
  );

  await srv.api('POST', `/api/forms/${id}/publish`, { owner: OWNER });
  const guest = await srv.api('GET', `/api/forms/${id}`);
  assert.equal(guest.status, 200);
  assert.equal(guest.body.isOwner, false);
});

test('nguoi khac khong sua / xoa / xem ket qua form cua minh duoc', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const created = await srv.api('POST', '/api/forms', { body: SAMPLE_FORM, owner: OWNER });
  const id = created.body.form.id;

  for (const call of [
    srv.api('PUT', `/api/forms/${id}`, { owner: OTHER_OWNER, body: SAMPLE_FORM }),
    srv.api('POST', `/api/forms/${id}/publish`, { owner: OTHER_OWNER }),
    srv.api('DELETE', `/api/forms/${id}`, { owner: OTHER_OWNER }),
    srv.api('GET', `/api/forms/${id}/results?owner=${OTHER_OWNER}`),
  ]) {
    assert.equal((await call).status, 404);
  }

  const stillThere = await srv.api('GET', `/api/forms/${id}`, { owner: OWNER });
  assert.equal(stillThere.status, 200);
});

test('danh sach form chi tra ve form cua chinh chu, kem so luot tra loi', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  await srv.api('POST', '/api/forms', { body: SAMPLE_FORM, owner: OWNER });
  await srv.api('POST', '/api/forms', {
    body: { ...SAMPLE_FORM, title: 'Form của người khác' },
    owner: OTHER_OWNER,
  });

  const mine = await srv.api('GET', `/api/forms?owner=${OWNER}`);
  assert.equal(mine.status, 200);
  assert.equal(mine.body.forms.length, 1);
  assert.equal(mine.body.forms[0].title, 'Khảo sát cà phê');
  assert.equal(mine.body.forms[0].questionCount, 5);
  assert.equal(mine.body.forms[0].responseCount, 0);
});

test('xoa form: bien mat khoi danh sach va tra 404', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const created = await srv.api('POST', '/api/forms', { body: SAMPLE_FORM, owner: OWNER });
  const id = created.body.form.id;

  assert.equal((await srv.api('DELETE', `/api/forms/${id}`, { owner: OWNER })).status, 200);
  assert.equal((await srv.api('GET', `/api/forms/${id}`, { owner: OWNER })).status, 404);
  assert.equal((await srv.api('GET', `/api/forms?owner=${OWNER}`)).body.forms.length, 0);
});

test('/api/health tra ve ok', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const res = await srv.api('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});
