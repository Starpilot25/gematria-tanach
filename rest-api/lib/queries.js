// Every question the API can answer. Each function takes the database and the raw query parameters.
import { BOOKS } from './books.js';
import { METHODS, allValues, letterBreakdown, plain, toHebrewNumeral, toRegular, value } from './gematria.js';
import * as input from './input.js';

const UNIT_NAMES = Object.fromEntries(Object.entries(input.UNITS).map(([name, n]) => [n, name]));
const round = (n) => Math.round(n * 10) / 10;

function source(row) {
  const b = BOOKS[row.book_id - 1];
  return {
    book: b.name, book_hebrew: b.hebrew, chapter: row.chapter, verse: row.verse,
    ref: `${b.name} ${row.chapter}:${row.verse}`,
    url: `https://www.sefaria.org/${b.name.replace(/ /g, '_')}.${row.chapter}.${row.verse}`,
  };
}

const parshiyot = (db) => db.all('SELECT id, name, hebrew FROM parshiyot ORDER BY id');

/** Shared book / section / parsha filters. Columns are qualified with u (any table with book_id, chapter, verse). */
function scope(db, params) {
  const where = [];
  const args = [];
  const label = {};
  const book = input.book(params.book);
  const section = input.choice(params.section, 'section', input.SECTIONS);
  const parsha = input.parsha(params.parsha, parshiyot(db));
  if (book) { where.push('u.book_id = ?'); args.push(book.id); label.book = book.name; }
  if (section) {
    const ids = BOOKS.filter((b) => b.section === section).map((b) => b.id);
    where.push('u.book_id BETWEEN ? AND ?');
    args.push(ids[0], ids.at(-1));
    label.section = section;
  }
  if (parsha) {
    where.push('(u.book_id, u.chapter, u.verse) IN (SELECT book_id, chapter, verse FROM verses WHERE parsha_id = ?)');
    args.push(parsha.id);
    label.parsha = parsha.name;
  }
  return { sql: where.map((w) => ` AND ${w}`).join(''), args, label };
}

// ---- ranking -------------------------------------------------------------------

/**
 * The ranking rule (see README):
 *   40  complete: a single word, a whole verse, or a sequence the cantillation marks as a phrase
 *   30  frequency: 6 points per doubling of occurrences, at most 30
 *   20  form: word or verse 20, pair 14, triple 8
 *   10  clean start: the first word has no prefix (and, the, in, to ...)
 *   10  same number of words as the query
 */
function score(row, queryWords) {
  return round(
    (row.phrase ? 40 : 0)
    + Math.min(30, 6 * Math.log2(row.occurrences))
    + { 0: 20, 1: 20, 2: 14, 3: 8 }[row.words]
    + (row.bare ? 10 : 0)
    + (queryWords && row.words === queryWords ? 10 : 0),
  );
}

function rankedMatches(db, target, { method = 'standard', unit, kolel = false, limit = 20, exclude = '', where = { sql: '', args: [] } }) {
  const targets = kolel ? [target, target - 1, target + 1].filter((n) => n > 0) : [target];
  const queryWords = exclude ? exclude.split(' ').length : 0;
  // Identical texts are one match. A bare column next to MIN() comes from the row holding the minimum, so the source is the first occurrence.
  const rows = targets.flatMap((v) => db.all(
    `SELECT MIN(u.id) AS id, u.text, MIN(u.words) AS words, COUNT(*) AS occurrences, MAX(u.phrase) AS phrase, MAX(u.bare) AS bare
     FROM units u WHERE u.${method} = ? ${unit === undefined ? '' : 'AND u.words = ?'} ${where.sql} GROUP BY u.text`,
    v, ...(unit === undefined ? [] : [input.UNITS[unit]]), ...where.args,
  ).map((r) => ({ ...r, value: v })));
  const ranked = rows.filter((r) => r.text !== exclude)
    .map((r) => ({ ...r, score: score(r, queryWords) }))
    .sort((a, b) => Math.abs(a.value - target) - Math.abs(b.value - target) || b.score - a.score || a.id - b.id);
  const matches = ranked.slice(0, limit).map((r, i) => {
    const at = db.all('SELECT book_id, chapter, verse FROM units WHERE id = ?', r.id)[0];
    return {
      rank: i + 1, text: r.text, gematria: r.value, unit: UNIT_NAMES[r.words],
      source: source(at), occurrences: r.occurrences, score: r.score,
    };
  });
  return { total: ranked.length, matches };
}

function nearestValues(db, target, method) {
  const below = db.all(`SELECT MAX(${method}) AS v FROM units WHERE ${method} < ?`, target)[0].v;
  const above = db.all(`SELECT MIN(${method}) AS v FROM units WHERE ${method} > ?`, target)[0].v;
  return [below, above].filter((v) => v !== null);
}

