/**
 * app-dom.test.js — chay THAT client/app.js tren jsdom: trang chu, trinh soan,
 * trang ket qua.
 *
 * Trinh soan la phan client de sai nhat (luu tri hoan, dong bo id do server cap,
 * them/xoa dap an). Test o day di qua dung luong thao tac ma nguoi dung lam.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { startServer } from './helpers.js';
import { withPage, settle, $, $$, click, type, byText } from './dom-helpers.js';

const openApp = (base, route, fn) =>
  withPage(base, { page: 'index.html', route, script: 'app.js' }, fn);

/** app.js tu sinh owner key rieng; doc lai de test goi API duoi danh nghia no. */
const ownerOf = (window) => window.localStorage.getItem('formly.ownerKey');

const SAVE_WAIT = 900; // debounce luu la 700ms

test('trang chu rong: hien loi moi tao form dau tien', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  await openApp(srv.base, '/', async (window) => {
    assert.match($(window, '.empty').textContent, /Chưa có form nào/);
    assert.ok(byText(window, '.btn', 'Tạo form mới'));
    assert.match($(window, '#topbar-title').textContent, /Formly/);
  });
});

test('bam "Tạo form mới" -> nhay sang trinh soan voi 1 cau mac dinh', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  await openApp(srv.base, '/', async (window) => {
    click(window, byText(window, '.btn', 'Tạo form mới'));
    await settle(120);

    assert.match(window.location.pathname, /^\/form\/[a-z0-9]{6}\/edit$/);
    assert.equal($$(window, '.q-card').length, 1);
    assert.equal($(window, '.q-card .type-chip[aria-pressed="true"]').textContent, '— Văn bản ngắn');
    assert.ok(byText(window, '.btn', 'Xuất bản & lấy link'), 'form nhap phai co nut xuat ban');
  });
});

test('trinh soan: doi loai cau hoi sang "Nhieu dap an" tu tao 2 o dap an', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  await openApp(srv.base, '/', async (window) => {
    click(window, byText(window, '.btn', 'Tạo form mới'));
    await settle(120);

    click(window, byText(window, '.type-chip', 'Nhiều đáp án'));
    await settle(SAVE_WAIT);

    assert.equal($$(window, '.opt-row').length, 2);
    assert.equal($(window, '.opt-row__marker').classList.contains('opt-row__marker--check'), true);
    // Duoi 2 dap an la server tu choi -> nut xoa phai khoa san o giao dien.
    assert.deepEqual(
      $$(window, '.opt-row .btn--quiet').map((b) => b.disabled),
      [true, true]
    );

    click(window, byText(window, '.btn', 'Thêm đáp án'));
    await settle(SAVE_WAIT);
    assert.equal($$(window, '.opt-row').length, 3);
    assert.deepEqual(
      $$(window, '.opt-row .btn--quiet').map((b) => b.disabled),
      [false, false, false]
    );
  });
});

test('trinh soan: sua tieu de + dap an duoc luu xuong server (autosave)', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  let formId = null;
  let owner = null;

  await openApp(srv.base, '/', async (window) => {
    owner = ownerOf(window);
    click(window, byText(window, '.btn', 'Tạo form mới'));
    await settle(120);
    formId = window.location.pathname.split('/')[2];

    type(window, $(window, '.field--bare'), 'Khảo sát nội bộ');
    type(window, $(window, 'textarea.field'), 'Trả lời giúp mình nhé');
    click(window, byText(window, '.type-chip', 'Một đáp án'));
    await settle(SAVE_WAIT);

    const optionInputs = $$(window, '.opt-row .field');
    type(window, optionInputs[0], 'Rất tốt');
    type(window, optionInputs[1], 'Bình thường');
    type(window, $(window, '.q-card > .field'), 'Bạn thấy công cụ này thế nào?');
    await settle(SAVE_WAIT);

    assert.equal($(window, '#save-state').textContent, 'Đã lưu');
    assert.equal($(window, '#topbar-title').textContent, 'Khảo sát nội bộ');
  });

  const saved = await srv.api('GET', `/api/forms/${formId}`, { owner });
  assert.equal(saved.body.form.title, 'Khảo sát nội bộ');
  assert.equal(saved.body.form.description, 'Trả lời giúp mình nhé');
  assert.equal(saved.body.form.questions.length, 1);
  assert.equal(saved.body.form.questions[0].type, 'choice');
  assert.equal(saved.body.form.questions[0].title, 'Bạn thấy công cụ này thế nào?');
  assert.deepEqual(
    saved.body.form.questions[0].options.map((o) => o.label),
    ['Rất tốt', 'Bình thường']
  );
});

