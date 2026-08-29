/**
 * app.js — trang quan ly: danh sach form, trinh soan form, trang ket qua.
 *
 * Dinh tuyen bang History API tren 3 duong dan:
 *   /                     danh sach form cua toi
 *   /form/:id/edit        trinh soan + xuat ban
 *   /form/:id/results     thong ke + bang tra loi
 */

import {
  api,
  ApiError,
  el,
  clear,
  toast,
  initTheme,
  QUESTION_TYPES,
  typeLabel,
  formatTime,
  shareUrl,
  copyText,
} from './common.js';

const app = document.getElementById('app');
const topbarTitle = document.getElementById('topbar-title');
const navBack = document.getElementById('nav-back');
const saveState = document.getElementById('save-state');

initTheme(document.getElementById('theme-toggle'));
navBack.addEventListener('click', () => navigate('/'));
addEventListener('popstate', () => route());

function navigate(path, { replace = false } = {}) {
  if (replace) history.replaceState({}, '', path);
  else history.pushState({}, '', path);
  route();
}

function setChrome({ title, back = false, save = '' }) {
  topbarTitle.textContent = title;
  document.title = `${title} — Formly`;
  navBack.hidden = !back;
  setSaveState(save);
}

function setSaveState(text, state = 'idle') {
  saveState.textContent = text;
  saveState.dataset.state = state;
}

function showError(err, fallback = 'Có lỗi xảy ra') {
  const message = err instanceof ApiError ? err.message : fallback;
  clear(app).append(
    el('div', { class: 'empty' }, [
      el('h2', { text: 'Không mở được trang' }),
      el('p', { text: message }),
      el('p', { class: 'faint', text: 'Form có thể đã bị xoá, hoặc không thuộc trình duyệt này.' }),
      el('div', { style: 'margin-top: var(--s-5)' }, [
        el('button', { class: 'btn btn--primary', onclick: () => navigate('/') }, 'Về trang chủ'),
      ]),
    ])
  );
}

const ROUTES = [
  [/^\/$/, renderHome],
  [/^\/form\/([A-Za-z0-9]+)\/edit\/?$/, renderBuilder],
  [/^\/form\/([A-Za-z0-9]+)\/results\/?$/, renderResults],
];

function route() {
  const path = location.pathname;
  for (const [pattern, view] of ROUTES) {
    const match = path.match(pattern);
    if (match) {
      view(match[1]).catch((err) => showError(err));
      return;
    }
  }
  navigate('/', { replace: true });
}

/* ============================== TRANG CHU =============================== */

async function renderHome() {
  setChrome({ title: 'Formly' });
  const { forms } = await api('GET', '/api/forms', { auth: true });

  const list = forms.length
    ? el(
        'div',
        { class: 'card-list' },
        forms.map(formCard)
      )
    : el('div', { class: 'empty' }, [
        el('h2', { text: 'Chưa có form nào' }),
        el('p', { text: 'Tạo form đầu tiên và gửi link cho bạn bè trong 1 phút.' }),
      ]);

  clear(app).append(
    el('section', { class: 'hero' }, [
      el('h1', { text: 'Hỏi một câu mỗi màn hình.' }),
      el('p', {
        text: 'Soạn form, xuất bản, gửi link. Câu trả lời chảy về đây kèm biểu đồ — không cần tài khoản.',
      }),
      el(
        'button',
        { class: 'btn btn--primary', onclick: createForm },
        '+ Tạo form mới'
      ),
    ]),
    el('section', {}, [
      el('div', { class: 'section-head' }, [
        el('h2', { text: 'Form của tôi' }),
        el('span', { class: 'faint', text: `${forms.length} form` }),
      ]),
      list,
    ]),
    el('p', {
      class: 'faint',
      style: 'margin-top: var(--s-6); max-width: var(--measure)',
      text: 'Form được gắn với trình duyệt này qua một khoá lưu trong localStorage. Xoá dữ liệu trình duyệt là mất quyền quản lý form.',
    })
  );
}

