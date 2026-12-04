// Genererar precache.js (filerna som service workern sparar för offline-läge)
// och skriver in versionen i sw.js.
// Kör: npm run build
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const files = [
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  ...readdirSync(join(root, 'js')).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
  'data/sverige.json',
  ...readdirSync(join(root, 'icons')).map((f) => `icons/${f}`),
  ...readdirSync(join(root, 'ljud')).map((f) => `ljud/${f}`),
  ...readdirSync(join(root, 'fonts')).filter((f) => f.endsWith('.woff2')).map((f) => `fonts/${f}`),
].sort();

const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
const version = hash.digest('hex').slice(0, 12);

writeFileSync(
  join(root, 'precache.js'),
  '// Genererad av scripts/build.mjs, redigera inte för hand.\n' +
    `self.PRECACHE_VERSION = '${version}';\n` +
    `self.PRECACHE_FILES = ${JSON.stringify(files, null, 0).replace(/","/g, '",\n  "').replace('["', '[\n  "').replace('"]', '"\n]')};\n`,
);

// Versionen skrivs in i sw.js så att filen ändras och webbläsaren hittar uppdateringen.
const swPath = join(root, 'sw.js');
const sw = readFileSync(swPath, 'utf8');
const swNew = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
if (swNew === sw && !sw.includes(`'${version}'`)) throw new Error('sw.js saknar raden const VERSION');
writeFileSync(swPath, swNew);

console.log(`${files.length} filer i precache, version ${version}`);
