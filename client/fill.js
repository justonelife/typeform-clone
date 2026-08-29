/**
 * fill.js — trai nghiem dien form: mot cau hoi chiem tron mot man hinh.
 *
 * Moi buoc (gioi thieu / tung cau hoi / cam on) la mot section dung san trong
 * DOM; chuyen buoc chi doi lop .is-active. Nho vay noi dung da go khong bi mat
 * khi bam Quay lai, va khong co lan re-render giua chung animation.
 */

import { api, ApiError, el, clear, toast, initTheme, copyText } from './common.js';

const stage = document.getElementById('stage');
const navbar = document.getElementById('navbar');
const btnNext = document.getElementById('btn-next');
const btnBack = document.getElementById('btn-back');
const navHint = document.getElementById('nav-hint');
const progress = document.getElementById('progress');
const progressBar = document.getElementById('progress-bar');
const progressText = document.getElementById('progress-text');

initTheme(null);

const formId = location.pathname.split('/').filter(Boolean)[1] || '';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** answers[questionId] = {optionIds:[]} | {text:''} | {rating:n} */
const answers = Object.create(null);
const steps = []; // moi phan tu: {node, question|null, kind}
let index = 0;
let submitting = false;

boot();

async function boot() {
  if (!formId) return fatal('Link không hợp lệ');
  let form;
  try {
    const res = await api('GET', `/api/forms/${formId}`);
    form = res.form;
  } catch (err) {
    return fatal(
      err instanceof ApiError && err.status === 404
        ? 'Form này không tồn tại hoặc đã bị gỡ.'
        : 'Không tải được form. Kiểm tra kết nối mạng rồi thử lại.'
    );
  }
  if (form.status !== 'published') return fatal('Form này chưa được xuất bản.');
  if (!form.questions.length) return fatal('Form này chưa có câu hỏi nào.');

  document.title = form.title;
  build(form);
  show(0, 'forward');
}

function fatal(message) {
  navbar.hidden = true;
  progress.hidden = true;
  clear(stage).append(
    el('section', { class: 'step is-active' }, [
      el('div', { class: 'step__inner' }, [
        el('h1', { class: 'q-title', text: 'Không mở được form' }),
        el('p', { class: 'intro__desc', text: message }),
      ]),
    ])
  );
}

/* ------------------------------ dung cac buoc --------------------------- */

function build(form) {
  clear(stage);
  steps.length = 0;

  addStep('intro', null, [
    el('div', { class: 'intro__brand', text: 'Formly' }),
    el('h1', { class: 'q-title', text: form.title }),
    form.description ? el('p', { class: 'intro__desc', text: form.description }) : null,
    el('p', {
      class: 'faint',
      text: `${form.questions.length} câu hỏi · mất khoảng ${Math.max(1, Math.round(form.questions.length * 0.25))} phút`,
    }),
  ]);

  form.questions.forEach((question, i) => {
    addStep('question', question, [
      el('div', { class: 'q-number' }, [
        el('span', { text: `${i + 1} → ` }),
        el('span', { class: 'faint', text: `trên ${form.questions.length}` }),
      ]),
      el('h1', { class: 'q-title', text: question.title }),
      el('p', { class: 'q-hint', text: hintFor(question) }),
      el('div', { class: 'q-body' }, [inputFor(question)]),
      el('p', { class: 'q-error', id: `err-${question.id}`, role: 'alert' }),
    ]);
  });

  addStep('done', null, [
    el('div', { class: 'done__mark', 'aria-hidden': 'true', text: '✓' }),
    el('h1', { class: 'q-title', text: 'Cảm ơn bạn!' }),
    el('p', { class: 'intro__desc', text: 'Câu trả lời đã được ghi nhận.' }),
    el(
      'button',
      {
        class: 'btn btn--ghost',
        onclick: async () => {
          const ok = await copyText(location.href);
          toast(ok ? 'Đã sao chép link form' : location.href, ok ? 'info' : 'error');
        },
      },
      'Sao chép link để gửi cho người khác'
    ),
  ]);

  navbar.hidden = false;
  progressText.hidden = false;
}

function addStep(kind, question, children) {
  const node = el('section', { class: 'step' }, [el('div', { class: 'step__inner' }, children)]);
  stage.append(node);
  steps.push({ kind, question, node });
}

function hintFor(question) {
  switch (question.type) {
    case 'choice':
      return 'Chọn một đáp án';
    case 'checkbox':
      return 'Chọn một hoặc nhiều đáp án';
    case 'rating':
      return 'Chấm từ 1 đến 5 sao';
    case 'long_text':
      return 'Nhập câu trả lời (Ctrl + Enter để sang câu tiếp)';
    default:
      return 'Nhập câu trả lời rồi nhấn Enter';
  }
}

