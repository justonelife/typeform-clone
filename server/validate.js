/**
 * validate.js — kiem tra dinh nghia form (phia builder) va bai nop (phia nguoi dien).
 *
 * Moi ham deu THROW ValidationError khi sai, thay vi tra ve null, de route
 * chi can mot try/catch duy nhat va client luon nhan duoc ly do cu the.
 */

export const QUESTION_TYPES = ['choice', 'checkbox', 'short_text', 'long_text', 'rating'];
export const CHOICE_TYPES = ['choice', 'checkbox'];

export const LIMITS = {
  title: 200,
  description: 1000,
  questionTitle: 300,
  optionLabel: 200,
  shortText: 500,
  longText: 5000,
  maxQuestions: 50,
  maxOptions: 20,
  ratingMax: 5,
};

export class ValidationError extends Error {
  constructor(message, details = null) {
    super(message);
    this.name = 'ValidationError';
    this.status = 400;
    this.details = details;
  }
}

function str(value, { field, max, required = true }) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new ValidationError(`${field} phải là chuỗi`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new ValidationError(`${field} không được để trống`);
  if (trimmed.length > max) throw new ValidationError(`${field} tối đa ${max} ký tự`);
  return trimmed;
}

/** Chuan hoa 1 cau hoi tu payload builder. Giu lai `id` neu la cau da co trong DB. */
export function normalizeQuestion(raw, index) {
  if (!raw || typeof raw !== 'object') {
    throw new ValidationError(`Câu hỏi #${index + 1} không hợp lệ`);
  }
  const label = `Câu hỏi #${index + 1}`;
  const type = String(raw.type || '');
  if (!QUESTION_TYPES.includes(type)) {
    throw new ValidationError(`${label}: loại "${type}" không được hỗ trợ`);
  }

  const question = {
    id: Number.isInteger(raw.id) && raw.id > 0 ? raw.id : null,
    type,
    title: str(raw.title, { field: `${label} — tiêu đề`, max: LIMITS.questionTitle }),
    // MVP: moi cau deu bat buoc. Van giu cot `required` de mo rong sau nay.
    required: raw.required === undefined ? true : Boolean(raw.required),
    options: [],
  };

  if (CHOICE_TYPES.includes(type)) {
    const rawOptions = Array.isArray(raw.options) ? raw.options : [];
    if (rawOptions.length < 2) {
      throw new ValidationError(`${label}: cần ít nhất 2 đáp án`);
    }
    if (rawOptions.length > LIMITS.maxOptions) {
      throw new ValidationError(`${label}: tối đa ${LIMITS.maxOptions} đáp án`);
    }
    question.options = rawOptions.map((opt, i) => {
      const source = typeof opt === 'string' ? { label: opt } : opt || {};
      return {
        id: Number.isInteger(source.id) && source.id > 0 ? source.id : null,
        label: str(source.label, {
          field: `${label} — đáp án #${i + 1}`,
          max: LIMITS.optionLabel,
        }),
      };
    });
  }

  return question;
}

/** Chuan hoa toan bo payload tao/sua form. */
export function normalizeFormInput(raw) {
  const body = raw && typeof raw === 'object' ? raw : {};
  const questions = Array.isArray(body.questions) ? body.questions : [];
  if (questions.length > LIMITS.maxQuestions) {
    throw new ValidationError(`Form tối đa ${LIMITS.maxQuestions} câu hỏi`);
  }
  return {
    title: str(body.title, { field: 'Tiêu đề form', max: LIMITS.title }),
    description: str(body.description, {
      field: 'Mô tả',
      max: LIMITS.description,
      required: false,
    }),
    questions: questions.map(normalizeQuestion),
  };
}

/**
 * Kiem tra bai nop theo dung dinh nghia form.
 * @param {{questions: Array}} form form day du (co questions + options)
 * @param {Array} rawAnswers [{questionId, text?, rating?, optionIds?}]
 * @returns {Array} answers da chuan hoa, thu tu theo questions cua form
 */
export function validateSubmission(form, rawAnswers) {
  if (!Array.isArray(rawAnswers)) {
    throw new ValidationError('Trường "answers" phải là mảng');
  }
  if (!form.questions.length) {
    throw new ValidationError('Form chưa có câu hỏi nào');
  }

  const byQuestion = new Map();
  for (const item of rawAnswers) {
    if (!item || typeof item !== 'object') continue;
    const qid = Number(item.questionId);
    if (!Number.isInteger(qid)) continue;
    byQuestion.set(qid, item);
  }

  const known = new Set(form.questions.map((q) => q.id));
  for (const qid of byQuestion.keys()) {
    if (!known.has(qid)) {
      throw new ValidationError(`Câu hỏi ${qid} không thuộc form này`);
    }
  }

  const result = [];
  for (const question of form.questions) {
    const raw = byQuestion.get(question.id);
    const answered = raw !== undefined;

    if (!answered) {
      if (question.required) {
        throw new ValidationError(`Chưa trả lời: "${question.title}"`, {
          questionId: question.id,
          reason: 'required',
        });
      }
      continue;
    }

    result.push(validateAnswer(question, raw));
  }
  return result;
}

function validateAnswer(question, raw) {
  const base = { questionId: question.id, text: null, number: null, optionIds: [] };
  const missing = () =>
    new ValidationError(`Chưa trả lời: "${question.title}"`, {
      questionId: question.id,
      reason: 'required',
    });

  switch (question.type) {
    case 'short_text':
    case 'long_text': {
      const max = question.type === 'short_text' ? LIMITS.shortText : LIMITS.longText;
      const text = typeof raw.text === 'string' ? raw.text.trim() : '';
      if (!text) {
        if (question.required) throw missing();
        return base;
      }
      if (text.length > max) {
        throw new ValidationError(`"${question.title}": tối đa ${max} ký tự`, {
          questionId: question.id,
          reason: 'too_long',
        });
      }
      return { ...base, text };
    }

    case 'rating': {
      const value = Number(raw.rating ?? raw.number);
      if (!Number.isInteger(value)) {
        if (question.required) throw missing();
        return base;
      }
      if (value < 1 || value > LIMITS.ratingMax) {
        throw new ValidationError(
          `"${question.title}": điểm phải từ 1 đến ${LIMITS.ratingMax}`,
          { questionId: question.id, reason: 'out_of_range' }
        );
      }
      return { ...base, number: value };
    }

    case 'choice':
    case 'checkbox': {
      const valid = new Set(question.options.map((o) => o.id));
      const picked = [];
      const seen = new Set();
      const source = Array.isArray(raw.optionIds)
        ? raw.optionIds
        : raw.optionId !== undefined
          ? [raw.optionId]
          : [];

      for (const value of source) {
        const oid = Number(value);
        if (!Number.isInteger(oid) || !valid.has(oid)) {
          throw new ValidationError(`"${question.title}": đáp án không hợp lệ`, {
            questionId: question.id,
            reason: 'unknown_option',
          });
        }
        if (seen.has(oid)) continue; // client gui trung -> bo qua, khong tinh 2 phieu
        seen.add(oid);
        picked.push(oid);
      }

      if (!picked.length) {
        if (question.required) throw missing();
        return base;
      }
      if (question.type === 'choice' && picked.length > 1) {
        throw new ValidationError(`"${question.title}": chỉ được chọn 1 đáp án`, {
          questionId: question.id,
          reason: 'too_many',
        });
      }
      return { ...base, optionIds: picked };
    }

    default:
      throw new ValidationError(`Loại câu hỏi không hỗ trợ: ${question.type}`);
  }
}
