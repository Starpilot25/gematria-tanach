// Stateless Streamable HTTP endpoint: check the key, then hand the request to the MCP SDK.
import { createHash, timingSafeEqual } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ApiFailure, callApi } from './api-client.js';
import { TOOLS, compact } from './tools.js';

const KEY = process.env.API_KEY || 'MCON_368'; // the key is fixed by the assignment
const MAX_BODY = 1_000_000;
const digest = (s) => createHash('sha256').update(s).digest();

function authorized(req) {
  const token = /^Bearer +(\S+) *$/i.exec(req.headers.authorization ?? '')?.[1];
  return token !== undefined && timingSafeEqual(digest(token), digest(KEY));
}

function createMcpServer() {
  const server = new McpServer({ name: 'tanach-gematria', title: 'Tanach Gematria', version: '1.0.0' }, {
    instructions: 'Gematria over the whole Hebrew Bible. Take every value, match and source from these tools rather than from memory or mental arithmetic, and give the source with each match.',
  });
  for (const tool of TOOLS) {
    server.registerTool(tool.name, {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.input,
      annotations: { title: tool.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (args) => {
      try {
        const answer = compact(await callApi(tool.path, tool.params(args)));
        return { content: [{ type: 'text', text: JSON.stringify(answer) }] };
      } catch (e) {
        if (!(e instanceof ApiFailure)) console.error(e);
        const message = e instanceof ApiFailure ? e.message : 'Something went wrong in the MCP server.';
        return { isError: true, content: [{ type: 'text', text: message }] };
      }
    });
  }
  return server;
}

function sendError(res, status, code, message, headers = {}) {
  if (res.headersSent) return res.end();
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }));
}

/** Parsed JSON body. Vercel may already have read the stream, in which case it offers req.body (which throws on bad JSON). */
async function readBody(req) {
  if ('body' in req) return req.body;
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function handler(req, res) {
  try {
    if (!authorized(req)) return sendError(res, 401, -32001, 'Unauthorized: send the header Authorization: Bearer <key>.', { 'WWW-Authenticate': 'Bearer' });
    const path = req.url.split('?')[0].replace(/\/+$/, '');
    if (path !== '/mcp' && path !== '') return sendError(res, 404, -32000, 'Not found. The MCP endpoint is /mcp.');
    // No sessions and no server-initiated messages, so there is no GET stream to open and nothing to DELETE.
    if (req.method !== 'POST') return sendError(res, 405, -32000, 'Method not allowed. Use POST.', { Allow: 'POST' });

    let body;
    try {
      body = await readBody(req);
    } catch {
      return sendError(res, 400, -32700, 'Parse error: the body must be JSON of at most 1 MB.');
    }
    const server = createMcpServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  } catch (e) {
    console.error(e);
    sendError(res, 500, -32603, 'Internal server error');
  }
}
