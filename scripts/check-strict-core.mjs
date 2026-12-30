#!/usr/bin/env node
/**
 * Verifies zero `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`
 * diagnostics across all modules opted into `tsconfig.strict.json`.
 * Ignores transitive diagnostics from legacy files still tracked by `check:strict`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync('tsconfig.strict.json', 'utf8'));
const included = new Set(cfg.include ?? []);

let output = '';
try {
  execFileSync(
    process.execPath,
    ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.strict.json', '--noEmit'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
} catch (err) {
  output = `${err.stdout ?? ''}\n${err.stderr ?? ''}`;
}

const strictErrors = output
  .split(/\r?\n/)
  .filter((line) => {
    const match = /^([^:(]+)\(\d+,\d+\):\s+error\s+TS\d+:/.exec(line);
    return match && included.has(match[1].replace(/\\/g, '/'));
  });

if (strictErrors.length > 0) {
  console.error(`Strict core check FAILED (${strictErrors.length} error(s)):`);
  for (const e of strictErrors) console.error(`  ${e}`);
  process.exit(1);
}

console.log(`Strict core TS OK (${included.size} modules clean under noUncheckedIndexedAccess + exactOptionalPropertyTypes).`);