function formCard(form) {
  const isLive = form.status === 'published';
  return el('article', { class: 'card' }, [
    el('div', { class: 'card__head' }, [
      el('h3', { class: 'card__title', text: form.title }),
      el('span', {
        class: `badge ${isLive ? 'badge--live' : 'badge--draft'}`,
        text: isLive ? 'Đang chạy' : 'Nháp',
      }),
    ]),
    form.description ? el('p', { class: 'muted', text: form.description }) : null,
    el('div', { class: 'card__meta' }, [
      el('span', {}, [el('strong', { text: String(form.questionCount) }), ' câu hỏi']),
      el('span', {}, [el('strong', { text: String(form.responseCount) }), ' lượt trả lời']),
      el('span', { class: 'faint', text: formatTime(form.updatedAt) }),
    ]),
    el('div', { class: 'card__actions' }, [
      el(
        'button',
        {
          class: 'btn btn--ghost btn--sm',
          onclick: () => navigate(`/form/${form.id}/edit`),
        },
        'Sửa'
      ),
      el(
        'button',
        {
          class: 'btn btn--ghost btn--sm',
          onclick: () => navigate(`/form/${form.id}/results`),
        },
        `Kết quả${form.responseCount ? ` (${form.responseCount})` : ''}`
      ),
      isLive
        ? el(
            'button',
            {
              class: 'btn btn--quiet btn--sm',
              onclick: async () => {
                const ok = await copyText(shareUrl(form.id));
                toast(ok ? 'Đã sao chép link' : shareUrl(form.id), ok ? 'info' : 'error');
              },
            },
            'Copy link'
          )
        : null,
      el(
        'button',
        {
          class: 'btn btn--danger btn--sm',
          onclick: async () => {
            if (!confirm(`Xoá "${form.title}" và toàn bộ câu trả lời?`)) return;
            await api('DELETE', `/api/forms/${form.id}`, { auth: true });
            toast('Đã xoá form');
            renderHome();
          },
        },
        'Xoá'
      ),
    ]),
  ]);
}

async function createForm() {
  const created = await api('POST', '/api/forms', {
    auth: true,
    body: {
      title: 'Form chưa có tiêu đề',
      description: '',
      questions: [{ type: 'short_text', title: 'Câu hỏi đầu tiên của bạn là gì?' }],
    },
  });
  navigate(`/form/${created.form.id}/edit`);
}

/* ============================ TRINH SOAN FORM =========================== */

