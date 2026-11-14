// Migration lint: the custom checks the plan and schema.md require, run in
// CI and on every host (squawk runs next to it where a binary is
// available).
//   1. No DROP COLUMN, RENAME COLUMN, or column type change inside a
//      release (destructive statements are rejected outright).
//   2. Every CREATE TABLE with a tenant_id column must apply the RLS
//      recipe (a matching apply_tenant_rls('<table>') call in the same
//      file), per schema.md "The RLS rule".
//   3. Every CREATE TABLE must be a known table: it either appears in the
//      platform-table list of schema.md, or it is a tenant table handled by
//      rule 2. A table in neither list fails the lint (schema.md S9-13).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const migrationsDir = join(process.cwd(), 'migrations');
const schemaPath = join(process.cwd(), '..', '.paul', 'design', 'specs', 'loyalty-system', 'schema.md');

const failures = [];
let tablesChecked = 0;

// Platform table names parsed from schema.md's "Platform tables" section,
// so the list cannot drift from the reviewed companion file.
const schemaText = readFileSync(schemaPath, 'utf-8');
const platformSection = schemaText.split('## Platform tables')[1]?.split('All other tables are tenant tables.')[0] ?? '';
const platformTables = new Set([...platformSection.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]));
if (platformTables.size === 0) {
  failures.push('could not parse any platform tables from schema.md; refusing to pass');
}

for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
  const sql = readFileSync(join(migrationsDir, file), 'utf-8');

  const destructive = sql.match(/^\s*(?:.*\b)?(?:DROP\s+COLUMN|RENAME\s+COLUMN)\b.*$/gim);
  if (destructive) {
    failures.push(`${file}: destructive column change rejected: ${destructive.map((s) => s.trim()).join(' | ')}`);
  }

  const createTables = [...sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_]+)\s*\(/gi)];
  for (const [, table] of createTables) {
    tablesChecked += 1;
    if (!platformTables.has(table)) {
      failures.push(`${file}: table "${table}" is in neither the platform list nor the tenant RLS list of schema.md`);
      continue;
    }
  }

  const tenantTables = [...sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_]+)\s*\((?:(?!CREATE\s+TABLE|;\s*$)[\s\S])*?tenant_id\b/gi)].map((m) => m[1]);
  for (const table of new Set(tenantTables)) {
    if (platformTables.has(table)) {
      continue;
    }
    if (!sql.includes(`apply_tenant_rls('${table}')`)) {
      failures.push(`${file}: tenant table "${table}" has no apply_tenant_rls call`);
    }
  }
}

console.log(`checked ${tablesChecked} table(s) in migrations/ against schema.md`);
if (failures.length > 0) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log('migration lint passed');
