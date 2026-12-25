// id order is the order of the Hebrew Bible. osis = file name in the source text.
const rows = [
  ['Gen', 'Genesis', 'בראשית', 'torah', 'bereshit bereishit bereishis'],
  ['Exod', 'Exodus', 'שמות', 'torah', 'ex shemot shemos'],
  ['Lev', 'Leviticus', 'ויקרא', 'torah', 'vayikra'],
  ['Num', 'Numbers', 'במדבר', 'torah', 'bamidbar bemidbar'],
  ['Deut', 'Deuteronomy', 'דברים', 'torah', 'dt devarim'],
  ['Josh', 'Joshua', 'יהושע', 'neviim', 'yehoshua'],
  ['Judg', 'Judges', 'שופטים', 'neviim', 'shoftim'],
  ['1Sam', 'I Samuel', 'שמואל א', 'neviim', '1samuel shmuela ishmuel 1shmuel'],
  ['2Sam', 'II Samuel', 'שמואל ב', 'neviim', '2samuel shmuelb iishmuel 2shmuel'],
  ['1Kgs', 'I Kings', 'מלכים א', 'neviim', '1kings melachima imelachim 1melachim'],
  ['2Kgs', 'II Kings', 'מלכים ב', 'neviim', '2kings melachimb iimelachim 2melachim'],
  ['Isa', 'Isaiah', 'ישעיהו', 'neviim', 'yeshayahu yeshaya'],
  ['Jer', 'Jeremiah', 'ירמיהו', 'neviim', 'yirmiyahu yirmiya'],
  ['Ezek', 'Ezekiel', 'יחזקאל', 'neviim', 'yechezkel'],
  ['Hos', 'Hosea', 'הושע', 'neviim', 'hoshea'],
  ['Joel', 'Joel', 'יואל', 'neviim', 'yoel'],
  ['Amos', 'Amos', 'עמוס', 'neviim', ''],
  ['Obad', 'Obadiah', 'עובדיה', 'neviim', 'ovadiah ovadya'],
  ['Jonah', 'Jonah', 'יונה', 'neviim', 'yonah yona'],
  ['Mic', 'Micah', 'מיכה', 'neviim', 'michah micha'],
  ['Nah', 'Nahum', 'נחום', 'neviim', 'nachum'],
  ['Hab', 'Habakkuk', 'חבקוק', 'neviim', 'chavakuk'],
  ['Zeph', 'Zephaniah', 'צפניה', 'neviim', 'tzefaniah tzefanya'],
  ['Hag', 'Haggai', 'חגי', 'neviim', 'chaggai chagai'],
  ['Zech', 'Zechariah', 'זכריה', 'neviim', 'zecharya'],
  ['Mal', 'Malachi', 'מלאכי', 'neviim', ''],
  ['Ps', 'Psalms', 'תהלים', 'ketuvim', 'psalm tehillim tehilim תהילים'],
  ['Prov', 'Proverbs', 'משלי', 'ketuvim', 'mishlei'],
  ['Job', 'Job', 'איוב', 'ketuvim', 'iyov'],
  ['Song', 'Song of Songs', 'שיר השירים', 'ketuvim', 'songofsolomon shirhashirim'],
  ['Ruth', 'Ruth', 'רות', 'ketuvim', 'rus rut'],
  ['Lam', 'Lamentations', 'איכה', 'ketuvim', 'eichah eicha'],
  ['Eccl', 'Ecclesiastes', 'קהלת', 'ketuvim', 'kohelet koheles'],
  ['Esth', 'Esther', 'אסתר', 'ketuvim', 'ester'],
  ['Dan', 'Daniel', 'דניאל', 'ketuvim', ''],
  ['Ezra', 'Ezra', 'עזרא', 'ketuvim', ''],
  ['Neh', 'Nehemiah', 'נחמיה', 'ketuvim', 'nechemiah nechemya'],
  ['1Chr', 'I Chronicles', 'דברי הימים א', 'ketuvim', '1chronicles divreihayamima'],
  ['2Chr', 'II Chronicles', 'דברי הימים ב', 'ketuvim', '2chronicles divreihayamimb'],
];

export const BOOKS = rows.map(([osis, name, hebrew, section, aliases], i) => ({
  id: i + 1, osis, name, hebrew, section, aliases: aliases.split(' ').filter(Boolean),
}));

export const nameKey = (s) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9א-ת]/g, '');

const byKey = new Map();
for (const b of BOOKS) for (const n of [b.osis, b.name, b.hebrew, ...b.aliases]) byKey.set(nameKey(n), b);

export const findBook = (name) => byKey.get(nameKey(name));
