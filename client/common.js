/** common.js — tien ich dung chung cho ca trang quan ly va trang dien form. */

const OWNER_STORAGE_KEY = 'formly.ownerKey';
const THEME_STORAGE_KEY = 'formly.theme';

/**
 * Owner key sinh mot lan cho moi trinh duyet va giu trong localStorage.
 * Day chinh la thu danh dau "form nao la cua minh" — mat localStorage
 * la mat quyen quan ly form, doi lai khong can dang nhap.
 */
export function ownerKey() {
  let key = null;
  try {
    key = localStorage.getItem(OWNER_STORAGE_KEY);
  } catch {
    key = null; // che do rieng tu chan localStorage
  }
  if (!key || !/^[A-Za-z0-9_-]{8,64}$/.test(key)) {
    key = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map((b) => b.toString(36).padStart(2, '0'))
      .join('')
      .slice(0, 32);
    try {
      localStorage.setItem(OWNER_STORAGE_KEY, key);
    } catch {
      /* khong luu duoc thi phien nay van chay, chi mat form sau khi tai lai */
    }
  }
  return key;
}

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Goi API. `auth: true` dinh kem owner key. Loi HTTP -> throw ApiError. */
export async function api(method, path, { body, auth = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (auth) headers['x-owner-key'] = ownerKey();

  const res = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new ApiError(data?.error || `Lỗi ${res.status}`, res.status, data?.details);
  }
  return data;
}

/* --------------------------------- DOM ---------------------------------- */

/** el('div', {class:'x', onclick:fn}, [children]) — tao node khong dung innerHTML. */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (name === 'class') node.className = value;
    else if (name === 'text') node.textContent = value;
    else if (name === 'html') node.innerHTML = value;
    else if (name.startsWith('on') && typeof value === 'function') {
      node.addEventListener(name.slice(2).toLowerCase(), value);
    } else if (value === true) node.setAttribute(name, '');
    else node.setAttribute(name, String(value));
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

let toastTimer = null;
export function toast(message, tone = 'info') {
  const node = document.getElementById('toast');
  if (!node) return;
  node.textContent = message;
  node.dataset.tone = tone;
  node.classList.add('is-open');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('is-open'), 2600);
}

/* -------------------------------- theme --------------------------------- */

export function initTheme(toggleButton) {
  const root = document.documentElement;
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    saved = null;
  }
  // Khong co lua chon da luu -> go han data-theme de CSS theo he dieu hanh.
  if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  else root.removeAttribute('data-theme');

  toggleButton?.addEventListener('click', () => {
    const isLight =
      root.dataset.theme === 'light' ||
      (!root.dataset.theme && matchMedia('(prefers-color-scheme: light)').matches);
    const next = isLight ? 'dark' : 'light';
    root.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* bo qua */
    }
  });
}

/* ------------------------------- dinh dang ------------------------------ */

export const QUESTION_TYPES = [
  { value: 'choice', label: 'Một đáp án', icon: '◉' },
  { value: 'checkbox', label: 'Nhiều đáp án', icon: '☑' },
  { value: 'short_text', label: 'Văn bản ngắn', icon: '—' },
  { value: 'long_text', label: 'Văn bản dài', icon: '¶' },
  { value: 'rating', label: 'Chấm sao 1–5', icon: '★' },
];

export function typeLabel(type) {
  return QUESTION_TYPES.find((t) => t.value === type)?.label || type;
}

export function formatTime(ms) {
  return new Date(ms).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function shareUrl(formId) {
  return `${location.origin}/f/${formId}`;
}

/** Copy co duong lui cho trinh duyet khong cho phep clipboard API. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const input = el('input', { value: text });
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.append(input);
    input.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    input.remove();
    return ok;
  }
}
