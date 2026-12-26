import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const validScripts = new Set(Object.keys(pkg.scripts || {}));

const docFiles = [path.join(ROOT, 'README.md'), path.join(ROOT, 'CHANGELOG.md')];
function collectMarkdown(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectMarkdown(full);
    else if (entry.name.endsWith('.md')) docFiles.push(full);
  }
}
collectMarkdown(path.join(ROOT, 'docs'));

const errors = [];
const PATH_RE =
  /`((?:src|docs|scripts|\.github)\/[A-Za-z0-9._/\-[\]]+|server\.ts|vite\.config\.ts|eslint\.config\.js|package\.json)`/g;
const SCRIPT_RE = /`npm run ([A-Za-z0-9:_-]+)/g;
const SYMBOL_RE = /`([A-Za-z_$][A-Za-z0-9_$]*)`/g;
const SKIP_PATH_PATTERNS = [/\.\.\./, /\*/, /<[^>]+>/, /YYYY/, /NNN/, /\$|%/, /\/$/];

// Symbol drift check: a camelCase/PascalCase identifier in backticks on the
// same line as a repo path must actually occur in one of those files (e.g.
// "`buildCbmsPayload` (`src/core/ird/...ts`)" — paths can exist while the
// cited function lives elsewhere). Snake_case tokens (storage keys,
// constants), all-lowercase words, and common tech nouns are not symbols.
const NON_SYMBOL_TOKENS = new Set([
  'GitHub',
  'IndexedDB',
  'JavaScript',
  'TypeScript',
  'localStorage',
  'sessionStorage',
  'React',
  'WebCrypto',
  'ServiceWorker',
  'NaN',
  'Infinity',
]);
function looksLikeSymbol(tok) {
  if (tok.includes('_') || NON_SYMBOL_TOKENS.has(tok)) return false;
  return tok.length >= 3 && /[a-z]/.test(tok) && /[A-Z]/.test(tok);
}
const fileTextCache = new Map();
function readCached(relPath) {
  if (!fileTextCache.has(relPath)) {
    fileTextCache.set(relPath, fs.readFileSync(path.join(ROOT, relPath), 'utf8'));
  }
  return fileTextCache.get(relPath);
}

// Legacy historical names explicitly cited as "removed" or "renamed from" are allowed inside quotes on the same line
const HISTORICAL_HINT_RE = /renamed|replaced|removed|previously|formerly|old |deleted|missing|->|→/i;

for (const file of docFiles) {
  if (!fs.existsSync(file)) continue;
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const lines = fs.readFileSync(file, 'utf8').split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Disallow leftover diagnostic commit noise in CHANGELOG.md
    if (rel === 'CHANGELOG.md' && /TEMPORARY diagnostic/i.test(line)) {
      errors.push(`${rel}:${i + 1}: stray TEMPORARY diagnostic entry in CHANGELOG.md`);
    }

    // Check npm run <script> references
    SCRIPT_RE.lastIndex = 0;
    let m;
    while ((m = SCRIPT_RE.exec(line)) !== null) {
      const scriptName = m[1];
      if (!validScripts.has(scriptName)) {
        errors.push(`${rel}:${i + 1}: unknown npm script \`npm run ${scriptName}\``);
      }
    }

    // Check backticked repository file paths
    const pathsOnLine = [];
    PATH_RE.lastIndex = 0;
    while ((m = PATH_RE.exec(line)) !== null) {
      const candidate = m[1].replace(/[.,;:]+$/, '');
      if (SKIP_PATH_PATTERNS.some((re) => re.test(candidate))) continue;
      if (HISTORICAL_HINT_RE.test(line)) continue;
      const target = path.join(ROOT, candidate);
      if (!fs.existsSync(target)) {
        errors.push(`${rel}:${i + 1}: broken path reference \`${candidate}\``);
      } else {
        pathsOnLine.push(candidate);
      }
    }

    // Check backticked symbols against the files they are CITED with.
    // A symbol counts as cited only when a code path sits adjacent to it on
    // the line with nothing but separators (or the word "in") between them:
    //   "`buildCbmsPayload` (`src/...`)" / "`fn` in `src/...`"  (path follows)
    //   "`src/...` (`nextSeq`)" / "`src/a.ts` / `src/b.ts` (`fn`)" (path(s) precede)
    // Symbols merely mentioned in prose on a line that also contains
    // unrelated paths are not citations and are not checked.
    const codePaths = pathsOnLine.filter((p) => !p.startsWith('docs/'));
    if (codePaths.length > 0 && !HISTORICAL_HINT_RE.test(line)) {
      const pathSpans = [];
      PATH_RE.lastIndex = 0;
      let pm;
      while ((pm = PATH_RE.exec(line)) !== null) {
        const candidate = pm[1].replace(/[.,;:]+$/, '');
        if (codePaths.includes(candidate)) {
          pathSpans.push({ start: pm.index, end: pm.index + pm[0].length, candidate });
        }
      }
      const SEP_GAP_RE = /^[\s(`]*$/;
      const IN_GAP_RE = /^[\s(`]*in[\s(`]*$/i;
      SYMBOL_RE.lastIndex = 0;
      let sm;
      while ((sm = SYMBOL_RE.exec(line)) !== null) {
        const tok = sm[1];
        if (!looksLikeSymbol(tok)) continue;
        const symStart = sm.index;
        const symEnd = sm.index + sm[0].length;
        const following = pathSpans.find((s) => {
          if (s.start < symEnd) return false;
          const gap = line.slice(symEnd, s.start);
          return SEP_GAP_RE.test(gap) || IN_GAP_RE.test(gap);
        });
        if (following) {
          if (!readCached(following.candidate).includes(tok)) {
            errors.push(
              `${rel}:${i + 1}: symbol \`${tok}\` not found in ${following.candidate}`
            );
          }
          continue;
        }
        // Preceding citation: nearest path with a separator-only gap, plus
        // any path chained before it by separator-only gaps ("/", ",").
        let cited = null;
        for (let idx = pathSpans.length - 1; idx >= 0; idx -= 1) {
          const s = pathSpans[idx];
          if (s.end > symStart) continue;
          const gap = line.slice(s.end, symStart);
          if (SEP_GAP_RE.test(gap)) {
            cited = [s.candidate];
            for (let j = idx - 1; j >= 0; j -= 1) {
              const chainGap = line.slice(pathSpans[j].end, pathSpans[j + 1].start);
              if (!/^[\s|&,/:;-]*$/.test(chainGap)) break;
              cited.push(pathSpans[j].candidate);
            }
          }
          break;
        }
        if (cited && !cited.some((c) => readCached(c).includes(tok))) {
          errors.push(`${rel}:${i + 1}: symbol \`${tok}\` not found in ${cited.join(', ')}`);
        }
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`Doc integrity check failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`check-docs: OK (${docFiles.length} markdown files verified)`);
