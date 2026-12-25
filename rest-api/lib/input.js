// Turns request parameters into clean values, or throws a 400 that says how to fix the request.
import { METHODS, plain } from './gematria.js';
import { BOOKS, findBook, nameKey } from './books.js';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const bad = (code, message) => new ApiError(400, code, message);

export const SECTIONS = ['torah', 'neviim', 'ketuvim'];
export const UNITS = { word: 1, pair: 2, triple: 3, verse: 0 };
const MAX_TEXT = 500;

export function hebrew(raw, name = 'q') {
  if (raw === undefined || !raw.trim()) throw bad('missing_parameter', `Parameter "${name}" is required and cannot be empty.`);
  if (raw.length > MAX_TEXT) throw bad('too_long', `Parameter "${name}" is limited to ${MAX_TEXT} characters.`);
  const text = plain(raw);
  if (!text) throw bad('not_hebrew', `Parameter "${name}" contains no Hebrew letters.`);
  const other = text.match(/[^א-ת ]/u);
  if (other) {
    throw bad('not_hebrew', `Parameter "${name}" must be written in Hebrew letters only; found "${other[0]}". Transliterate it first, for example Moshe -> משה.`);
  }
  return text;
}

/** A number, a Hebrew word, or a name. */
export function numberOrHebrew(raw) {
  const s = (raw ?? '').trim();
  if (/^\d+$/.test(s) || /^\d{1,3}(,\d{3})+$/.test(s)) {
    const number = Number(s.replace(/,/g, ''));
    if (number < 1) throw bad('bad_number', 'The number must be at least 1.');
    if (number > 1_000_000) throw bad('bad_number', 'The number is too large; no verse in Tanach comes close to 1,000,000.');
    return { number };
  }
  if (/^[-+]?[\d.,]+$/.test(s)) throw bad('bad_number', `"${s.slice(0, 40)}" is not a positive whole number.`);
  return { text: hebrew(raw) };
}

export function integer(raw, name, { min, max, fallback }) {
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw) || +raw < min || +raw > max) throw bad('bad_parameter', `Parameter "${name}" must be a whole number from ${min} to ${max}.`);
  return Number(raw);
}

export function choice(raw, name, options, fallback) {
  if (raw === undefined) return fallback;
  const v = raw.trim().toLowerCase();
  if (!options.includes(v)) throw bad('bad_parameter', `Parameter "${name}" must be one of: ${options.join(', ')}.`);
  return v;
}

export const method = (raw) => choice(raw, 'method', Object.keys(METHODS), 'standard');

export function book(raw) {
  if (raw === undefined) return undefined;
  const found = findBook(raw);
  if (!found) throw bad('unknown_book', `Unknown book "${raw.slice(0, 40)}". Use one of: ${BOOKS.map((b) => b.name).join(', ')}.`);
  return found;
}

// Spellings vary (Vayeitzei, Vayetze, Vayetzei), so compare a reduced form of the name.
const soundKey = (s) => nameKey(s).replace(/tz|ts/g, 'z').replace(/ch|kh/g, 'h').replace(/ei|ai|ey/g, 'e')
  .replace(/th|s(?!h)/g, 't').replace(/h$/, '').replace(/(.)\1/g, '$1');

export function parsha(raw, all) {
  if (raw === undefined) return undefined;
  const wanted = raw.replace(/^\s*(parsh?as?h?t?|פרשת)\s+/i, '');
  const key = nameKey(wanted);
  const found = all.find((p) => nameKey(p.name) === key || nameKey(p.hebrew) === key)
    ?? all.find((p) => soundKey(p.name) === soundKey(wanted));
  if (!found || !key) throw bad('unknown_parsha', `Unknown parsha "${raw.slice(0, 40)}". Use one of: ${all.map((p) => p.name).join(', ')}.`);
  return found;
}

const NUMERAL = Object.fromEntries([...'אבגדהוזחט'].map((c, i) => [c, i + 1])
  .concat([...'יכלמנסעפצ'].map((c, i) => [c, (i + 1) * 10]), [['ק', 100]]));
const numeral = (s) => (/^\d+$/.test(s) ? Number(s) : [...s].reduce((sum, c) => sum + (NUMERAL[c] ?? NaN), 0));

/** "Genesis 1:1", "Gen 1.1", "בראשית א:א" */
export function reference(raw) {
  if (!raw?.trim()) throw bad('missing_parameter', 'Parameter "ref" is required, for example ref=Genesis 1:1.');
  const m = raw.trim().slice(0, 100).replace(/[׳״'"]/g, '').match(/^(.+?)[\s.,]+(\d+|[א-ק]+)[\s:.,]+(\d+|[א-ק]+)$/);
  const chapter = m && numeral(m[2]);
  const verse = m && numeral(m[3]);
  if (!m || !chapter || !verse) throw bad('bad_reference', `Could not read the reference "${raw.slice(0, 40)}". Use book chapter:verse, for example Genesis 1:1.`);
  return { book: book(m[1]), chapter, verse };
}