test('trinh soan: them roi xoa cau hoi khong sinh cau trung tren server', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  let formId = null;
  let owner = null;

  await openApp(srv.base, '/', async (window) => {
    owner = ownerOf(window);
    click(window, byText(window, '.btn', 'Tạo form mới'));
    await settle(120);
    formId = window.location.pathname.split('/')[2];

    click(window, byText(window, '.btn', 'Thêm câu hỏi'));
    await settle(SAVE_WAIT);
    type(window, $$(window, '.q-card > .field')[1], 'Câu thứ hai');
    await settle(SAVE_WAIT);

    click(window, byText(window, '.btn', 'Thêm câu hỏi'));
    await settle(SAVE_WAIT);
    assert.equal($$(window, '.q-card').length, 3);

    // Xoa cau vua them
    click(window, $$(window, '.q-card')[2].querySelector('.btn--danger'));
    await settle(SAVE_WAIT);
    assert.equal($$(window, '.q-card').length, 2);
  });

  const saved = await srv.api('GET', `/api/forms/${formId}`, { owner });
  assert.equal(saved.body.form.questions.length, 2, 'server khong duoc giu cau da xoa');
  assert.equal(saved.body.form.questions[1].title, 'Câu thứ hai');
});

test('trinh soan: chuyen thu tu cau hoi bang nut mui ten', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  let formId = null;
  let owner = null;

  await openApp(srv.base, '/', async (window) => {
    owner = ownerOf(window);
    click(window, byText(window, '.btn', 'Tạo form mới'));
    await settle(120);
    formId = window.location.pathname.split('/')[2];

    type(window, $(window, '.q-card > .field'), 'Câu A');
    click(window, byText(window, '.btn', 'Thêm câu hỏi'));
    await settle(SAVE_WAIT);
    type(window, $$(window, '.q-card > .field')[1], 'Câu B');
    await settle(SAVE_WAIT);

    // Nut ↑ cua cau dau tien phai bi khoa; bam ↑ cua cau thu hai de doi cho.
    const upButtons = $$(window, '.q-card__top .btn[aria-label="Chuyển lên trên"]');
    assert.equal(upButtons[0].disabled, true);
    click(window, upButtons[1]);
    await settle(SAVE_WAIT);

    assert.deepEqual(
      $$(window, '.q-card > .field').map((f) => f.value),
      ['Câu B', 'Câu A']
    );
  });

  const saved = await srv.api('GET', `/api/forms/${formId}`, { owner });
  assert.deepEqual(
    saved.body.form.questions.map((q) => q.title),
    ['Câu B', 'Câu A']
  );
});

test('xuat ban: hien link chia se dung dang /f/<id>', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  await openApp(srv.base, '/', async (window) => {
    click(window, byText(window, '.btn', 'Tạo form mới'));
    await settle(120);
    const formId = window.location.pathname.split('/')[2];

    click(window, byText(window, '.btn', 'Xuất bản & lấy link'));
    await settle(200);

    assert.equal($(window, '.share-box code').textContent, `${srv.base}/f/${formId}`);
    assert.match($(window, '.badge--live').textContent, /Đang chạy/);
    assert.equal(byText(window, '.btn', 'Xuất bản & lấy link'), undefined);
  });
});

test('trang chu liet ke form kem so cau hoi va so luot tra loi', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  await openApp(srv.base, '/', async (window) => {
    click(window, byText(window, '.btn', 'Tạo form mới'));
    await settle(120);
    click(window, byText(window, '.btn', 'Xuất bản & lấy link'));
    await settle(200);

    click(window, $(window, '#nav-back'));
    await settle(150);

    assert.equal(window.location.pathname, '/');
    assert.equal($$(window, '.card').length, 1);
    assert.match($(window, '.card__meta').textContent, /1\s*câu hỏi/);
    assert.match($(window, '.card__meta').textContent, /0\s*lượt trả lời/);
    assert.match($(window, '.badge--live').textContent, /Đang chạy/);
    assert.ok(byText(window, '.btn', 'Copy link'), 'form dang chay moi co nut copy link');
  });
});

