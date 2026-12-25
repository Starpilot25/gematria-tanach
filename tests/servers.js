// Starts both servers locally, or targets deployed ones when API_URL and MCP_URL are set.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const KEY = 'MCON_368';

async function start(dir, port, env = {}) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL(`../${dir}`, import.meta.url)), env: { ...process.env, PORT: port, ...env }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => { child.stdout.once('data', resolve); child.once('exit', () => reject(new Error(`${dir} did not start`))); });
  return child;
}

export async function startServers() {
  if (process.env.API_URL && process.env.MCP_URL) {
    return { api: process.env.API_URL.replace(/\/$/, ''), mcp: process.env.MCP_URL, stop() {} };
  }
  const api = 'http://localhost:4310';
  const children = [
    await start('rest-api', 4310),
    await start('mcp-server', 4311, { API_URL: api }),
    await start('mcp-server', 4312, { API_URL: 'http://localhost:9' }),
  ];
  return { api, mcp: 'http://localhost:4311/mcp', mcpWithoutApi: 'http://localhost:4312/mcp', stop: () => children.forEach((c) => c.kill()) };
}
