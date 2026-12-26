// Checks docs/inherited/MIGRATION-REGISTER.md against the repository. Run: npm run verify:migration
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const text = readFileSync('docs/inherited/MIGRATION-REGISTER.md', 'utf8');
const rows = text.split('\n').filter((l) => /^\| \d+ \|/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
const strip = (s) => s.replace(/`/g, '');
const problems = [];
const kinds = ['Identical', 'Modified', 'Relocated', 'Replaced by Imprint equivalent', 'Omitted'];
const counts = Object.fromEntries(kinds.map((k) => [k, 0]));
const seen = new Set();
for (const [n, orig, disposition, dest, archive, , , hash] of rows) {
  const original = strip(orig);
  if (seen.has(original)) problems.push(`duplicate original ${original}`);
  seen.add(original);
  if (!(disposition in counts)) { problems.push(`row ${n}: unknown disposition ${disposition}`); continue; }
  counts[disposition]++;
  const sum = strip(hash);
  const dests = strip(dest).split(', ').filter(Boolean);
  const arc = strip(archive);
  if (disposition === 'Omitted' && dests.length) problems.push(`row ${n}: omitted file has a destination`);
  if (disposition !== 'Omitted') for (const d of dests) if (!existsSync(d)) problems.push(`row ${n}: missing destination ${d}`);
  if (disposition === 'Omitted' || disposition === 'Replaced by Imprint equivalent' || (disposition === 'Relocated' && arc)) {
    if (!arc || !existsSync(arc)) problems.push(`row ${n}: missing archive copy ${arc}`);
    else if (sha(arc) !== sum) problems.push(`row ${n}: archive copy differs from original`);
  }
  if (disposition === 'Identical' && existsSync(dests[0]) && sha(dests[0]) !== sum) problems.push(`row ${n}: ${dests[0]} differs from original`);
  if (disposition === 'Relocated' && !arc && existsSync(dests[0]) && sha(dests[0]) !== sum) problems.push(`row ${n}: ${dests[0]} differs from original`);
  if (disposition === 'Omitted' && arc.includes('.github/') && !arc.startsWith('docs/inherited/')) problems.push(`row ${n}: archived workflow is active`);
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
if (total !== 45) problems.push(`expected 45 rows, found ${total}`);
const header = /Totals: (.*) = (\d+)\./.exec(text);
if (!header || Number(header[2]) !== total) problems.push('header total does not match rows');
for (const k of kinds) if (header && !header[1].includes(`${k} ${counts[k]}`)) problems.push(`header count for ${k} does not match ${counts[k]}`);
if (existsSync('.github/workflows/prototype.yml') || existsSync('.github/workflows/workspace.yml') || existsSync('.github/workflows/windows-desktop.yml')) problems.push('an archived workflow is active');
console.log(JSON.stringify({ rows: total, counts }));
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('migration register OK');
