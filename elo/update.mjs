// Rebuilds the ratings table in the profile README. Run by .github/workflows/ratings.yml.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { buildRatings, renderSparkline, renderTable } from './elo.mjs';

const cacheFile = new URL('./cache.json', import.meta.url);
const chartsDir = new URL('./charts/', import.meta.url);
const readmeFile = new URL('../README.md', import.meta.url);

let cache = {};
try {
  cache = JSON.parse(await readFile(cacheFile, 'utf8'));
} catch {
  // first run: last season gets computed from scratch and saved
}

const now = new Date();
const { rows, debug } = await buildRatings(now, cache);
console.log(debug);

await mkdir(chartsDir, { recursive: true });
for (const r of rows) await writeFile(new URL(`${r.slug}.svg`, chartsDir), renderSparkline(r.path));

const table = renderTable(rows, now);
const readme = await readFile(readmeFile, 'utf8');
const pattern = /<!-- ratings:start -->[\s\S]*?<!-- ratings:end -->/;
if (!pattern.test(readme)) throw new Error('README is missing the <!-- ratings:start --> / <!-- ratings:end --> markers');
await writeFile(readmeFile, readme.replace(pattern, `<!-- ratings:start -->\n${table}\n<!-- ratings:end -->`));
await writeFile(cacheFile, JSON.stringify(cache) + '\n');
console.log(table);
