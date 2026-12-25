import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { KEY, startServers } from './servers.js';

const require = createRequire(new URL('../mcp-server/package.json', import.meta.url));
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');

let servers;
before(async () => { servers = await startServers(); });
after(() => servers.stop());

async function get(path, params = {}, headers = { Authorization: `Bearer ${KEY}` }, method = 'GET') {
  const query = new URLSearchParams(params);
  const res = await fetch(`${servers.api}${path}${query.size ? `?${query}` : ''}`, { headers, method });
  return { status: res.status, body: await res.json() };
}
async function connect(url = servers.mcp, key = KEY) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
  return client;
}
const call = async (client, name, args) => {
  const r = await client.callTool({ name, arguments: args });
  return { isError: r.isError, text: r.content[0].text };
};

test('API rejects every request without the right key', async () => {
  for (const path of ['/', '/lookup?q=26', '/nothing']) {
    for (const headers of [{}, { Authorization: 'Bearer wrong' }, { Authorization: KEY }, { Authorization: `Basic ${KEY}` }, { Authorization: 'Bearer' }, { 'x-api-key': KEY }]) {
      assert.equal((await get(path, {}, headers)).status, 401, `${path} ${JSON.stringify(headers)}`);
    }
  }
});

test('lookup: word, name and number', async () => {
  const word = (await get('/lookup', { q: 'משיח' })).body;
  assert.equal(word.gematria, 358);
  assert.equal(word.matches.length, 20);
  assert.ok(word.matches.some((m) => m.text === 'נחש'));
  for (const m of word.matches) {
    assert.equal(m.gematria, 358);
    assert.ok(m.text && m.source.book && m.source.chapter && m.source.verse);
  }
  assert.equal((await get('/lookup', { q: 'דוד בן ישי' })).body.gematria, 386);
  const number = (await get('/lookup', { q: '358' })).body;
  assert.equal(number.query_type, 'number');
  assert.ok(number.matches.some((m) => m.text === 'משיח'));
});

test('vowels, cantillation, maqaf, final letters and presentation forms', async () => {
  for (const [q, value] of [['שָׁלוֹם', 376], ['שלום', 376], ['עַל־פְּנֵ֣י', 240], ['ךםןףץ', 280], ['\uFB2A\uFB35', 306], ['צה"ל', 125]]) {
    assert.equal((await get('/lookup', { q })).body.gematria, value, q);
  }
});

test('filters, methods and kolel', async () => {
  const p = (await get('/lookup', { q: '358', parsha: 'Vayeitzei', kolel: 'true' })).body;
  assert.equal(p.filters.parsha, 'Vayetzei');
  assert.ok(p.matches.length && p.matches.every((m) => m.source.book === 'Genesis' && Math.abs(m.gematria - 358) <= 1));
  const k = (await get('/lookup', { q: '100', section: 'ketuvim', unit: 'pair', limit: '7' })).body;
  assert.equal(k.matches.length, 7);
  assert.ok(k.matches.every((m) => m.unit === 'pair'));
  assert.equal((await get('/lookup', { q: 'משה', method: 'reduced' })).body.gematria, 12);
  assert.equal((await get('/lookup', { q: 'ששך', method: 'atbash' })).body.gematria, 34); // ששך = בבל, Jeremiah 25:26
  const none = (await get('/lookup', { q: '999999' })).body;
  assert.equal(none.total_matches, 0);
  assert.ok(none.nearest_values.length);
});

test('Part 4 endpoints', async () => {
  const c = await fetch(`${servers.api}/compare?text=${encodeURIComponent('יין')}&text=${encodeURIComponent('סוד')}`, { headers: { Authorization: `Bearer ${KEY}` } }).then((r) => r.json());
  assert.deepEqual(c.pairs[0].equal_in, ['standard']);
  const v = (await get('/verse', { ref: 'Genesis 1:1' })).body;
  assert.equal(v.gematria, 2701);
  assert.equal(v.letter_count, 28);
  assert.equal((await get('/verse', { ref: 'בראשית א:א' })).body.gematria, 2701);
  assert.equal((await get('/verse', { ref: 'Song of Songs 6:3' })).body.source.chapter, 6);
  const a = (await get('/acrostic', { q: 'אלול', limit: '100' })).body;
  assert.ok(a.matches.some((m) => m.source.ref === 'Song of Songs 6:3'));
  const n = (await get('/name-verses', { name: 'משה' })).body.names[0];
  assert.ok(n.verses.length === 5);
  assert.equal((await get('/search', { q: 'שמע ישראל יהוה' })).body.verses[0].source.ref, 'Deuteronomy 6:4');
  assert.equal((await get('/calculate', { q: '5787' })).body.hebrew_numeral, 'ה׳תשפז');
});

