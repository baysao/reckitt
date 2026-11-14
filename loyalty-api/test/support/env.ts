/**
 * The tiny .env loader for the vitest side (globalSetup and the e2e
 * harness). `node --env-file=.env` only applies to scripts started with
 * that flag; the vitest process and its workers never see it, so the
 * suites load the same file themselves before anything reads process.env.
 * Plain KEY=VALUE lines, quotes stripped, comments and blanks skipped;
 * existing environment variables always win so a CI job can override any
 * value without editing the file. No dependency: the parser is twenty
 * lines and the format this repo's .env.example uses is that simple.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

let loaded = false;

/** The first .env that exists: the process working directory first, then the repo file this loader lives in. */
function dotEnvCandidates(): string[] {
  const candidates = [resolve(process.cwd(), '.env')];
  try {
    candidates.push(fileURLToPath(new URL('../../.env', import.meta.url)));
  } catch {
    // import.meta.url is unavailable under some bundlings; the cwd candidate stands.
  }
  return candidates;
}

export function loadDotEnv(): void {
  if (loaded) {
    return;
  }
  loaded = true;
  const path = dotEnvCandidates().find((candidate) => {
    try {
      readFileSync(candidate, 'utf8');
      return true;
    } catch {
      return false;
    }
  });
  if (!path) {
    // CI provides the environment through the job's env block instead of a
    // .env file; only fail when nothing would configure the pools.
    if (process.env.DATABASE_URL && process.env.PLATFORM_DATABASE_URL && process.env.JWT_SECRET) {
      return;
    }
    throw new Error('.env not found and DATABASE_URL/PLATFORM_DATABASE_URL/JWT_SECRET are not set: run the suites from loyalty-api with the compose .env present, or provide the environment');
  }
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const separator = trimmed.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}