/* --------------------------- o nhap theo tung loai ---------------------- */

function inputFor(question) {
  if (question.type === 'choice' || question.type === 'checkbox') return choiceInput(question);
  if (question.type === 'rating') return ratingInput(question);
  return textInput(question);
}

function choiceInput(question) {
  const multi = question.type === 'checkbox';
  answers[question.id] = { optionIds: [] };

  const list = el('div', {
    class: 'choice-list',
    role: multi ? 'group' : 'radiogroup',
    'aria-label': question.title,
  });

  question.options.forEach((option, i) => {
    const button = el(
      'button',
      {
        class: 'choice',
        type: 'button',
        'aria-pressed': 'false',
        onclick: () => {
          const picked = answers[question.id].optionIds;
          if (multi) {
            const at = picked.indexOf(option.id);
            if (at >= 0) picked.splice(at, 1);
            else picked.push(option.id);
          } else {
            answers[question.id].optionIds = [option.id];
          }
          syncChoiceState(list, question, multi);
          clearError(question);
          refreshNav();
          // Cau mot dap an: chon xong la di tiep luon, dung Typeform.
          if (!multi) setTimeout(() => goNext(), reduceMotion ? 0 : 260);
        },
      },
      [
        el('span', { class: 'choice__key', 'aria-hidden': 'true', text: keyFor(i) }),
        el('span', { class: 'choice__label', text: option.label }),
      ]
    );
    button.dataset.optionId = String(option.id);
    list.append(button);
  });

  return list;
}

function keyFor(i) {
  return i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
}

function syncChoiceState(list, question, multi) {
  const picked = new Set(answers[question.id].optionIds);
  for (const button of list.querySelectorAll('.choice')) {
    button.setAttribute('aria-pressed', String(picked.has(Number(button.dataset.optionId))));
  }
  list.setAttribute('aria-multiselectable', String(multi));
}

function ratingInput(question) {
  answers[question.id] = { rating: null };
  const row = el('div', { class: 'stars', role: 'group', 'aria-label': question.title });

  for (let value = 1; value <= 5; value += 1) {
    const button = el(
      'button',
      {
        class: 'star',
        type: 'button',
        'aria-pressed': 'false',
        'aria-label': `${value} sao`,
        onclick: () => {
          answers[question.id].rating = value;
          for (const star of row.querySelectorAll('.star')) {
            star.setAttribute('aria-pressed', String(Number(star.dataset.value) <= value));
            star.textContent = Number(star.dataset.value) <= value ? '★' : '☆';
          }
          clearError(question);
          refreshNav();
          setTimeout(() => goNext(), reduceMotion ? 0 : 260);
        },
      },
      '☆'
    );
    button.dataset.value = String(value);
    row.append(button);
  }
  return row;
}

function textInput(question) {
  answers[question.id] = { text: '' };
  const long = question.type === 'long_text';

  const node = el(long ? 'textarea' : 'input', {
    class: 'field',
    placeholder: long ? 'Viết thoải mái…' : 'Câu trả lời của bạn',
    'aria-label': question.title,
    maxlength: long ? '5000' : '500',
    rows: long ? '5' : null,
    oninput: (event) => {
      answers[question.id].text = event.target.value;
      clearError(question);
      refreshNav();
    },
    onkeydown: (event) => {
      const submit = long ? event.key === 'Enter' && (event.ctrlKey || event.metaKey) : event.key === 'Enter';
      if (submit) {
        event.preventDefault();
        goNext();
      }
    },
  });
  return node;
}

/* --------------------------- dieu huong giua buoc ----------------------- */

function isAnswered(question) {
  const value = answers[question.id];
  if (!value) return false;
  if (question.type === 'choice' || question.type === 'checkbox') return value.optionIds.length > 0;
  if (question.type === 'rating') return Number.isInteger(value.rating);
  return value.text.trim().length > 0;
}

function show(next, direction) {
  const previous = steps[index];
  previous?.node.classList.remove('is-active');
  index = next;

  const step = steps[index];
  step.node.dataset.dir = direction;
  step.node.classList.add('is-active');
  step.node.scrollTop = 0;

  refreshNav();

  // Focus vao o tra loi de nguoi dung go duoc ngay, khong phai bam them lan nua.
  const focusTarget =
    step.node.querySelector('.field') || step.node.querySelector('.choice, .star');
  if (focusTarget && step.kind === 'question') focusTarget.focus({ preventScroll: true });
}

