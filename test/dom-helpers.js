/**
 * dom-helpers.js — chay module client THAT (app.js / fill.js) tren jsdom.
 *
 * Client duoc viet cho trinh duyet nen doc thang bien toan cuc (document,
 * location, fetch…). Harness nay gan tam cac bien do vao globalThis quanh mot
 * lan import, roi tra lai nguyen trang — nho vay khong can build step, khong
 * can sua code client chi de test duoc.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

export const CLIENT_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'client'
);

/**
 * @param {string} base    dia chi server test (http://127.0.0.1:xxxxx)
 * @param {string} page    ten file html trong client/
 * @param {string} route   duong dan gia lap tren thanh dia chi
 * @param {string} script  module client can nap
 * @param {(window) => Promise<void>} fn than bai test
 */
export async function withPage(base, { page, route, script }, fn) {
  const html = fs.readFileSync(path.join(CLIENT_DIR, page), 'utf8');
  const dom = new JSDOM(html, { url: base + route, pretendToBeVisual: true });
  const { window } = dom;

  // Giu fetch that cua Node truoc khi ghi de global, roi doi duong dan tuong doi
  // (/api/...) thanh tuyet doi — fetch cua Node khong hieu URL tuong doi.
  const nodeFetch = globalThis.fetch;
  const pageFetch = (input, init) =>
    nodeFetch(typeof input === 'string' && input.startsWith('/') ? base + input : input, init);

  window.confirm = () => true; // jsdom chua cai dat confirm() that

  const globals = {
    window,
    document: window.document,
    location: window.location,
    history: window.history,
    fetch: pageFetch,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    navigator: window.navigator,
    localStorage: window.localStorage,
    confirm: window.confirm,
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
    HTMLElement: window.HTMLElement,
  };

  const saved = new Map();
  for (const [key, value] of Object.entries(globals)) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }

  try {
    // Cache-bust: moi test can mot ban module sach vi client giu state o module scope.
    await import(`${path.join(CLIENT_DIR, script)}?t=${Date.now()}-${Math.random()}`);
    await settle();
    await fn(window);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    window.close();
  }
}

/**
 * Doi cac viec dang treo chay xong (fetch, setTimeout chuyen cau, debounce luu).
 * Dung timer cua Node: doi setTimeout cua jsdom se lam de quy vo han vi jsdom
 * goi lai global setTimeout cho lich trinh noi bo cua no.
 */
export async function settle(ms = 30) {
  await new Promise((resolve) => setTimeout(resolve, ms));
  await new Promise((resolve) => setImmediate(resolve));
}

export const $ = (window, selector) => window.document.querySelector(selector);
export const $$ = (window, selector) => [...window.document.querySelectorAll(selector)];

export function click(window, node) {
  node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

export function type(window, node, value) {
  node.value = value;
  node.dispatchEvent(new window.Event('input', { bubbles: true }));
}

/** Nut/the co chua doan chu nay — de tim nut theo nhan thay tren man hinh. */
export function byText(window, selector, text) {
  return $$(window, selector).find((node) => node.textContent.includes(text));
}
