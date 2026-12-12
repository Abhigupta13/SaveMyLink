// Pre-production checks plus `next build`. Runs every step even if one fails.
// Use via .cursor/skills/deploy-ready — do not use `npm run suite` alone for a ship verdict.
import { spawn } from 'node:child_process';

const steps = [
  ['typecheck', 'npm', ['run', 'typecheck']],
  ['backend', 'npm', ['run', 'test:backend']],
  ['frontend', 'npm', ['run', 'test:frontend']],
  ['lint', 'npm', ['run', 'lint:budget']],
  ['build', 'npm', ['run', 'build']],
];

function run(name, cmd, args) {
  process.stdout.write(`\n===== DEPLOY-READY ${name} =====\n`);
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: 'inherit', shell: true });
    child.on('error', (err) => {
      process.stderr.write(`${err.message}\n`);
      process.stdout.write(`===== DEPLOY-READY ${name} exit 1 =====\n`);
      resolve(1);
    });
    child.on('exit', (code, signal) => {
      const status = code ?? 1;
      const extra = signal ? ` signal ${signal}` : '';
      process.stdout.write(`===== DEPLOY-READY ${name} exit ${status}${extra} =====\n`);
      resolve(status);
    });
  });
}

const results = [];
for (const [name, cmd, args] of steps) {
  results.push([name, await run(name, cmd, args)]);
}

const ok = results.every(([, code]) => code === 0);

process.stdout.write('\n===== DEPLOY-READY SUMMARY =====\n');
for (const [name, code] of results) {
  process.stdout.write(`${name} ${code}\n`);
}
process.stdout.write(`verdict ${ok ? 'deploy-ready' : 'blocked'}\n`);
process.exit(ok ? 0 : 1);