function refreshNav() {
  const step = steps[index];
  const total = steps.length - 2; // tru man gioi thieu va man cam on
  const done = step.kind === 'done';

  const percent = done ? 100 : step.kind === 'intro' ? 0 : Math.round(((index - 1) / total) * 100);
  progressBar.style.width = `${percent}%`;
  progress.setAttribute('aria-valuenow', String(percent));
  progressText.textContent = done ? 'Hoàn tất' : step.kind === 'intro' ? '' : `${index}/${total}`;

  btnBack.hidden = step.kind !== 'question' || index <= 1;
  btnNext.hidden = done;
  navbar.hidden = done; // man cam on khong con hanh dong nao -> bo luon thanh duoi

  if (step.kind === 'intro') {
    btnNext.textContent = 'Bắt đầu';
    btnNext.classList.remove('btn--fab');
    btnNext.classList.add('btn--primary');
    btnNext.removeAttribute('aria-label');
    btnNext.disabled = false;
    navHint.textContent = '';
    return;
  }

  if (done) {
    navHint.textContent = '';
    return;
  }

  const last = index === steps.length - 2;
  btnNext.classList.add('btn--fab');
  btnNext.classList.remove('btn--primary');
  btnNext.textContent = submitting ? '…' : last ? '✓' : '→';
  btnNext.setAttribute('aria-label', last ? 'Gửi câu trả lời' : 'Câu tiếp theo');
  btnNext.disabled = submitting || !isAnswered(step.question);
  navHint.textContent = btnNext.disabled ? 'Hãy trả lời để đi tiếp' : last ? 'Gửi bài' : '';
}

function clearError(question) {
  const node = document.getElementById(`err-${question.id}`);
  if (node) node.textContent = '';
}

function goNext() {
  const step = steps[index];
  if (step.kind === 'done') return;

  if (step.kind === 'question') {
    if (!isAnswered(step.question)) {
      const node = document.getElementById(`err-${step.question.id}`);
      if (node) node.textContent = 'Câu này bắt buộc trả lời.';
      return;
    }
    if (index === steps.length - 2) return submit();
  }
  show(index + 1, 'forward');
}

function goBack() {
  if (index > 0 && steps[index].kind !== 'done') show(index - 1, 'back');
}

async function submit() {
  if (submitting) return;
  submitting = true;
  refreshNav();

  const payload = steps
    .filter((step) => step.kind === 'question')
    .map((step) => {
      const question = step.question;
      const value = answers[question.id];
      if (question.type === 'choice' || question.type === 'checkbox') {
        return { questionId: question.id, optionIds: value.optionIds };
      }
      if (question.type === 'rating') return { questionId: question.id, rating: value.rating };
      return { questionId: question.id, text: value.text };
    });

  try {
    await api('POST', `/api/forms/${formId}/responses`, { body: { answers: payload } });
    submitting = false;
    show(steps.length - 1, 'forward');
  } catch (err) {
    submitting = false;
    const message = err instanceof ApiError ? err.message : 'Gửi thất bại, thử lại nhé';
    // Server chi ra dung cau nao sai -> nhay ve dung cau do thay vi bao chung chung.
    const at = steps.findIndex((s) => s.question && s.question.id === err?.details?.questionId);
    if (at > 0) {
      show(at, 'back');
      const node = document.getElementById(`err-${steps[at].question.id}`);
      if (node) node.textContent = message;
    } else {
      toast(message, 'error');
    }
    refreshNav();
  }
}

btnNext.addEventListener('click', goNext);
btnBack.addEventListener('click', goBack);

// Phim tat: A/B/C… chon dap an, Enter di tiep — go nhanh khong roi ban phim.
addEventListener('keydown', (event) => {
  const step = steps[index];
  if (!step) return;
  const typing = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);

  if (event.key === 'Enter' && !typing && !btnNext.disabled && !btnNext.hidden) {
    event.preventDefault();
    goNext();
    return;
  }
  if (step.kind !== 'question' || typing) return;

  const type = step.question.type;
  if (type === 'choice' || type === 'checkbox') {
    const at = event.key.toUpperCase().charCodeAt(0) - 65;
    const buttons = step.node.querySelectorAll('.choice');
    if (event.key.length === 1 && at >= 0 && at < buttons.length) {
      event.preventDefault();
      buttons[at].click();
    }
  } else if (type === 'rating' && /^[1-5]$/.test(event.key)) {
    event.preventDefault();
    step.node.querySelectorAll('.star')[Number(event.key) - 1].click();
  }
});
