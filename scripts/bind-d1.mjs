// Actions only. Resolve the existing database in the deployment account.
// Keep the id out of git and refuse to provision a new database implicitly.
import { readFileSync, writeFileSync } from 'node:fs';
const name = process.env.D1_NAME;
const matches = JSON.parse(readFileSync(0, 'utf8')).filter((row) => row.name === name);
if (matches.length !== 1 || !matches[0].uuid) throw Error('Expected one existing D1 database matching D1_NAME');
const file = 'wrangler.jsonc';
const config = JSON.parse(readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const db = config.d1_databases.find((row) => row.binding === 'DB');
db.database_name = name;
db.database_id = matches[0].uuid;
writeFileSync(file, JSON.stringify(config, null, 2));
