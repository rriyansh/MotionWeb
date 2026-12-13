import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

try {
  const message = readFileSync(process.argv[2]);
  const cleaned = execFileSync('git', ['stripspace', '--strip-comments'], {
    input: message,
    encoding: 'utf8',
  });
  if (!cleaned.trim()) {
    console.error('commit-msg: write a non-empty commit subject.');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`commit-msg: could not validate the message: ${error.message}`);
  process.exitCode = 1;
}
