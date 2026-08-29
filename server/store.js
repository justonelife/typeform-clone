/**
 * store.js — moi truy van SQL cua app nam o day.
 *
 * Nhan `db` qua tham so (khong dung singleton) de test co the chay tren
 * database in-memory rieng cho tung file test, khong dam nhau.
 */

import { randomInt } from 'node:crypto';
import { CHOICE_TYPES, ValidationError } from './validate.js';

// Bo chu cai bo qua 0/O/1/I/l — tranh doc nham khi go tay tu tin nhan.
const ID_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
const ID_LENGTH = 6;

export function generateFormId(db) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let id = '';
    for (let i = 0; i < ID_LENGTH; i += 1) id += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
    const clash = db.prepare('SELECT 1 FROM forms WHERE id = ?').get(id);
    if (!clash) return id;
  }
  throw new Error('Không sinh được form id sau 20 lần thử');
}

/* ------------------------------- doc form ------------------------------- */

export function getForm(db, formId) {
  const row = db.prepare('SELECT * FROM forms WHERE id = ?').get(formId);
  if (!row) return null;

  const questions = db
    .prepare('SELECT * FROM questions WHERE form_id = ? ORDER BY position, id')
    .all(formId);

  const optionRows = questions.length
    ? db
        .prepare(
          `SELECT o.* FROM options o
             JOIN questions q ON q.id = o.question_id
            WHERE q.form_id = ?
            ORDER BY o.position, o.id`
        )
        .all(formId)
    : [];

  const optionsByQuestion = new Map();
  for (const opt of optionRows) {
    if (!optionsByQuestion.has(opt.question_id)) optionsByQuestion.set(opt.question_id, []);
    optionsByQuestion.get(opt.question_id).push({ id: opt.id, label: opt.label });
  }

  return {
    id: row.id,
    ownerKey: row.owner_key,
    title: row.title,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    questions: questions.map((q) => ({
      id: q.id,
      type: q.type,
      title: q.title,
      required: !!q.required,
      options: optionsByQuestion.get(q.id) || [],
    })),
  };
}

/** Form da bo `ownerKey` — dung khi tra ve cho nguoi dien form. */
export function publicForm(form) {
  if (!form) return null;
  const { ownerKey, ...rest } = form;
  return rest;
}

export function listForms(db, ownerKey) {
  const rows = db
    .prepare(
      `SELECT f.id, f.title, f.description, f.status, f.created_at, f.updated_at,
              (SELECT COUNT(*) FROM questions q WHERE q.form_id = f.id)  AS question_count,
              (SELECT COUNT(*) FROM responses r WHERE r.form_id = f.id)  AS response_count
         FROM forms f
        WHERE f.owner_key = ?
        ORDER BY f.updated_at DESC`
    )
    .all(ownerKey);

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    questionCount: r.question_count,
    responseCount: r.response_count,
  }));
}

/* ------------------------------ ghi form -------------------------------- */

function insertQuestion(db, formId, question, position) {
  const info = db
    .prepare(
      'INSERT INTO questions (form_id, position, type, title, required) VALUES (?,?,?,?,?)'
    )
    .run(formId, position, question.type, question.title, question.required ? 1 : 0);
  const questionId = Number(info.lastInsertRowid);
  if (CHOICE_TYPES.includes(question.type)) {
    question.options.forEach((opt, i) => {
      db.prepare('INSERT INTO options (question_id, position, label) VALUES (?,?,?)').run(
        questionId,
        i,
        opt.label
      );
    });
  }
  return questionId;
}

