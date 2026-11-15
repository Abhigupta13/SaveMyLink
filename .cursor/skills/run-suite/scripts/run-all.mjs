// Runs every pre-production step and always prints a summary.
// npm run suite stops at the first failure, which hides later problems.
import { spawn } from 'node:child_process';

const steps = [
  ['typecheck', 'npm', ['run', 'typecheck']],
  ['backend', 'npm', ['run', 'test:backend']],
  ['frontend', 'npm', ['run', 'test:frontend']],
  ['lint', 'npm', ['run', 'lint:budget']],
];

function run(name, cmd, args) {
  process.stdout.write(`\n===== SUITE ${name} =====\n`);
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: 'inherit', shell: true });
    child.on('error', (err) => {
      process.stderr.write(`${err.message}\n`);
      process.stdout.write(`===== SUITE ${name} exit 1 =====\n`);
      resolve(1);
    });
    child.on('exit', (code, signal) => {
      const status = code ?? 1;
      const extra = signal ? ` signal ${signal}` : '';
      process.stdout.write(`===== SUITE ${name} exit ${status}${extra} =====\n`);
      resolve(status);
    });
  });
}

const results = [];
for (const [name, cmd, args] of steps) {
  results.push([name, await run(name, cmd, args)]);
}

process.stdout.write('\n===== SUITE SUMMARY =====\n');
for (const [name, code] of results) {
  process.stdout.write(`${name} ${code}\n`);
}
process.exit(results.some(([, code]) => code !== 0) ? 1 : 0);