/** Verses containing the exact words, as whole words. */
function occurrences(db, text, where, limit) {
  const rows = db.all(
    `SELECT u.* FROM verses u WHERE instr(' ' || u.text || ' ', ?) > 0 ${where.sql} ORDER BY u.id`, ` ${text} `, ...where.args);
  return {
    total: rows.length,
    list: rows.slice(0, limit).map((r) => ({ source: source(r), verse_text: r.pointed })),
  };
}

// ---- endpoints -------------------------------------------------------------------

export function lookup(db, params) {
  const q = input.numberOrHebrew(params.q);
  const method = input.method(params.method);
  const unit = input.choice(params.unit, 'unit', Object.keys(input.UNITS));
  const kolel = input.choice(params.kolel, 'kolel', ['true', 'false'], 'false') === 'true';
  const limit = input.integer(params.limit, 'limit', { min: 1, max: 100, fallback: 20 });
  const where = scope(db, params);
  const gematria = q.number ?? value(q.text, method);
  const { total, matches } = rankedMatches(db, gematria, { method, unit, kolel, limit, exclude: q.text, where });
  const result = {
    query: q.number ?? q.text,
    query_type: q.number ? 'number' : 'text',
    gematria,
    method,
    filters: { ...where.label, ...(unit && { unit }), ...(kolel && { kolel }) },
  };
  if (q.text) {
    const own = occurrences(db, q.text, where, 1);
    result.query_in_tanach = { verses: own.total, first: own.list[0]?.source ?? null };
  }
  result.total_matches = total;
  result.matches = matches;
  if (!total) result.nearest_values = nearestValues(db, gematria, method);
  return result;
}

export function calculate(db, params) {
  const q = input.numberOrHebrew(params.q);
  if (q.number) return { query: q.number, query_type: 'number', hebrew_numeral: toHebrewNumeral(q.number) };
  const values = allValues(q.text);
  return {
    query: q.text,
    query_type: 'text',
    gematria: values.standard,
    values,
    hebrew_numeral: toHebrewNumeral(values.standard),
    words: q.text.split(' ').map((word) => ({ word, gematria: value(word), letters: letterBreakdown(word) })),
  };
}

export function compare(db, params, lists) {
  const raw = lists.text;
  if (raw.length < 2 || raw.length > 6) throw input.bad('bad_parameter', 'Give between 2 and 6 "text" parameters, for example text=יין&text=סוד.');
  const items = raw.map((t) => {
    const text = input.hebrew(t, 'text');
    return { text, values: allValues(text) };
  });
  const pairs = [];
  items.forEach((a, i) => items.slice(i + 1).forEach((b) => {
    const difference = Math.abs(a.values.standard - b.values.standard);
    pairs.push({
      a: a.text, b: b.text,
      equal_in: Object.keys(METHODS).filter((m) => a.values[m] === b.values[m]),
      equal_with_kolel: difference === 1,
      same_letters: letters(a.text) === letters(b.text),
      difference,
      difference_matches: difference ? brief(db, difference) : [],
    });
  }));
  const sum = items.reduce((n, i) => n + i.values.standard, 0);
  return { items, pairs, sum: { gematria: sum, matches: brief(db, sum) } };
}
const letters = (t) => [...toRegular(t).replace(/ /g, '')].sort().join('');
const brief = (db, n) => rankedMatches(db, n, { limit: 5 }).matches.map((m) => ({ text: m.text, gematria: m.gematria, source: m.source }));

export function verse(db, params) {
  const ref = input.reference(params.ref);
  const row = db.all('SELECT * FROM verses WHERE book_id = ? AND chapter = ? AND verse = ?', ref.book.id, ref.chapter, ref.verse)[0];
  if (!row) {
    const last = db.all('SELECT MAX(chapter) AS chapters, MAX(CASE WHEN chapter = ? THEN verse END) AS verses FROM verses WHERE book_id = ?', ref.chapter, ref.book.id)[0];
    throw new input.ApiError(404, 'verse_not_found', last.verses
      ? `${ref.book.name} ${ref.chapter} has ${last.verses} verses.`
      : `${ref.book.name} has ${last.chapters} chapters.`);
  }
  const values = allValues(row.text);
  const equal = rankedMatches(db, values.standard, { limit: 10, exclude: row.text });
  return {
    source: source(row),
    parsha: row.parsha_id ? parshiyot(db)[row.parsha_id - 1].name : null,
    text: row.text,
    pointed: row.pointed,
    gematria: values.standard,
    values,
    word_count: row.text.split(' ').length,
    letter_count: row.text.replace(/ /g, '').length,
    words: row.text.split(' ').map((word) => ({ word, gematria: value(word) })),
    equal_matches: equal.matches,
  };
}

