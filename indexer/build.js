// Builds rest-api/data/tanach.db.gz from the Open Scriptures Hebrew Bible (npm: morphhb).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lookupParsha } from '@hebcal/leyning';
import { parshiot } from '@hebcal/core';
import { BOOKS } from '../rest-api/lib/books.js';
import { plain, toRegular, allValues, METHODS } from '../rest-api/lib/gematria.js';

const here = (p) => new URL(p, import.meta.url);
const dbPath = here('../rest-api/data/tanach.db').pathname;
const MAX_WORDS = 3;
const methods = Object.keys(METHODS);

// ---- read the source -------------------------------------------------------

/** One verse of XML -> words as written (ketiv). Readings inside <note> are not part of the text. */
function parseVerse(xml) {
  const words = [];
  let inNote = false;
  let written = 0; // ketiv words waiting for the pause mark that only their qere carries
  const re = /<note[^>]*>|<\/note>|<w ([^>]*)>([\s\S]*?)<\/w>|<seg type="x-(maqqef|paseq|sof-pasuq)">([^<]*)<\/seg>/g;
  for (const [tag, attrs, body, seg, mark] of xml.matchAll(re)) {
    if (tag.startsWith('<note')) { inNote = tag.includes('variant') ? 'variant' : 'other'; continue; }
    if (tag === '</note>') { inNote = false; continue; }
    if (seg) { if (!inNote && words.length) words.at(-1).after = mark; continue; }
    const pause = attrs.match(/ n="([^"]*)"/)?.[1];
    if (inNote) {
      if (inNote === 'variant' && written && pause !== undefined) words.at(-1).pause = pause;
      continue;
    }
    const pointed = body.replace(/<[^>]*>/g, '').replace(/\//g, '');
    const isKetiv = /type="x-ketiv"/.test(attrs);
    written = isKetiv || !/[\u0591-\u05C7]/.test(pointed) ? written + 1 : 0;
    words.push({
      pointed,
      plain: plain(pointed).replace(/ /g, ''),
      pause,
      prefixed: /lemma="[a-z]+\//.test(attrs) || /lemma="[a-z]"/.test(attrs),
      after: ' ',
    });
  }
  return words;
}

/** How weak a pause is: 1 = end of verse or etnahta, larger = weaker, Infinity = no pause. */
const weakness = (w) => (w.pause === undefined ? Infinity : w.pause.split('.').length);

/** A sequence is a complete phrase when the accents set it apart and nothing inside it breaks more strongly. */
function isPhrase(words, from, to) {
  const before = from === 0 ? 0 : weakness(words[from - 1]);
  const end = to === words.length - 1 ? 0 : weakness(words[to]);
  if (before === Infinity || end === Infinity) return false;
  for (let i = from; i < to; i++) if (weakness(words[i]) <= Math.max(before, end)) return false;
  return true;
}

// ---- weekly Torah portions ---------------------------------------------------

const torahStarts = [];
parshiot.forEach((name, i) => {
  const p = lookupParsha(name);
  const [chapter, verse] = p.fullkriyah['1'][0].split(':').map(Number);
  torahStarts.push({ id: i + 1, name, hebrew: plain(p.hebrew), book: p.book, chapter, verse });
});
const parshaOf = (book, chapter, verse) =>
  torahStarts.findLast((p) => p.book === book && (p.chapter < chapter || (p.chapter === chapter && p.verse <= verse)))?.id ?? null;

// ---- write the database --------------------------------------------------------

rmSync(dbPath, { force: true });
const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;
  CREATE TABLE books (id INTEGER PRIMARY KEY, name TEXT, hebrew TEXT, section TEXT);
  CREATE TABLE parshiyot (id INTEGER PRIMARY KEY, name TEXT, hebrew TEXT);
  -- text = letters only; pointed = with vowels and cantillation; initials/finals = first/last letter of each word
  CREATE TABLE verses (
    id INTEGER PRIMARY KEY, book_id INTEGER, chapter INTEGER, verse INTEGER, parsha_id INTEGER,
    text TEXT, pointed TEXT, initials TEXT, finals TEXT, UNIQUE (book_id, chapter, verse));
  -- One row per whole verse (words = 0) and per 1-, 2- and 3-word sequence.
  CREATE TABLE units (
    id INTEGER PRIMARY KEY, words INTEGER, text TEXT,
    ${methods.map((m) => `${m} INTEGER`).join(', ')},
    book_id INTEGER, chapter INTEGER, verse INTEGER,
    phrase INTEGER,  -- 1 = a word, a verse, or a sequence the cantillation marks as a phrase
    bare INTEGER     -- 1 = first word carries no prefix (and / the / in / to ...)
  );
`);
const addBook = db.prepare('INSERT INTO books VALUES (?,?,?,?)');
const addParsha = db.prepare('INSERT INTO parshiyot VALUES (?,?,?)');
const addVerse = db.prepare('INSERT INTO verses VALUES (NULL,?,?,?,?,?,?,?,?)');
const addUnit = db.prepare(`INSERT INTO units VALUES (NULL,?,?,${methods.map(() => '?').join(',')},?,?,?,?,?)`);

const stats = { verses: 0, words: 0, units: 0 };
db.exec('BEGIN');
for (const p of torahStarts) addParsha.run(p.id, p.name, p.hebrew);
for (const book of BOOKS) {
  addBook.run(book.id, book.name, book.hebrew, book.section);
  const xml = readFileSync(here(`node_modules/morphhb/wlc/${book.osis}.xml`), 'utf8');
  for (const [, chapter, verse, body] of xml.matchAll(/<verse osisID="[^".]+\.(\d+)\.(\d+)">([\s\S]*?)<\/verse>/g)) {
    const words = parseVerse(body);
    if (!words.length || words.some((w) => !/^[א-ת]+$/.test(w.plain))) {
      throw new Error(`Unexpected text in ${book.name} ${chapter}:${verse}: ${words.map((w) => w.plain).join(' ')}`);
    }
    const text = words.map((w) => w.plain).join(' ');
    const pointed = words.map((w) => w.pointed + (w.after === '׀' ? ' ׀ ' : w.after === ' ' ? ' ' : w.after === '־' ? '־' : w.after)).join('').trim();
    addVerse.run(book.id, +chapter, +verse, parshaOf(book.id, +chapter, +verse), text, pointed,
      toRegular(words.map((w) => w.plain[0]).join('')), toRegular(words.map((w) => w.plain.at(-1)).join('')));
    const add = (n, t, phrase, first) => {
      const v = allValues(t);
      addUnit.run(n, t, ...methods.map((m) => v[m]), book.id, +chapter, +verse, phrase ? 1 : 0, first.prefixed ? 0 : 1);
      stats.units++;
    };
    add(0, text, true, words[0]);
    for (let i = 0; i < words.length; i++) {
      for (let n = 1; n <= MAX_WORDS && i + n <= words.length; n++) {
        const run = words.slice(i, i + n);
        add(n, run.map((w) => w.plain).join(' '), n === 1 || isPhrase(words, i, i + n - 1), run[0]);
      }
    }
    stats.verses++;
    stats.words += words.length;
  }
}
db.exec('COMMIT');
for (const m of methods) db.exec(`CREATE INDEX units_${m} ON units(${m})`);
db.exec('ANALYZE; VACUUM;');
db.close();

const gz = gzipSync(readFileSync(dbPath), { level: 9 });
writeFileSync(dbPath + '.gz', gz);
console.log(stats, `db ${(statSync(dbPath).size / 1e6).toFixed(1)} MB, gzipped ${(gz.length / 1e6).toFixed(1)} MB`);
