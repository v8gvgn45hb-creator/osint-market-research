// Puts the parts together into one file, ../index.html, that works offline apart from the three.js library.
import { readFileSync, writeFileSync } from 'node:fs';
const r = f => readFileSync(new URL(f, import.meta.url), 'utf8');
let page = r('page.html');
for (const [k, f] of [['SHAPE', 'shape.js'], ['READERS', 'readers.js'], ['FOLDS', 'folds.b64']]) page = page.replace(`/*${k}*/`, () => r(f).trim());
page = page.replace('/*MINE*/', '');
writeFileSync(new URL('../index.html', import.meta.url), page);
console.log('index.html', (page.length / 1024 | 0) + ' KB');
