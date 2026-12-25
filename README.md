# Tanach Gematria

Every verse of Tanach, and every 1-, 2- and 3-word sequence in it, indexed by gematria. A REST API serves the index, and a remote MCP server lets Claude use the API.

| | |
|---|---|
| MCP server | `https://gematria-tanach-db9p.vercel.app/mcp` |
| REST API | `https://gematria-tanach.vercel.app` |
| Key for both | `Authorization: Bearer MCON_368` |

```
Claude  --Streamable HTTP-->  mcp-server  --HTTP-->  rest-api  -->  SQLite database
```

The MCP server never touches the database. Both services reject any request without the key.

## Source text

The text is the **Westminster Leningrad Codex**, from the [Open Scriptures Hebrew Bible](https://github.com/openscriptures/morphhb) (npm package `morphhb` 2.0.2). The WLC is in the public domain; the Open Scriptures edition is CC BY 4.0. Portion boundaries come from `@hebcal/leyning`.

- **Ketiv and qere:** the index uses the word as written (ketiv), not as read (qere).
- **Maqaf** separates words, so על־פני is two words.
- **Verse numbers** follow the Hebrew Bible. They differ from English Bibles in a few chapters.
- **Spelling** follows the Leningrad Codex, which differs from other editions in a small number of words.

| Rows | Count |
|---|---|
| Verses | 23,213 |
| Single words | 305,507 |
| 2-word sequences | 282,294 |
| 3-word sequences | 259,081 |
| **Total** | **870,095** |

Each row stores its Hebrew text, its value in five methods, and its book, chapter and verse. Vowels and cantillation are stripped before computing. Standard values run from א = 1 to ת = 400, and final letters count as regular letters.

## Ranking rule

Many texts share each value, and most 2- and 3-word sequences are fragments that start or stop mid-phrase. The rule favors texts that mean something on their own. Identical texts count as one match, shown with its first source and its number of occurrences.

| Points | For |
|---|---|
| 40 | **A complete unit:** a single word, a whole verse, or a sequence that the cantillation marks set apart as a phrase |
| 0 to 30 | **Frequency:** 6 points for each doubling of occurrences (1 time = 0, 2 = 6, 4 = 12, 32 or more = 30) |
| 20 / 14 / 8 | **Form:** word or verse / 2-word sequence / 3-word sequence |
| 10 | **Clean start:** the first word has no attached prefix such as ו, ה, ב or ל |
| 10 | **Same length:** as many words as the query (only when the query is a word or name) |

The highest score comes first, and ties follow the order of Tanach. When a filter is set, points are counted inside that filter. With `kolel`, exact matches always come before off-by-one matches.

If the query itself appears in Tanach, it is reported in `query_in_tanach` rather than using one of the 20 places.

A sequence is a phrase when a pause precedes it, a pause ends it, and no pause inside it is as strong as either one.

## Part 4 additions

| Addition | What it is for |
|---|---|
| **Filters** by weekly portion, book or section, and by word, pair, triple or verse | Find a gematria for this week's dvar torah |
| **Verses for a name** (`/name-verses`) | The custom of ending the Amidah with a verse that starts and ends with the letters of your name; also gifts and speeches |
| **Compare** (`/compare`) | Check a gematria you heard, or connect the names of a couple: equal methods, kolel, anagrams, difference and sum |
| **Acrostics** (`/acrostic`) | Find words whose first or last letters spell a name or word (roshei and sofei teivot) |
| **Verse analysis** (`/verse`) | A verse with vowels, its values, each word's value, letter count and equal matches |
| **Text search** (`/search`) | Where a word or name appears, and how often |
| **Five methods** | Standard, gadol, ordinal, reduced and atbash, for both calculating and searching |
| **Kolel** | Include matches one above or below |
| **Letter-by-letter breakdown and Hebrew numerals** (`/calculate`) | Show the working, or write 5787 as ה׳תשפז |
| **Phrase-aware ranking** | Real phrases ahead of fragments |
| **Sefaria links** on every source | Open the match in context |
| **Nearest values** when nothing matches | A next step instead of an empty answer |

## MCP tools

| Tool | What it does |
|---|---|
| `gematria_lookup` | Top 20 words, phrases and verses equal to a number, word or name, with filters |
| `gematria_calculate` | Value of any Hebrew text in five methods, letter by letter; numbers as Hebrew numerals |
| `gematria_compare` | Compares 2 to 6 texts: equal methods, kolel, anagrams, difference and sum |
| `get_verse` | One verse with its text, values, word values and equal matches |
| `search_tanach` | Verses that contain exact Hebrew words |
| `find_acrostic` | Words whose first or last letters spell a name or word |
| `find_name_verses` | Verses that begin and end with the letters of a person's name |

## REST API

All requests are `GET` and need the key.

| Endpoint | Parameters |
|---|---|
| `/` | none; describes the API and lists books and portions |
| `/lookup` | `q` (number, word or name), `method`, `unit`, `kolel`, `book`, `section`, `parsha`, `limit` |
| `/calculate` | `q` |
| `/compare` | `text`, repeated 2 to 6 times |
| `/verse` | `ref`, for example `Genesis 1:1` or `בראשית א:א` |
| `/search` | `q`, `book`, `section`, `parsha`, `limit` |
| `/acrostic` | `q`, `position` (`initials` or `finals`), `book`, `section`, `parsha`, `limit` |
| `/name-verses` | `name`, `limit` |

`method`: `standard`, `gadol`, `ordinal`, `reduced`, `atbash`. `unit`: `word`, `pair`, `triple`, `verse`. `section`: `torah`, `neviim`, `ketuvim`.

```bash
curl -G https://gematria-tanach.vercel.app/lookup \
  -H "Authorization: Bearer MCON_368" --data-urlencode "q=משיח"
```

Errors are always JSON with a message that says how to fix the request: `401` for a missing or wrong key, `400` for bad input, `404` for an unknown path or verse, `405` for a method other than GET.

```json
{ "error": { "code": "bad_number", "message": "\"3.5\" is not a positive whole number." } }
```

## Deployment

The two services are two Vercel projects made from this one repository.

1. **API:** import the repository and set Root Directory to `rest-api`. Deploy.
2. **MCP server:** import the repository again and set Root Directory to `mcp-server`. Add the environment variable `API_URL` with the API's production URL. Deploy.
3. **Claude:** add a custom connector with the URL `https://gematria-tanach-db9p.vercel.app/mcp`, choose API key as the sign-in method, and enter `MCON_368`.

The database is a read-only SQLite file, deployed with the API as `rest-api/data/tanach.db.gz`. The first request after a quiet period unpacks it, which takes about a second.

## Run it locally

Needs Node 24 (22.13 or later also works).

```bash
(cd mcp-server && npm install)
(cd rest-api && npm start)                                    # port 3000
(cd mcp-server && API_URL=http://localhost:3000 npm start)    # port 3001
(cd tests && npm test)                                        # starts its own servers
(cd indexer && npm install && npm run build)                  # rebuilds the database
```

To test the deployed servers: `API_URL=https://... MCP_URL=https://.../mcp npm test` in `tests`.
