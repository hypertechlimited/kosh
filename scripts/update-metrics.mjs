import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, exts, out);
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

const srcFiles = walk(path.join(ROOT, 'src'), ['.ts', '.tsx']);
const testFiles = srcFiles.filter((f) => f.endsWith('.test.ts'));
const nonTestFiles = srcFiles.filter((f) => !f.endsWith('.test.ts'));

let totalLoc = 0;
const largest = [];
let rawInput = 0;
let rawSelect = 0;
let rawTextarea = 0;
let textField = 0;
let selectField = 0;
let textareaField = 0;
let statusLabel = 0;
let buttonPrim = 0;

for (const file of nonTestFiles) {
  const src = fs.readFileSync(file, 'utf8');
  const lines = src.split('\n').length;
  totalLoc += lines;
  largest.push({ file: path.relative(ROOT, file).replace(/\\/g, '/'), lines });
  if (file.endsWith('.tsx')) {
    rawInput += (src.match(/<input\b/g) || []).length;
    rawSelect += (src.match(/<select\b/g) || []).length;
    rawTextarea += (src.match(/<textarea\b/g) || []).length;
    textField += (src.match(/<TextField\b/g) || []).length;
    selectField += (src.match(/<SelectField\b/g) || []).length;
    textareaField += (src.match(/<TextareaField\b/g) || []).length;
    statusLabel += (src.match(/<StatusLabel\b/g) || []).length;
    buttonPrim += (src.match(/<Button\b/g) || []).length;
  }
}

largest.sort((a, b) => b.lines - a.lines);

const report = {
  runtimeDeps: Object.keys(pkg.dependencies || {}).length,
  devDeps: Object.keys(pkg.devDependencies || {}).length,
  sourceFiles: nonTestFiles.length,
  testFiles: testFiles.length,
  sourceLines: totalLoc,
  primitives: {
    Button: buttonPrim,
    TextField: textField,
    SelectField: selectField,
    TextareaField: textareaField,
    StatusLabel: statusLabel,
    rawInput,
    rawSelect,
    rawTextarea,
  },
  largestFiles: largest.slice(0, 8),
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Kosh live metrics (from source tree):`);
  console.log(`  dependencies: ${report.runtimeDeps} | devDependencies: ${report.devDeps}`);
  console.log(`  source files: ${report.sourceFiles} (${report.sourceLines} lines) | test files: ${report.testFiles}`);
  console.log(
    `  primitives: Button=${buttonPrim} TextField=${textField} SelectField=${selectField} TextareaField=${textareaField} StatusLabel=${statusLabel}`
  );
  console.log(`  raw form controls: <input>=${rawInput} <select>=${rawSelect} <textarea>=${rawTextarea}`);
  console.log(`  largest non-test files:`);
  for (const item of report.largestFiles) {
    console.log(`    ${item.lines.toString().padStart(5)}  ${item.file}`);
  }
}
