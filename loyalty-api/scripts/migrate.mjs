// Migration runner wrapper: migrations run as schema_owner (the compose
// stack creates that role with login; see docker/init/001-roles.sql), via
// MIGRATION_DATABASE_URL, falling back to DATABASE_URL.
import { runner } from 'node-pg-migrate';

const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error('set MIGRATION_DATABASE_URL (see .env.example)');
  process.exit(1);
}

await runner({
  databaseUrl: url,
  dir: 'migrations',
  direction: 'up',
  migrationsTable: 'pgmigrations',
  log: (message) => console.log(message),
});