test('bad input gets a 4xx JSON error, never a crash', async () => {
  const cases = [
    ['/lookup', {}], ['/lookup', { q: '  ' }], ['/lookup', { q: '0' }], ['/lookup', { q: '-5' }], ['/lookup', { q: '3.5' }],
    ['/lookup', { q: '99999999999999999999' }], ['/lookup', { q: 'Moshe' }], ['/lookup', { q: 'משה 5' }], ['/lookup', { q: '😀' }],
    ['/lookup', { q: '\u05B8' }], ['/lookup', { q: 'א'.repeat(501) }], ['/lookup', { q: "'; DROP TABLE units; --" }],
    ['/lookup', { q: '26', limit: '0' }], ['/lookup', { q: '26', limit: '1000' }], ['/lookup', { q: '26', limit: 'x' }],
    ['/lookup', { q: '26', method: 'constructor' }], ['/lookup', { q: '26', unit: 'letter' }], ['/lookup', { q: '26', book: 'Matthew' }],
    ['/lookup', { q: '26', parsha: 'zzz' }], ['/lookup', { q: '26', parsha: '' }], ['/lookup', { q: '26', page: '2' }], ['/verse', { ref: 'Genesis' }], ['/verse', { ref: '1:1' }],
    ['/verse', { ref: 'Genesis 99:1' }], ['/verse', { ref: 'Genesis 1:99' }], ['/compare', { text: 'משה' }], ['/acrostic', { q: 'א' }],
    ['/name-verses', { name: 'David' }], ['/__proto__', {}], ['/lookup/x', {}],
  ];
  for (const [path, params] of cases) {
    const { status, body } = await get(path, params);
    assert.ok(status >= 400 && status < 500, `${path} ${JSON.stringify(params)} -> ${status}`);
    assert.ok(body.error.code && body.error.message);
  }
  assert.equal((await get('/lookup', { q: '26' }, undefined, 'POST')).status, 405);
});

test('MCP rejects every request without the right key', async () => {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  for (const method of ['GET', 'POST', 'DELETE', 'OPTIONS']) {
    for (const auth of [undefined, 'Bearer wrong', KEY]) {
      const res = await fetch(servers.mcp, { method, headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: auth }) }, body: method === 'POST' ? body : undefined });
      assert.equal(res.status, 401);
    }
  }
  await assert.rejects(connect(servers.mcp, 'wrong'));
});

test('MCP tools answer through the API', async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  assert.equal(tools.length, 7);
  const calls = {
    gematria_lookup: { query: 358, parsha: 'Vayetzei' }, gematria_calculate: { text: 'חי' }, gematria_compare: { texts: ['אהבה', 'אחד'] },
    get_verse: { reference: 'Deut 6:4' }, search_tanach: { text: 'נחש', book: 'Genesis' }, find_acrostic: { text: 'אלול', position: 'finals' }, find_name_verses: { name: 'יעקב' },
  };
  for (const tool of tools) {
    const r = await call(client, tool.name, calls[tool.name]);
    assert.ok(!r.isError, `${tool.name}: ${r.text}`);
    JSON.parse(r.text);
  }
  const top = JSON.parse((await call(client, 'gematria_lookup', { query: 'משיח' })).text);
  assert.equal(top.matches.length, 20);
  assert.match(top.matches[0].source, / \d+:\d+$/);
  await client.close();
});

test('MCP reports bad input as a tool error and survives bad requests', async () => {
  const client = await connect();
  const r = await call(client, 'gematria_lookup', { query: 'Moshe' });
  assert.ok(r.isError);
  assert.match(r.text, /Transliterate/);
  assert.ok((await call(client, 'gematria_lookup', { query: 26, limit: 5000 })).isError);
  await client.close();
  const headers = { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  assert.equal((await fetch(servers.mcp, { method: 'POST', headers, body: '{oops' })).status, 400);
  assert.equal((await fetch(servers.mcp, { headers })).status, 405);
});

test('MCP says so when the API is down', async (t) => {
  if (!servers.mcpWithoutApi) return t.skip('local only');
  const client = await connect(servers.mcpWithoutApi);
  const r = await call(client, 'gematria_calculate', { text: 'חי' });
  assert.ok(r.isError);
  assert.match(r.text, /unavailable/);
  await client.close();
});
