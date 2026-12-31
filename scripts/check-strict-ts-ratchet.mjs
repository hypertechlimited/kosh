#!/usr/bin/env node
/**
 * Decreasing-only strict TypeScript ratchet.
 * Tracks diagnostics under `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`
 * so zero new strict-type violations can enter while Wave B/C/D burn them down to 0.
 */
import { execFileSync } from 'node:child_process';

// Decreasing-only baselines (updated after decomposition and core fixes). Never raise.
const NO_UNCHECKED_INDEXED_BASELINE = 670;
const EXACT_OPTIONAL_PROPS_BASELINE = 240;

function countFlagErrors(flag) {
  try {
    execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', flag], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return 0;
  } catch (err) {
    const out = `${err.stdout ?? ''}\n${err.stderr ?? ''}`;
    const matches = out.match(/error TS\d+:/g);
    return matches ? matches.length : 1;
  }
}

const unchecked = countFlagErrors('--noUncheckedIndexedAccess');
const exactOpt = countFlagErrors('--exactOptionalPropertyTypes');

let failed = false;
if (unchecked > NO_UNCHECKED_INDEXED_BASELINE) {
  console.error(
    `[strict-ts] --noUncheckedIndexedAccess regressed: ${unchecked} > ${NO_UNCHECKED_INDEXED_BASELINE}`
  );
  failed = true;
}
if (exactOpt > EXACT_OPTIONAL_PROPS_BASELINE) {
  console.error(
    `[strict-ts] --exactOptionalPropertyTypes regressed: ${exactOpt} > ${EXACT_OPTIONAL_PROPS_BASELINE}`
  );
  failed = true;
}

if (failed) process.exit(1);
console.log(
  `Strict TS ratchet OK (noUncheckedIndexedAccess: ${unchecked}/${NO_UNCHECKED_INDEXED_BASELINE} · exactOptionalPropertyTypes: ${exactOpt}/${EXACT_OPTIONAL_PROPS_BASELINE}).`
);
