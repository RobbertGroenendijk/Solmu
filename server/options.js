// What you can choose, as environment variables.
import { fileURLToPath } from 'node:url';

export const PORT = Number(process.env.SOLMU_PORT) || 8080;
/** Only this computer can reach it, unless you say otherwise. */
export const HOST = process.env.SOLMU_HOST || '127.0.0.1';
/** The folder for the database. */
export const DATA = process.env.SOLMU_DATA || fileURLToPath(new URL('./data', import.meta.url));
/** Other addresses that serve the app, with commas in between. */
export const ORIGINS = (process.env.SOLMU_ORIGINS || '').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean);
/** Where people open the app, for the links that manage.js makes. */
export const ADDRESS = (process.env.SOLMU_ADDRESS || `http://localhost:${PORT}`).replace(/\/$/, '');
export const FILES = fileURLToPath(new URL('../docs', import.meta.url));
