// Boot smoke: the qualification step that compile checks cannot replace.
// A green build with 107 tests still shipped a Nest DI break once, because
// interface-typed constructor dependencies fail only at runtime. This
// boots the built app in api mode on an ephemeral port, polls /v1/health,
// and fails the moment the boot log shows a dependency-resolution error.
// Run after pnpm build, before claiming a plan done:
//   node scripts/boot-smoke.mjs
import { spawn } from 'node:child_process';

const port = 38000 + (process.pid % 2000);
const child = spawn('node', ['dist/main.js'], {
  env: { ...process.env, RUN_MODE: 'api', PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let bootLog = '';
child.stderr.on('data', (chunk) => {
  bootLog += String(chunk);
});
child.stdout.on('data', (chunk) => {
  bootLog += String(chunk);
});

const deadline = Date.now() + 20000;
const failures = () => {
  if (/can't resolve dependencies|UnknownDependenciesException/i.test(bootLog)) {
    return 'Nest dependency resolution failed at boot';
  }
  return null;
};

let lastError = null;
while (Date.now() < deadline) {
  const failure = failures();
  if (failure) {
    console.error(`BOOT SMOKE FAIL: ${failure}`);
    console.error(bootLog.split('\n').filter((l) => /error|can't resolve/i.test(l)).slice(0, 4).join('\n'));
    child.kill();
    process.exit(1);
  }
  try {
    const response = await fetch(`http://localhost:${port}/v1/health`);
    if (response.ok) {
      const body = await response.text();
      console.log(`boot smoke ok: /v1/health ${body}`);
      child.kill();
      process.exit(0);
    }
  } catch (error) {
    lastError = error;
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
}

console.error(`BOOT SMOKE FAIL: the app did not become healthy within 20 s${lastError ? ` (last poll error: ${lastError.message})` : ''}`);
child.kill();
process.exit(1);
