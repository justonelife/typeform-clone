/**
 * fill-dom.test.js — chay THAT client/fill.js tren jsdom, tro vao mot server that.
 *
 * Muc dich: bat cac loi chi lo ra khi giao dien chay — nut Next khoa/mo sai luc,
 * progress bar tinh nham, bam Quay lai lam mat cau tra loi da chon, hay payload
 * gui len sai hinh dang. Test API khong nhin thay nhung loi nay.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { startServer, publishSampleForm, OWNER } from './helpers.js';
import { withPage, settle, $, click } from './dom-helpers.js';

const openForm = (base, formId, fn) =>
  withPage(base, { page: 'fill.html', route: `/f/${formId}`, script: 'fill.js' }, fn);

const activeStep = (window) => $(window, '.step.is-active');

test('man gioi thieu: hien tieu de, mo ta va nut Bat dau; progress = 0%', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const form = await publishSampleForm(srv.api);

  await openForm(srv.base, form.id, async (window) => {
    assert.match(activeStep(window).textContent, /Khảo sát cà phê/);
    assert.match(activeStep(window).textContent, /Vài câu ngắn thôi/);
    assert.equal($(window, '#btn-next').textContent, 'Bắt đầu');
    assert.equal($(window, '#btn-next').disabled, false);
    assert.equal($(window, '#progress-bar').style.width, '0%');
    assert.equal($(window, '#btn-back').hidden, true, 'man gioi thieu khong co nut Quay lai');
    assert.equal(window.document.title, 'Khảo sát cà phê');
  });
});

test('nut Tiep bi khoa khi chua tra loi, mo ra ngay khi chon dap an', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const form = await publishSampleForm(srv.api);

  await openForm(srv.base, form.id, async (window) => {
    click(window, $(window, '#btn-next')); // vao cau 1 (choice)
    await settle();

    const next = $(window, '#btn-next');
    assert.equal(next.disabled, true, 'chua chon -> khoa');
    assert.match($(window, '#nav-hint').textContent, /Hãy trả lời/);
    assert.match(activeStep(window).textContent, /Bạn uống cà phê mấy lần mỗi ngày/);

    const choices = activeStep(window).querySelectorAll('.choice');
    assert.equal(choices.length, 3);
    assert.equal(choices[0].querySelector('.choice__key').textContent, 'A');

    click(window, choices[1]);
    assert.equal(choices[1].getAttribute('aria-pressed'), 'true');
  });
});

test('cau bat buoc: bam Tiep khi bo trong hien loi ngay tren man hinh', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const form = await publishSampleForm(srv.api);

  await openForm(srv.base, form.id, async (window) => {
    click(window, $(window, '#btn-next'));
    await settle();
    const step = activeStep(window);

    // Bo qua nut (dang disabled) va goi thang duong di tiep bang phim Enter.
    $(window, '#btn-next').disabled = false;
    click(window, $(window, '#btn-next'));
    await settle();

    assert.equal(activeStep(window), step, 'van dung o cau cu');
    assert.match(step.querySelector('.q-error').textContent, /bắt buộc trả lời/);
  });
});

test('checkbox chon nhieu o, bo chon lai duoc', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const form = await publishSampleForm(srv.api);

  await openForm(srv.base, form.id, async (window) => {
    click(window, $(window, '#btn-next'));
    await settle();
    click(window, activeStep(window).querySelectorAll('.choice')[0]);
    await settle(320); // cau 1 dap an tu chuyen sang cau sau

    const step = activeStep(window);
    assert.match(step.textContent, /Bạn thích loại nào/);
    const boxes = step.querySelectorAll('.choice');

    click(window, boxes[0]);
    click(window, boxes[2]);
    assert.equal($(window, '#btn-next').disabled, false);
    assert.deepEqual(
      [...boxes].map((b) => b.getAttribute('aria-pressed')),
      ['true', 'false', 'true']
    );

    click(window, boxes[0]); // bo chon
    assert.equal(boxes[0].getAttribute('aria-pressed'), 'false');
    click(window, boxes[2]); // bo not -> khoa lai
    assert.equal($(window, '#btn-next').disabled, true);
  });
});

test('quay lai giu nguyen cau tra loi da chon', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const form = await publishSampleForm(srv.api);

  await openForm(srv.base, form.id, async (window) => {
    click(window, $(window, '#btn-next'));
    await settle();
    click(window, activeStep(window).querySelectorAll('.choice')[2]);
    await settle(320);

    assert.match(activeStep(window).textContent, /Bạn thích loại nào/);
    click(window, $(window, '#btn-back'));
    await settle();

    const step = activeStep(window);
    assert.match(step.textContent, /Bạn uống cà phê mấy lần mỗi ngày/);
    assert.equal(step.querySelectorAll('.choice')[2].getAttribute('aria-pressed'), 'true');
    assert.equal($(window, '#btn-next').disabled, false, 'da tra loi roi thi khong khoa lai');
  });
});

test('progress bar tang theo tung cau', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const form = await publishSampleForm(srv.api);

  await openForm(srv.base, form.id, async (window) => {
    const seen = [];
    click(window, $(window, '#btn-next'));
    await settle();
    seen.push($(window, '#progress-bar').style.width);
    assert.equal($(window, '#progress-text').textContent, '1/5');

    click(window, activeStep(window).querySelectorAll('.choice')[0]);
    await settle(320);
    seen.push($(window, '#progress-bar').style.width);
    assert.equal($(window, '#progress-text').textContent, '2/5');

    assert.deepEqual(seen, ['0%', '20%']);
  });
});

test('di het 5 cau -> gui bai -> man cam on, du lieu vao DB dung', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const form = await publishSampleForm(srv.api);

  await openForm(srv.base, form.id, async (window) => {
    click(window, $(window, '#btn-next')); // bat dau
    await settle();

    // 1. choice -> tu nhay sang cau 2
    click(window, activeStep(window).querySelectorAll('.choice')[1]);
    await settle(320);

    // 2. checkbox -> phai bam Tiep
    const boxes = activeStep(window).querySelectorAll('.choice');
    click(window, boxes[0]);
    click(window, boxes[2]);
    click(window, $(window, '#btn-next'));
    await settle();

    // 3. short text
    const shortField = activeStep(window).querySelector('.field');
    shortField.value = 'Quán góc phố';
    shortField.dispatchEvent(new window.Event('input', { bubbles: true }));
    click(window, $(window, '#btn-next'));
    await settle();

    // 4. long text
    const longField = activeStep(window).querySelector('.field');
    assert.equal(longField.tagName, 'TEXTAREA');
    longField.value = 'Ly đầu tiên uống lúc 6h sáng.';
    longField.dispatchEvent(new window.Event('input', { bubbles: true }));
    click(window, $(window, '#btn-next'));
    await settle();

    // 5. rating — nut cuoi mang dau tich, khong phai mui ten
    const stars = activeStep(window).querySelectorAll('.star');
    assert.equal(stars.length, 5);
    assert.equal($(window, '#btn-next').textContent, '✓');
    click(window, stars[3]);
    await settle(400); // chon sao -> tu gui bai

    assert.match(activeStep(window).textContent, /Cảm ơn bạn/);
    assert.equal($(window, '#progress-bar').style.width, '100%');
    assert.equal($(window, '#navbar').hidden, true, 'man cam on khong con thanh dieu huong');
  });

  const results = await srv.api('GET', `/api/forms/${form.id}/results?owner=${OWNER}`);
  assert.equal(results.body.responseCount, 1);
  const saved = results.body.responses[0].answers;
  const [q1, q2, q3, q4, q5] = form.questions;
  assert.deepEqual(saved[q1.id].labels, ['2 lần']);
  assert.deepEqual(saved[q2.id].labels, ['Đen đá', 'Latte']);
  assert.equal(saved[q3.id].text, 'Quán góc phố');
  assert.equal(saved[q4.id].text, 'Ly đầu tiên uống lúc 6h sáng.');
  assert.equal(saved[q5.id].number, 4);
});

test('form chua xuat ban: hien thong bao, khong hien thanh dieu huong', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const created = await srv.api('POST', '/api/forms', {
    owner: OWNER,
    body: { title: 'Nháp', questions: [{ type: 'rating', title: 'X' }] },
  });

  await openForm(srv.base, created.body.form.id, async (window) => {
    assert.match(activeStep(window).textContent, /Không mở được form/);
    assert.equal($(window, '#navbar').hidden, true);
  });
});

test('form khong ton tai: bao da bi go', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  await openForm(srv.base, 'zzzzzz', async (window) => {
    assert.match(activeStep(window).textContent, /không tồn tại hoặc đã bị gỡ/);
  });
});
