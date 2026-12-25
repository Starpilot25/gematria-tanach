// The tools Claude sees. Descriptions are written for the model: what comes back, and when to pick the tool.
import { z } from 'zod';

const HEBREW = 'Hebrew letters only; vowels and punctuation are ignored. If the user wrote a name or word in English, transliterate it to its usual Hebrew spelling first and tell them the spelling you used.';

const scope = {
  book: z.string().optional().describe('Only this book of Tanach, in English or Hebrew, e.g. "Genesis", "I Samuel", "תהלים"'),
  section: z.enum(['torah', 'neviim', 'ketuvim']).optional().describe('Only this section of Tanach'),
  parsha: z.string().optional().describe('Only this weekly Torah portion, e.g. "Noach", "Lech-Lecha", "וירא". One portion, not a double one.'),
};
const limit = (fallback, max) => z.number().int().min(1).max(max).optional().describe(`How many results to return (default ${fallback}, at most ${max})`);

export const TOOLS = [
  {
    name: 'gematria_lookup',
    title: 'Gematria lookup',
    path: '/lookup',
    description: `Find words, phrases and verses in Tanach that have a given gematria. Pass a number, a Hebrew word, or a name of one or more words. Returns the gematria of the input and the top 20 matches, best first, each with its Hebrew text, value, source (book chapter:verse), a link, and how often it occurs.

Use this for "what else equals X", "what is the gematria of X" when connections in Tanach are also wanted, "find a match for my name", "what in this week's parsha equals 613". It is the main tool; start here unless another one fits better.
- To match two people together (a couple, a parent and child), pass both names in one query: the value is their sum.
- For a dvar torah on a portion, set parsha. For "give or take one" matches, set kolel.
- total_matches 0 is a real answer: relax the filters, or try nearest_values.
- For the value alone use gematria_calculate. To test whether two known texts are equal use gematria_compare.
Quote matches exactly as returned with their source; do not add matches from memory.`,
    input: {
      query: z.union([z.string(), z.number()]).describe(`A positive whole number, or a Hebrew word or name. ${HEBREW}`),
      method: z.enum(['standard', 'gadol', 'ordinal', 'reduced', 'atbash']).optional().describe('Counting method, default standard (alef=1 to tav=400). gadol: final letters are 500-900. ordinal: alef=1 to tav=22. reduced (mispar katan): zeros dropped. atbash: letters swapped alef-tav, bet-shin. Set only when the user asks for another method.'),
      unit: z.enum(['word', 'pair', 'triple', 'verse']).optional().describe('Only single words, 2-word sequences, 3-word sequences, or whole verses. Leave out to search all.'),
      kolel: z.boolean().optional().describe('Also return matches one above and one below the value (im hakolel). Exact matches still come first.'),
      ...scope,
      limit: limit(20, 100),
    },
    params: ({ query, ...rest }) => ({ q: String(query), ...rest }),
  },
  {
    name: 'gematria_calculate',
    title: 'Calculate gematria',
    path: '/calculate',
    description: `Compute the gematria of any Hebrew text, whether or not it appears in Tanach. Returns its value in five methods (standard, gadol, ordinal, reduced, atbash), the value of each word and letter, and the total written as a Hebrew numeral. Given a number instead, returns it as a Hebrew numeral (5787 -> ה׳תשפז).

Use this for "what is the gematria of X", "show me how it adds up", or "how do I write 613 in Hebrew letters". Always use it instead of adding letters yourself. It does not search Tanach; use gematria_lookup for matches.`,
    input: { text: z.union([z.string(), z.number()]).describe(`Hebrew text of up to 500 characters, or a positive whole number. ${HEBREW}`) },
    params: ({ text }) => ({ q: String(text) }),
  },
  {
    name: 'gematria_compare',
    title: 'Compare gematria',
    path: '/compare',
    description: `Compare 2 to 6 Hebrew words, names or phrases. For each pair returns the methods in which they are equal, whether they are equal with the kolel (off by one), whether they are anagrams, and the difference with words from Tanach that equal it. Also returns the sum of all the texts with words that equal the sum.

Use this when the user already has the texts: "is יין equal to סוד", "is there a connection between these two names", "what do our names add up to", "check this gematria claim I heard".`,
    input: { texts: z.array(z.string()).min(2).max(6).describe(`The texts to compare, one per item. ${HEBREW}`) },
    params: ({ texts }) => ({ text: texts }),
  },
  {
    name: 'get_verse',
    title: 'Get a verse',
    path: '/verse',
    description: `Get one verse of Tanach by reference: its Hebrew text with and without vowels, weekly portion, gematria in five methods, the value of every word, letter and word counts, and up to 10 words, phrases or verses with the same value.

Use this when the user names a verse ("gematria of Genesis 1:1", "which word in Shema is worth the most"), or to read the full context of a match another tool returned. Verse numbers follow the Hebrew Bible, which differs from English Bibles in a few chapters. One verse per call.`,
    input: { reference: z.string().describe('Book chapter:verse, e.g. "Genesis 1:1", "II Kings 2:11", "תהלים כג:א"') },
    params: ({ reference }) => ({ ref: reference }),
  },
  {
    name: 'search_tanach',
    title: 'Search Tanach text',
    path: '/search',
    description: `Find the verses of Tanach that contain exact Hebrew words, in order. Returns the number of verses, and each verse's source and full text.

Use this for "where does this word or name appear", "how many verses mention X", or to confirm a quotation. It matches whole words as spelled, so נחש does not find הנחש, and משה does not find ומשה; search the prefixed forms separately if they matter. It matches spelling, not value; for equal values use gematria_lookup.`,
    input: { text: z.string().describe(`One or more consecutive words. ${HEBREW}`), ...scope, limit: limit(20, 100) },
    params: ({ text, ...rest }) => ({ q: text, ...rest }),
  },
  {
    name: 'find_acrostic',
    title: 'Find an acrostic',
    path: '/acrostic',
    description: `Find consecutive words in Tanach whose first letters (roshei teivot) or last letters (sofei teivot) spell a given word or name. Returns the total and each run of words with its source, value and full verse. Runs that open or close a verse come first.

Use this for "is my name hidden in Tanach", "where do the initials spell אלול", or for hints and mnemonics in a dvar torah. Best with 3 to 5 letters: 2 letters match very often, and 6 or more rarely match.`,
    input: {
      text: z.string().describe(`The word the letters should spell, at least 2 letters. ${HEBREW}`),
      position: z.enum(['initials', 'finals']).optional().describe('initials (default): first letters. finals: last letters.'),
      ...scope,
      limit: limit(20, 100),
    },
    params: ({ text, ...rest }) => ({ q: text, ...rest }),
  },
  {
    name: 'find_name_verses',
    title: 'Find a verse for a name',
    path: '/name-verses',
    description: `Find verses for a person's Hebrew name, following the custom of reciting at the end of the Amidah a verse that begins with the first letter of one's name and ends with its last letter. Each word of the name gets its own list. Verses containing the name come first, then Psalms, then the shortest.

Use this for "what is my name's pasuk", or for a verse to put on a gift, invitation or bar mitzvah speech. Pass given names only; leave out בן or בת and the parent's name unless verses for those are wanted too.`,
    input: { name: z.string().describe(`One to six given names. ${HEBREW}`), limit: limit(5, 20) },
    params: (args) => args,
  },
];

/** Shrinks API answers for the model: a source object becomes "ref" and "url". */
export function compact(value) {
  if (Array.isArray(value)) return value.map(compact);
  if (value === null || typeof value !== 'object') return value;
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (key === 'source' && v) Object.assign(out, { source: v.ref, url: v.url });
    else out[key] = key === 'first' && v ? v.ref : compact(v);
  }
  return out;
}
