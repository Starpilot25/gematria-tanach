// HTTP layer: key check, routing, parameter checks, JSON in every case.
import { createHash, timingSafeEqual } from 'node:crypto';
import { getDb } from './db.js';
import { ApiError, bad } from './input.js';
import { ENDPOINTS, HANDLERS } from './queries.js';

const KEY = process.env.API_KEY || 'MCON_368'; // the key is fixed by the assignment
const digest = (s) => createHash('sha256').update(s).digest();

function authorized(req) {
  const token = /^Bearer +(\S+) *$/i.exec(req.headers.authorization ?? '')?.[1];
  return token !== undefined && timingSafeEqual(digest(token), digest(KEY));
}

async function respond(req) {
  if (!authorized(req)) throw new ApiError(401, 'unauthorized', 'Send the header Authorization: Bearer <key>.');
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new ApiError(405, 'method_not_allowed', 'Only GET is supported.');

  const url = new URL(req.url.replace(/^\/+/, '/'), 'http://localhost');
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (!Object.hasOwn(HANDLERS, path)) {
    throw new ApiError(404, 'not_found', `No such endpoint. Available: ${Object.keys(ENDPOINTS).join(', ')}.`);
  }
  const allowed = ENDPOINTS[path].params;
  const params = {};
  for (const [name, value] of url.searchParams) {
    if (!allowed.includes(name)) throw bad('unknown_parameter', `Unknown parameter "${name.slice(0, 40)}". ${path} accepts: ${allowed.join(', ') || 'no parameters'}.`);
    if (name in params && name !== 'text') throw bad('repeated_parameter', `Parameter "${name}" was given more than once.`);
    params[name] = value;
  }
  return HANDLERS[path](await getDb(), params, { text: url.searchParams.getAll('text') });
}

export async function handler(req, res) {
  let status = 200;
  let body;
  try {
    body = await respond(req);
  } catch (e) {
    const known = e instanceof ApiError;
    if (!known) console.error(e);
    status = known ? e.status : 500;
    body = { error: { code: known ? e.code : 'internal_error', message: known ? e.message : 'Something went wrong on the server.' } };
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
  if (status === 405) res.setHeader('Allow', 'GET, HEAD');
  res.end(req.method === 'HEAD' ? undefined : JSON.stringify(body));
}