export function search(db, params) {
  const text = input.hebrew(params.q);
  const limit = input.integer(params.limit, 'limit', { min: 1, max: 100, fallback: 20 });
  const where = scope(db, params);
  const { total, list } = occurrences(db, text, where, limit);
  return { query: text, gematria: value(text), filters: where.label, total_verses: total, verses: list };
}

export function acrostic(db, params) {
  const text = input.hebrew(params.q);
  const wanted = toRegular(text).replace(/ /g, '');
  if (wanted.length < 2) throw input.bad('bad_parameter', 'An acrostic needs at least 2 letters.');
  const position = input.choice(params.position, 'position', ['initials', 'finals'], 'initials');
  const limit = input.integer(params.limit, 'limit', { min: 1, max: 100, fallback: 20 });
  const where = scope(db, params);
  const found = [];
  for (const row of db.all(`SELECT u.* FROM verses u WHERE instr(u.${position}, ?) > 0 ${where.sql} ORDER BY u.id`, wanted, ...where.args)) {
    const words = row.text.split(' ');
    for (let i = row[position].indexOf(wanted); i !== -1; i = row[position].indexOf(wanted, i + 1)) {
      const run = words.slice(i, i + wanted.length).join(' ');
      found.push({ row, run, whole: (i === 0) + (i + wanted.length === words.length) });
    }
  }
  // Acrostics that open or close a verse first, then the order of Tanach.
  found.sort((a, b) => b.whole - a.whole || a.row.id - b.row.id);
  return {
    query: text, position, filters: where.label, total_matches: found.length,
    matches: found.slice(0, limit).map(({ row, run }, i) => ({
      rank: i + 1, text: run, gematria: value(run), source: source(row), verse_text: row.pointed,
    })),
  };
}

export function nameVerses(db, params) {
  const names = input.hebrew(params.name, 'name').split(' ');
  if (names.length > 6) throw input.bad('too_long', 'Give at most 6 names.');
  const limit = input.integer(params.limit, 'limit', { min: 1, max: 20, fallback: 5 });
  return {
    query: names.join(' '),
    rule: 'Verse begins with the first letter of the name and ends with its last letter.',
    names: names.map((name) => {
      const regular = toRegular(name);
      const rows = db.all('SELECT * FROM verses WHERE substr(initials, 1, 1) = ? AND substr(finals, -1) = ?', regular[0], regular.at(-1));
      const target = value(name);
      const verses = rows.map((row) => ({
        row,
        contains: ` ${row.text} `.includes(` ${name} `),
        length: row.text.split(' ').length,
      // Verses naming the person first, then Psalms (the customary source), then the shortest.
      })).sort((a, b) => b.contains - a.contains || (b.row.book_id === 27) - (a.row.book_id === 27) || a.length - b.length || a.row.id - b.row.id);
      return {
        name, gematria: target, total_verses: verses.length,
        verses: verses.slice(0, limit).map((v) => ({
          source: source(v.row), verse_text: v.row.pointed, gematria: value(v.row.text), contains_name: v.contains,
        })),
      };
    }),
  };
}

export function about(db) {
  return {
    name: 'Tanach Gematria API',
    source_text: 'Westminster Leningrad Codex, from the Open Scriptures Hebrew Bible (morphhb 2.0.2)',
    verses: db.all('SELECT COUNT(*) AS n FROM verses')[0].n,
    rows: db.all('SELECT COUNT(*) AS n FROM units')[0].n,
    methods: METHODS,
    endpoints: ENDPOINTS,
    books: BOOKS.map(({ name, hebrew, section }) => ({ name, hebrew, section })),
    parshiyot: parshiyot(db).map(({ name, hebrew }) => ({ name, hebrew: plain(hebrew) })),
  };
}

const SCOPE = ['book', 'section', 'parsha'];
export const ENDPOINTS = {
  '/': { params: [], about: 'This description, with the lists of books and parshiyot' },
  '/lookup': { params: ['q', 'method', 'unit', 'kolel', 'limit', ...SCOPE], about: 'Gematria of a word or name, and the top matches for it or for a number' },
  '/calculate': { params: ['q'], about: 'Value of Hebrew text in every method, letter by letter; or a number as a Hebrew numeral' },
  '/compare': { params: ['text'], about: 'Compare 2 to 6 texts (repeat the text parameter)' },
  '/verse': { params: ['ref'], about: 'One verse with its values, words and equal matches' },
  '/search': { params: ['q', 'limit', ...SCOPE], about: 'Verses that contain exact Hebrew words' },
  '/acrostic': { params: ['q', 'position', 'limit', ...SCOPE], about: 'Consecutive words whose first or last letters spell the text' },
  '/name-verses': { params: ['name', 'limit'], about: 'Verses that begin and end with the letters of a name' },
};
export const HANDLERS = {
  '/': about, '/lookup': lookup, '/calculate': calculate, '/compare': compare, '/verse': verse,
  '/search': search, '/acrostic': acrostic, '/name-verses': nameVerses,
};