test('trang ket qua: bieu do cot va bang raw khop voi du lieu that', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  let formId = null;
  let owner = null;

  // Buoc 1: dung giao dien tao mot form choice 2 dap an roi xuat ban.
  await openApp(srv.base, '/', async (window) => {
    owner = ownerOf(window);
    click(window, byText(window, '.btn', 'Tạo form mới'));
    await settle(120);
    formId = window.location.pathname.split('/')[2];

    type(window, $(window, '.field--bare'), 'Bình chọn ăn trưa');
    click(window, byText(window, '.type-chip', 'Một đáp án'));
    await settle(SAVE_WAIT);
    type(window, $(window, '.q-card > .field'), 'Ăn gì trưa nay?');
    const options = $$(window, '.opt-row .field');
    type(window, options[0], 'Bún bò');
    type(window, options[1], 'Cơm tấm');
    await settle(SAVE_WAIT);

    click(window, byText(window, '.btn', 'Xuất bản & lấy link'));
    await settle(200);
  });

  // Buoc 2: nop 3 bai qua API cong khai (2 Bun bo, 1 Com tam).
  const form = (await srv.api('GET', `/api/forms/${formId}`)).body.form;
  const [bunBo, comTam] = form.questions[0].options;
  for (const optionId of [bunBo.id, bunBo.id, comTam.id]) {
    const res = await srv.api('POST', `/api/forms/${formId}/responses`, {
      body: { answers: [{ questionId: form.questions[0].id, optionIds: [optionId] }] },
    });
    assert.equal(res.status, 201);
  }

  // Buoc 3: mo trang ket qua bang chinh owner key cua trinh duyet do.
  await withPage(
    srv.base,
    { page: 'index.html', route: `/form/${formId}/results`, script: 'app.js' },
    async (window) => {
      window.localStorage.setItem('formly.ownerKey', owner);
      window.history.pushState({}, '', `/form/${formId}/results`);
      window.dispatchEvent(new window.PopStateEvent('popstate'));
      await settle(150);

      assert.equal($(window, '.kpi__value').textContent, '3');
      assert.match($(window, '#topbar-title').textContent, /Bình chọn ăn trưa/);

      const bars = $$(window, '.bar');
      assert.equal(bars.length, 2);
      assert.match(bars[0].textContent, /Bún bò/);
      assert.match(bars[0].textContent, /2 · 66\.7%/);
      assert.equal(bars[0].querySelector('.bar__fill').style.width, '66.7%');
      assert.match(bars[1].textContent, /Cơm tấm/);
      assert.match(bars[1].textContent, /1 · 33\.3%/);

      assert.equal($$(window, 'table.raw tbody tr').length, 3);
      assert.deepEqual(
        $$(window, 'table.raw tbody tr').map((row) => row.children[1].textContent),
        ['Cơm tấm', 'Bún bò', 'Bún bò']
      );
    }
  );
});

test('trang ket qua khi chua ai tra loi: hien trang thai rong, khong hien bang', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  await openApp(srv.base, '/', async (window) => {
    click(window, byText(window, '.btn', 'Tạo form mới'));
    await settle(120);
    click(window, byText(window, '.btn', 'Xuất bản & lấy link'));
    await settle(200);
    const formId = window.location.pathname.split('/')[2];

    window.history.pushState({}, '', `/form/${formId}/results`);
    window.dispatchEvent(new window.PopStateEvent('popstate'));
    await settle(150);

    assert.match($(window, '.empty').textContent, /Chưa có ai trả lời/);
    assert.equal($(window, 'table.raw'), null);
    assert.equal($(window, '.kpi__value').textContent, '0');
  });
});

test('mo form cua trinh duyet khac -> man hinh loi, khong lo du lieu', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const other = await srv.api('POST', '/api/forms', {
    owner: 'nguoi-khac-owner-key-123',
    body: { title: 'Bí mật của người khác', questions: [{ type: 'rating', title: 'X' }] },
  });

  await openApp(srv.base, `/form/${other.body.form.id}/edit`, async (window) => {
    assert.match($(window, '.empty').textContent, /Không mở được trang/);
    assert.equal($(window, '.field--bare'), null);
    assert.doesNotMatch(window.document.body.textContent, /Bí mật của người khác/);
  });
});
