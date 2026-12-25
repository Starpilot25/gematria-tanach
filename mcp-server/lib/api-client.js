// The MCP server's only data source: the REST API, over HTTP.
const KEY = process.env.API_KEY || 'MCON_368';
const TIMEOUT_MS = 25_000; // leaves room for the API to unpack its database on a cold start

export class ApiFailure extends Error {}

export async function callApi(path, params) {
  if (!process.env.API_URL) throw new ApiFailure('The MCP server is missing its API_URL setting.');
  const url = new URL(process.env.API_URL.trim().replace(/\/+$/, '') + path);
  for (const [name, value] of Object.entries(params)) {
    for (const v of [value].flat()) if (v !== undefined && v !== '') url.searchParams.append(name, v);
  }
  for (let attempt = 1; ; attempt++) {
    let failure;
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const body = await res.json().catch(() => null);
      if (res.ok && body) return body;
      if (res.status >= 400 && res.status < 500) throw new ApiFailure(body?.error?.message ?? `The gematria API answered ${res.status}.`);
      failure = `it answered ${res.status}`;
    } catch (e) {
      if (e instanceof ApiFailure) throw e;
      failure = e.name === 'TimeoutError' ? 'it took too long to answer' : 'it could not be reached';
      if (e.name === 'TimeoutError') attempt = 2;
    }
    if (attempt >= 2) throw new ApiFailure(`The gematria API is unavailable: ${failure}. Try again in a moment.`);
  }
}
