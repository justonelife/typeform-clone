/**
 * db.js — ket noi SQLite (better-sqlite3) + schema.
 *
 * Vi sao tach rieng: test can mo DB in-memory, server that can mo file tren dia.
 * openDatabase() tra ve mot handle da co san schema, khong giu state toan cuc.
 */

import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS forms (
    id          TEXT PRIMARY KEY,
    owner_key   TEXT NOT NULL,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'draft',   -- draft | published
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_forms_owner ON forms(owner_key, created_at DESC);

  CREATE TABLE IF NOT EXISTS questions (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id  TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    type     TEXT NOT NULL,                      -- choice|checkbox|short_text|long_text|rating
    title    TEXT NOT NULL,
    required INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS idx_questions_form ON questions(form_id, position);

  CREATE TABLE IF NOT EXISTS options (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL,
    label       TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_options_question ON options(question_id, position);

  CREATE TABLE IF NOT EXISTS responses (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id      TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
    submitted_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_responses_form ON responses(form_id, id DESC);

  CREATE TABLE IF NOT EXISTS answers (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    response_id  INTEGER NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
    question_id  INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    text_value   TEXT,
    number_value INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_answers_response ON answers(response_id);
  CREATE INDEX IF NOT EXISTS idx_answers_question ON answers(question_id);

  -- Lua chon cua cau choice/checkbox. Tach bang de GROUP BY dem phieu bang SQL,
  -- thay vi parse JSON trong JS moi lan xem ket qua.
  CREATE TABLE IF NOT EXISTS answer_options (
    answer_id INTEGER NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
    option_id INTEGER NOT NULL REFERENCES options(id) ON DELETE CASCADE,
    PRIMARY KEY (answer_id, option_id)
  );
  CREATE INDEX IF NOT EXISTS idx_answer_options_option ON answer_options(option_id);
`;

/**
 * @param {string} file duong dan file .db, hoac ':memory:' cho test
 */
export function openDatabase(file = ':memory:') {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new Database(file);
  db.exec(SCHEMA);
  return db;
}

export function defaultDataDir() {
  return process.env.FORM_DATA_DIR || path.join(process.cwd(), 'data');
}
