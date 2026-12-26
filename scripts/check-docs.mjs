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
const PATH_RE = /`((?:src|docs|scripts|\.github)\/[A-Za-z0-9._/\-[\]]+)`/g;
const SCRIPT_RE = /`npm run ([A-Za-z0-9:_-]+)/g;
const SKIP_PATH_PATTERNS = [/\.\.\./, /\*/, /<[^>]+>/, /YYYY/, /NNN/, /\$|%/, /\/$/];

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
    PATH_RE.lastIndex = 0;
    while ((m = PATH_RE.exec(line)) !== null) {
      const candidate = m[1].replace(/[.,;:]+$/, '');
      if (SKIP_PATH_PATTERNS.some((re) => re.test(candidate))) continue;
      if (HISTORICAL_HINT_RE.test(line)) continue;
      const target = path.join(ROOT, candidate);
      if (!fs.existsSync(target)) {
        errors.push(`${rel}:${i + 1}: broken path reference \`${candidate}\``);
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
