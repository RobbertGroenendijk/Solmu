// Starts the server: node server/index.js. See guide/server.md.
import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeServer } from './app.js';
import { openDatabase } from './database.js';
import { DATA, FILES, HOST, ORIGINS, PORT } from './options.js';

mkdirSync(DATA, { recursive: true, mode: 0o700 });
const file = join(DATA, 'solmu.db');
const database = openDatabase(file);
chmodSync(file, 0o600);
const server = makeServer({ database, origins: ORIGINS, files: FILES });
server.listen(PORT, HOST, () => console.log(`Solmu is at http://${HOST}:${PORT}, and keeps its data in ${file}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await server.stop(); database.close(); process.exit(0); });
