// Gematria rules, shared by the indexer and the REST API so both always agree.

const LETTERS = 'אבגדהוזחטיכלמנסעפצקרשת';
const STANDARD = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400];
const FINAL_TO_REGULAR = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const GADOL_FINALS = { ך: 500, ם: 600, ן: 700, ף: 800, ץ: 900 };

export const METHODS = {
  standard: 'Mispar hechrachi: alef=1 to tav=400, final letters count as regular letters',
  gadol: 'Mispar gadol: like standard, but final letters are 500 (kaf), 600 (mem), 700 (nun), 800 (pe), 900 (tsadi)',
  ordinal: 'Mispar siduri: alef=1, bet=2 ... tav=22',
  reduced: 'Mispar katan: each letter value with its zeros dropped (yod=1, kaf=2, kuf=1, tav=4)',
  atbash: 'Atbash: swap alef with tav, bet with shin and so on, then take the standard value',
};

const TABLES = Object.fromEntries(Object.keys(METHODS).map((m) => [m, {}]));
[...LETTERS].forEach((letter, i) => {
  const value = STANDARD[i];
  TABLES.standard[letter] = value;
  TABLES.gadol[letter] = value;
  TABLES.ordinal[letter] = i + 1;
  TABLES.reduced[letter] = Number(String(value)[0]);
  TABLES.atbash[letter] = STANDARD[21 - i];
});
for (const [final, regular] of Object.entries(FINAL_TO_REGULAR)) {
  for (const method of Object.keys(METHODS)) TABLES[method][final] = TABLES[method][regular];
  TABLES.gadol[final] = GADOL_FINALS[final];
}

/** Strip vowels, cantillation and punctuation. Maqaf separates words. */
export function plain(text) {
  return text
    .normalize('NFKD') // splits presentation forms such as U+FB2A into letter + mark
    .replace(/\u05F0/g, 'וו').replace(/\u05F1/g, 'וי').replace(/\u05F2/g, 'יי')
    .replace(/[\u05BE\u05C0\u2010-\u2015-]/g, ' ')
    .replace(/[\u0591-\u05BD\u05BF\u05C1-\u05C7\u05F3\u05F4\u034F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/['"`\u2018-\u201F.,:;!?()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const toRegular = (text) => text.replace(/[ךםןףץ]/g, (c) => FINAL_TO_REGULAR[c]);

/** Value of text that has already been through plain(). */
export function value(text, method = 'standard') {
  const table = TABLES[method];
  let sum = 0;
  for (const c of text) sum += table[c] ?? 0;
  return sum;
}

export const allValues = (text) =>
  Object.fromEntries(Object.keys(METHODS).map((m) => [m, value(text, m)]));

export const letterBreakdown = (text) =>
  [...text].filter((c) => c !== ' ').map((letter) => ({ letter, value: TABLES.standard[letter] }));

/** 358 -> שנח, 5787 -> ה׳תשפז, avoiding the divine name in 15 and 16. */
export function toHebrewNumeral(n) {
  if (!Number.isInteger(n) || n < 1 || n > 9999) return null;
  let out = '';
  if (n >= 1000) {
    out = LETTERS[Math.floor(n / 1000) - 1] + '׳';
    n %= 1000;
  }
  for (; n >= 400; n -= 400) out += 'ת';
  if (n >= 100) { out += LETTERS[17 + Math.floor(n / 100)]; n %= 100; }
  if (n === 15) return out + 'טו';
  if (n === 16) return out + 'טז';
  if (n >= 10) { out += LETTERS[8 + Math.floor(n / 10)]; n %= 10; }
  if (n) out += LETTERS[n - 1];
  return out;
}