export function createForm(db, { ownerKey, title, description, questions }) {
  const now = Date.now();
  const id = generateFormId(db);
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO forms (id, owner_key, title, description, status, created_at, updated_at)
       VALUES (?,?,?,?,'draft',?,?)`
    ).run(id, ownerKey, title, description, now, now);
    questions.forEach((q, i) => insertQuestion(db, id, q, i));
  });
  tx();
  return getForm(db, id);
}

/**
 * Ghi de danh sach cau hoi, nhung GIU nguyen id cua cau da ton tai
 * (payload gui kem `id`). Nho vay sua tieu de cau hoi khong lam mat cau tra loi
 * da thu duoc. Cau bi xoa khoi payload -> xoa that, cascade xoa answers.
 */
export function updateForm(db, formId, { title, description, questions }) {
  const existing = getForm(db, formId);
  if (!existing) return null;

  const existingQuestions = new Map(existing.questions.map((q) => [q.id, q]));
  const now = Date.now();

  const tx = db.transaction(() => {
    db.prepare('UPDATE forms SET title = ?, description = ?, updated_at = ? WHERE id = ?').run(
      title,
      description,
      now,
      formId
    );

    const keptIds = new Set();
    questions.forEach((incoming, position) => {
      const prev = incoming.id ? existingQuestions.get(incoming.id) : null;
      if (!prev) {
        insertQuestion(db, formId, incoming, position);
        return;
      }
      keptIds.add(prev.id);
      db.prepare(
        'UPDATE questions SET position = ?, type = ?, title = ?, required = ? WHERE id = ?'
      ).run(position, incoming.type, incoming.title, incoming.required ? 1 : 0, prev.id);

      // Doi loai cau hoi lam cau tra loi cu vo nghia (vd text -> rating),
      // nen xoa han thay vi de thong ke doc nham du lieu.
      if (prev.type !== incoming.type) {
        db.prepare('DELETE FROM answers WHERE question_id = ?').run(prev.id);
      }

      syncOptions(db, prev, incoming);
    });

    for (const q of existing.questions) {
      if (!keptIds.has(q.id)) db.prepare('DELETE FROM questions WHERE id = ?').run(q.id);
    }
  });
  tx();
  return getForm(db, formId);
}

function syncOptions(db, prevQuestion, incoming) {
  if (!CHOICE_TYPES.includes(incoming.type)) {
    db.prepare('DELETE FROM options WHERE question_id = ?').run(prevQuestion.id);
    return;
  }
  const prevIds = new Set(prevQuestion.options.map((o) => o.id));
  const keptIds = new Set();

  incoming.options.forEach((opt, i) => {
    if (opt.id && prevIds.has(opt.id)) {
      keptIds.add(opt.id);
      db.prepare('UPDATE options SET position = ?, label = ? WHERE id = ?').run(
        i,
        opt.label,
        opt.id
      );
    } else {
      db.prepare('INSERT INTO options (question_id, position, label) VALUES (?,?,?)').run(
        prevQuestion.id,
        i,
        opt.label
      );
    }
  });

  for (const id of prevIds) {
    if (!keptIds.has(id)) db.prepare('DELETE FROM options WHERE id = ?').run(id);
  }
}

export function publishForm(db, formId) {
  const form = getForm(db, formId);
  if (!form) return null;
  if (!form.questions.length) {
    throw new ValidationError('Form cần ít nhất 1 câu hỏi trước khi xuất bản');
  }
  db.prepare("UPDATE forms SET status = 'published', updated_at = ? WHERE id = ?").run(
    Date.now(),
    formId
  );
  return getForm(db, formId);
}

export function deleteForm(db, formId) {
  const info = db.prepare('DELETE FROM forms WHERE id = ?').run(formId);
  return info.changes > 0;
}

/* ------------------------------ tra loi --------------------------------- */

export function insertResponse(db, formId, answers, submittedAt = Date.now()) {
  const tx = db.transaction(() => {
    const info = db
      .prepare('INSERT INTO responses (form_id, submitted_at) VALUES (?,?)')
      .run(formId, submittedAt);
    const responseId = Number(info.lastInsertRowid);

    for (const answer of answers) {
      const ans = db
        .prepare(
          'INSERT INTO answers (response_id, question_id, text_value, number_value) VALUES (?,?,?,?)'
        )
        .run(responseId, answer.questionId, answer.text, answer.number);
      const answerId = Number(ans.lastInsertRowid);
      for (const optionId of answer.optionIds) {
        db.prepare('INSERT INTO answer_options (answer_id, option_id) VALUES (?,?)').run(
          answerId,
          optionId
        );
      }
    }
    return responseId;
  });
  return tx();
}

export function countResponses(db, formId) {
  return db.prepare('SELECT COUNT(*) AS n FROM responses WHERE form_id = ?').get(formId).n;
}

/**
 * Thong ke + bang raw. Percent lay mau so la so nguoi DA tra loi cau do
 * (khong phai tong luot nop), vi cau khong bat buoc co the bi bo trong.
 */
export function getResults(db, formId, { limit = 200, offset = 0 } = {}) {
  const form = getForm(db, formId);
  if (!form) return null;

  const responseCount = countResponses(db, formId);

  const optionCounts = db
    .prepare(
      `SELECT o.id AS option_id, COUNT(ao.answer_id) AS n
         FROM options o
         JOIN questions q ON q.id = o.question_id
         LEFT JOIN answer_options ao ON ao.option_id = o.id
        WHERE q.form_id = ?
        GROUP BY o.id`
    )
    .all(formId);
  const countByOption = new Map(optionCounts.map((r) => [r.option_id, r.n]));

  const answeredCounts = db
    .prepare(
      `SELECT a.question_id, COUNT(DISTINCT a.response_id) AS n
         FROM answers a
         JOIN questions q ON q.id = a.question_id
        WHERE q.form_id = ?
        GROUP BY a.question_id`
    )
    .all(formId);
  const answeredByQuestion = new Map(answeredCounts.map((r) => [r.question_id, r.n]));

  const stats = form.questions.map((question) => {
    const answered = answeredByQuestion.get(question.id) || 0;
    const base = { questionId: question.id, type: question.type, title: question.title, answered };

    if (CHOICE_TYPES.includes(question.type)) {
      return {
        ...base,
        options: question.options.map((opt) => {
          const count = countByOption.get(opt.id) || 0;
          return {
            optionId: opt.id,
            label: opt.label,
            count,
            percent: answered ? Math.round((count / answered) * 1000) / 10 : 0,
          };
        }),
      };
    }

    if (question.type === 'rating') {
      const rows = db
        .prepare(
          `SELECT number_value AS value, COUNT(*) AS n
             FROM answers WHERE question_id = ? AND number_value IS NOT NULL
            GROUP BY number_value`
        )
        .all(question.id);
      const byValue = new Map(rows.map((r) => [r.value, r.n]));
      let sum = 0;
      const distribution = [1, 2, 3, 4, 5].map((value) => {
        const count = byValue.get(value) || 0;
        sum += value * count;
        return {
          value,
          count,
          percent: answered ? Math.round((count / answered) * 1000) / 10 : 0,
        };
      });
      return {
        ...base,
        distribution,
        average: answered ? Math.round((sum / answered) * 100) / 100 : 0,
      };
    }

    const texts = db
      .prepare(
        `SELECT a.text_value AS text, r.submitted_at AS submittedAt
           FROM answers a JOIN responses r ON r.id = a.response_id
          WHERE a.question_id = ? AND a.text_value IS NOT NULL
          ORDER BY r.id DESC LIMIT 200`
      )
      .all(question.id);
    return { ...base, texts };
  });

  return { form: publicForm(form), responseCount, stats, responses: listResponses(db, formId, limit, offset) };
}

export function listResponses(db, formId, limit = 200, offset = 0) {
  const responses = db
    .prepare('SELECT id, submitted_at FROM responses WHERE form_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(formId, limit, offset);
  if (!responses.length) return [];

  const ids = responses.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');

  const answers = db
    .prepare(
      `SELECT a.id, a.response_id, a.question_id, a.text_value, a.number_value
         FROM answers a WHERE a.response_id IN (${placeholders})`
    )
    .all(...ids);

  const answerIds = answers.map((a) => a.id);
  const labelRows = answerIds.length
    ? db
        .prepare(
          `SELECT ao.answer_id, o.label
             FROM answer_options ao JOIN options o ON o.id = ao.option_id
            WHERE ao.answer_id IN (${answerIds.map(() => '?').join(',')})
            ORDER BY o.position, o.id`
        )
        .all(...answerIds)
    : [];
  const labelsByAnswer = new Map();
  for (const row of labelRows) {
    if (!labelsByAnswer.has(row.answer_id)) labelsByAnswer.set(row.answer_id, []);
    labelsByAnswer.get(row.answer_id).push(row.label);
  }

  const byResponse = new Map(responses.map((r) => [r.id, {}]));
  for (const a of answers) {
    byResponse.get(a.response_id)[a.question_id] = {
      text: a.text_value,
      number: a.number_value,
      labels: labelsByAnswer.get(a.id) || [],
    };
  }

  return responses.map((r) => ({
    id: r.id,
    submittedAt: r.submitted_at,
    answers: byResponse.get(r.id),
  }));
}
