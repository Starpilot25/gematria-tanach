// Runs the MCP server on any host with Node, or locally: API_URL=http://localhost:3000 npm start
import { createServer } from 'node:http';
import { handler } from './lib/app.js';

const port = process.env.PORT || 3001;
createServer(handler).listen(port, () => console.log(`MCP server on http://localhost:${port}/mcp`));
