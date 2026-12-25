// Runs the API on any host with Node, or locally: npm start
import { createServer } from 'node:http';
import { handler } from './lib/app.js';

const port = process.env.PORT || 3000;
createServer(handler).listen(port, () => console.log(`REST API on http://localhost:${port}`));