async function renderBuilder(formId) {
  const { form } = await api('GET', `/api/forms/${formId}`, { auth: true });
  setChrome({ title: form.title || 'Form', back: true, save: 'Đã lưu' });

  // Ban nhap cuc bo: go phim sua o day truoc, dinh ky day len server.
  const draft = {
    title: form.title,
    description: form.description,
    questions: form.questions.map((q) => ({
      id: q.id,
      type: q.type,
      title: q.title,
      options: q.options.map((o) => ({ id: o.id, label: o.label })),
    })),
  };
  let status = form.status;

  let saveTimer = null;
  let pending = false;
  let inFlight = Promise.resolve();

  /** Luu co tri hoan: go phim khong ban server moi ky tu. */
  function scheduleSave() {
    pending = true;
    setSaveState('Đang lưu…', 'saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 700);
  }

  function save() {
    if (!pending) return inFlight;
    pending = false;
    // Noi duoi: hai lan luu khong bao gio chay chong len nhau, nho vay
    // id do server cap luon duoc gan truoc khi request sau gui di.
    inFlight = inFlight.then(pushDraft, pushDraft);
    return inFlight;
  }

  async function pushDraft() {
    // Giu tham chieu toi chinh cac object da gui: nguoi dung co the them/xoa
    // cau hoi trong luc cho mang, gan id theo vi tri cua mang hien tai se lech.
    const sent = draft.questions.slice();
    try {
      const res = await api('PUT', `/api/forms/${formId}`, {
        auth: true,
        body: { title: draft.title, description: draft.description, questions: sent },
      });
      sent.forEach((question, i) => {
        const saved = res.form.questions[i];
        if (!saved) return;
        question.id = saved.id;
        question.options.forEach((option, j) => {
          if (saved.options[j]) option.id = saved.options[j].id;
        });
      });
      topbarTitle.textContent = draft.title;
      setSaveState(pending ? 'Đang lưu…' : 'Đã lưu', pending ? 'saving' : 'idle');
    } catch (err) {
      setSaveState(err instanceof ApiError ? err.message : 'Lưu thất bại', 'error');
    }
  }

  // Roi trang khi con thay doi chua day len -> day not.
  addEventListener('pagehide', save, { once: true });

  const questionList = el('div', { class: 'q-list' });
  const publishArea = el('div', { style: 'margin-top: var(--s-6)' });

  function renderQuestions() {
    clear(questionList);
    draft.questions.forEach((question, index) => {
      questionList.append(questionCard(question, index));
    });
    if (!draft.questions.length) {
      questionList.append(
        el('div', { class: 'empty' }, [el('p', { text: 'Form chưa có câu hỏi nào.' })])
      );
    }
  }

  function questionCard(question, index) {
    const card = el('article', { class: 'q-card' });

    const move = (delta) => {
      const to = index + delta;
      if (to < 0 || to >= draft.questions.length) return;
      const [moved] = draft.questions.splice(index, 1);
      draft.questions.splice(to, 0, moved);
      renderQuestions();
      scheduleSave();
    };

    card.append(
      el('div', { class: 'q-card__top' }, [
        el('span', { class: 'q-card__index', text: String(index + 1) }),
        el('span', { class: 'faint', text: typeLabel(question.type) }),
        el('span', { class: 'q-card__spacer' }),
        el(
          'button',
          {
            class: 'btn btn--icon btn--quiet',
            'aria-label': 'Chuyển lên trên',
            disabled: index === 0,
            onclick: () => move(-1),
          },
          '↑'
        ),
        el(
          'button',
          {
            class: 'btn btn--icon btn--quiet',
            'aria-label': 'Chuyển xuống dưới',
            disabled: index === draft.questions.length - 1,
            onclick: () => move(1),
          },
          '↓'
        ),
        el(
          'button',
          {
            class: 'btn btn--icon btn--danger',
            'aria-label': 'Xoá câu hỏi',
            onclick: () => {
              draft.questions.splice(index, 1);
              renderQuestions();
              scheduleSave();
            },
          },
          '🗑'
        ),
      ]),

      el(
        'div',
        { class: 'type-picker', role: 'group', 'aria-label': 'Loại câu hỏi' },
        QUESTION_TYPES.map((type) =>
          el(
            'button',
            {
              class: 'type-chip',
              type: 'button',
              'aria-pressed': String(question.type === type.value),
              onclick: () => {
                if (question.type === type.value) return;
                question.type = type.value;
                if ((type.value === 'choice' || type.value === 'checkbox') && question.options.length < 2) {
                  question.options = [{ id: null, label: 'Đáp án 1' }, { id: null, label: 'Đáp án 2' }];
                }
                renderQuestions();
                scheduleSave();
              },
            },
            `${type.icon} ${type.label}`
          )
        )
      ),

      el('input', {
        class: 'field',
        value: question.title,
        placeholder: 'Nhập câu hỏi…',
        'aria-label': `Nội dung câu hỏi ${index + 1}`,
        maxlength: '300',
        oninput: (event) => {
          question.title = event.target.value;
          scheduleSave();
        },
      })
    );

    if (question.type === 'choice' || question.type === 'checkbox') {
      card.append(optionsEditor(question, index));
    } else if (question.type === 'rating') {
      card.append(
        el('p', { class: 'faint', style: 'margin-top: var(--s-3)', text: '★★★★★ — người trả lời chấm 1 đến 5 sao.' })
      );
    } else {
      card.append(
        el('p', {
          class: 'faint',
          style: 'margin-top: var(--s-3)',
          text:
            question.type === 'short_text'
              ? 'Người trả lời nhập một dòng (tối đa 500 ký tự).'
              : 'Người trả lời nhập nhiều dòng (tối đa 5000 ký tự).',
        })
      );
    }

    return card;
  }

  function optionsEditor(question, questionIndex) {
    const wrap = el('div', { style: 'margin-top: var(--s-3)' });
    const markerClass = question.type === 'choice' ? 'opt-row__marker--radio' : 'opt-row__marker--check';

    question.options.forEach((option, i) => {
      wrap.append(
        el('div', { class: 'opt-row' }, [
          el('span', { class: `opt-row__marker ${markerClass}`, 'aria-hidden': 'true' }),
          el('input', {
            class: 'field',
            value: option.label,
            placeholder: `Đáp án ${i + 1}`,
            'aria-label': `Đáp án ${i + 1} của câu ${questionIndex + 1}`,
            maxlength: '200',
            oninput: (event) => {
              option.label = event.target.value;
              scheduleSave();
            },
          }),
          el(
            'button',
            {
              class: 'btn btn--icon btn--quiet',
              'aria-label': `Xoá đáp án ${i + 1}`,
              // Duoi 2 dap an thi server tu choi luu -> chan ngay o giao dien.
              disabled: question.options.length <= 2,
              onclick: () => {
                question.options.splice(i, 1);
                renderQuestions();
                scheduleSave();
              },
            },
            '✕'
          ),
        ])
      );
    });

    wrap.append(
      el(
        'button',
        {
          class: 'btn btn--quiet btn--sm',
          disabled: question.options.length >= 20,
          onclick: () => {
            question.options.push({ id: null, label: `Đáp án ${question.options.length + 1}` });
            renderQuestions();
            scheduleSave();
            // Con tro nhay thang vao o vua them, khong bat nguoi dung bam lai.
            const inputs = questionList.children[questionIndex].querySelectorAll('.opt-row .field');
            inputs[inputs.length - 1]?.focus();
          },
        },
        '+ Thêm đáp án'
      )
    );

    return wrap;
  }

  function renderPublish() {
    clear(publishArea);
    if (status === 'published') {
      const url = shareUrl(formId);
      publishArea.append(
        el('div', { class: 'section-head' }, [
          el('h2', { text: 'Link chia sẻ' }),
          el('span', { class: 'badge badge--live', text: 'Đang chạy' }),
        ]),
        el('div', { class: 'share-box' }, [
          el('code', { text: url }),
          el(
            'button',
            {
              class: 'btn btn--ghost btn--sm',
              onclick: async () => {
                const ok = await copyText(url);
                toast(ok ? 'Đã sao chép link' : 'Không copy được, hãy chọn thủ công', ok ? 'info' : 'error');
              },
            },
            'Copy'
          ),
        ]),
        el('div', { class: 'card__actions', style: 'margin-top: var(--s-4)' }, [
          el('a', { class: 'btn btn--ghost btn--sm', href: url, target: '_blank', rel: 'noopener' }, 'Mở thử'),
          el(
            'button',
            { class: 'btn btn--ghost btn--sm', onclick: () => navigate(`/form/${formId}/results`) },
            'Xem kết quả'
          ),
        ]),
        el('p', {
          class: 'faint',
          style: 'margin-top: var(--s-3)',
          text: 'Sửa tiếp vẫn được — thay đổi có hiệu lực ngay trên link đang chạy.',
        })
      );
      return;
    }

    publishArea.append(
      el(
        'button',
        {
          class: 'btn btn--primary',
          onclick: async () => {
            await save();
            try {
              const res = await api('POST', `/api/forms/${formId}/publish`, { auth: true });
              status = res.form.status;
              renderPublish();
              toast('Đã xuất bản — link sẵn sàng chia sẻ');
            } catch (err) {
              toast(err instanceof ApiError ? err.message : 'Xuất bản thất bại', 'error');
            }
          },
        },
        'Xuất bản & lấy link'
      ),
      el('p', {
        class: 'faint',
        style: 'margin-top: var(--s-3)',
        text: 'Form chỉ nhận câu trả lời sau khi xuất bản.',
      })
    );
  }

  clear(app).append(
    el('section', { class: 'builder__meta' }, [
      el('input', {
        class: 'field field--bare',
        value: draft.title,
        placeholder: 'Tiêu đề form',
        'aria-label': 'Tiêu đề form',
        maxlength: '200',
        oninput: (event) => {
          draft.title = event.target.value;
          scheduleSave();
        },
      }),
      el('textarea', {
        class: 'field',
        placeholder: 'Mô tả ngắn (không bắt buộc)',
        'aria-label': 'Mô tả form',
        maxlength: '1000',
        style: 'margin-top: var(--s-2); min-height: 72px',
        oninput: (event) => {
          draft.description = event.target.value;
          scheduleSave();
        },
        text: draft.description,
      }),
    ]),
    el('div', { class: 'section-head' }, [el('h2', { text: 'Câu hỏi' })]),
    questionList,
    el(
      'button',
      {
        class: 'btn btn--ghost',
        style: 'margin-top: var(--s-4)',
        disabled: draft.questions.length >= 50,
        onclick: () => {
          draft.questions.push({ id: null, type: 'short_text', title: '', options: [] });
          renderQuestions();
          scheduleSave();
          const cards = questionList.querySelectorAll('.q-card');
          cards[cards.length - 1]?.querySelector('.field')?.focus();
        },
      },
      '+ Thêm câu hỏi'
    ),
    publishArea
  );

  renderQuestions();
  renderPublish();
}

/* ============================= TRANG KET QUA ============================ */

async function renderResults(formId) {
  const data = await api('GET', `/api/forms/${formId}/results`, { auth: true });
  const { form, responseCount, stats, responses } = data;
  setChrome({ title: `Kết quả — ${form.title}`, back: true });

  const body = el('div');

  body.append(
    el('div', { class: 'kpi-row' }, [
      kpi(String(responseCount), 'lượt trả lời'),
      kpi(String(form.questions.length), 'câu hỏi'),
      kpi(form.status === 'published' ? 'Đang chạy' : 'Nháp', 'trạng thái'),
    ])
  );

  if (!responseCount) {
    body.append(
      el('div', { class: 'empty' }, [
        el('h2', { text: 'Chưa có ai trả lời' }),
        el('p', {
          text:
            form.status === 'published'
              ? 'Gửi link cho người cần hỏi, số liệu sẽ hiện ở đây.'
              : 'Form chưa xuất bản nên chưa nhận được câu trả lời.',
        }),
        form.status === 'published'
          ? el(
              'div',
              { style: 'margin-top: var(--s-5)' },
              el(
                'button',
                {
                  class: 'btn btn--primary',
                  onclick: async () => {
                    const ok = await copyText(shareUrl(formId));
                    toast(ok ? 'Đã sao chép link' : shareUrl(formId), ok ? 'info' : 'error');
                  },
                },
                'Copy link chia sẻ'
              )
            )
          : el(
              'div',
              { style: 'margin-top: var(--s-5)' },
              el(
                'button',
                { class: 'btn btn--primary', onclick: () => navigate(`/form/${formId}/edit`) },
                'Mở trình soạn để xuất bản'
              )
            ),
      ])
    );
    clear(app).append(body);
    return;
  }

  body.append(el('div', { class: 'section-head' }, [el('h2', { text: 'Tổng quan' })]));
  stats.forEach((stat, index) => body.append(statCard(stat, index)));

  body.append(
    el('div', { class: 'section-head', style: 'margin-top: var(--s-6)' }, [
      el('h2', { text: 'Từng lượt trả lời' }),
      el('span', { class: 'faint', text: `${responses.length} dòng` }),
    ]),
    rawTable(form, responses)
  );

  clear(app).append(body);
}

function kpi(value, label) {
  return el('div', { class: 'kpi' }, [
    el('div', { class: 'kpi__value', text: value }),
    el('div', { class: 'kpi__label', text: label }),
  ]);
}

function statCard(stat, index) {
  const card = el('section', { class: 'stat' }, [
    el('h3', { class: 'stat__title', text: `${index + 1}. ${stat.title}` }),
    el('p', {
      class: 'stat__sub',
      text: `${typeLabel(stat.type)} · ${stat.answered} người trả lời`,
    }),
  ]);

  if (stat.type === 'choice' || stat.type === 'checkbox') {
    if (stat.type === 'checkbox') {
      card.append(
        el('p', {
          class: 'faint',
          style: 'margin-top: calc(var(--s-3) * -1); margin-bottom: var(--s-4)',
          text: 'Chọn nhiều đáp án nên tổng phần trăm có thể vượt 100%.',
        })
      );
    }
    stat.options.forEach((option) => {
      card.append(bar(option.label, option.count, option.percent));
    });
    return card;
  }

  if (stat.type === 'rating') {
    card.append(
      el('div', { class: 'kpi__value', style: 'margin-bottom: var(--s-4)', text: `${stat.average} ★` })
    );
    stat.distribution.forEach((item) => {
      card.append(bar('★'.repeat(item.value), item.count, item.percent));
    });
    return card;
  }

  if (!stat.texts.length) {
    card.append(el('p', { class: 'faint', text: 'Chưa có câu trả lời nào.' }));
    return card;
  }

  card.append(
    el(
      'div',
      { class: 'text-answers' },
      stat.texts.map((item) =>
        el('div', { class: 'text-answer' }, [
          el('div', { text: item.text }),
          el('div', { class: 'faint', text: formatTime(item.submittedAt) }),
        ])
      )
    )
  );
  return card;
}

/** Cot ngang + nhan ngay tren cot: doc duoc ca khi in den trang hoac mu mau. */
function bar(label, count, percent) {
  return el('div', { class: 'bar' }, [
    el('div', { class: 'bar__label' }, [
      el('span', { text: label }),
      el('span', { class: 'bar__num', text: `${count} · ${percent}%` }),
    ]),
    el('div', { class: 'bar__track' }, [
      el('div', {
        class: `bar__fill${count === 0 ? ' bar__fill--zero' : ''}`,
        style: `width: ${Math.max(percent, count ? 2 : 0)}%`,
      }),
    ]),
  ]);
}

function rawTable(form, responses) {
  const head = el('tr', {}, [
    el('th', { text: 'Thời gian' }),
    ...form.questions.map((q, i) => el('th', { text: `${i + 1}. ${q.title}` })),
  ]);

  const rows = responses.map((response) =>
    el('tr', {}, [
      el('td', { class: 'faint', text: formatTime(response.submittedAt) }),
      ...form.questions.map((q) => el('td', { text: answerText(response.answers[q.id]) })),
    ])
  );

  return el('div', { class: 'table-wrap' }, [
    el('table', { class: 'raw' }, [el('thead', {}, head), el('tbody', {}, rows)]),
  ]);
}

function answerText(answer) {
  if (!answer) return '—';
  if (answer.labels?.length) return answer.labels.join(', ');
  if (answer.number !== null && answer.number !== undefined) return `${answer.number} ★`;
  return answer.text || '—';
}

route();
