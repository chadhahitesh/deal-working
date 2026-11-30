/* Vercel serverless entry: the whole Express API runs as one function (all /api/* requests are rewritten here). */
import { createApp } from '../server/src/index.js';
export default createApp();
