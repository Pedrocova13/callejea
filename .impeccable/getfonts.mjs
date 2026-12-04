import { readFileSync, writeFileSync } from 'node:fs';
const css = readFileSync('.impeccable/fonts.css', 'utf8');
const blocks = [...css.matchAll(/\/\* (latin(?:-ext)?) \*\/\s*@font-face \{([^}]*)\}/g)];
let out = '';
for (const [, subset, body] of blocks) {
  const fam = body.match(/font-family: '([^']+)'/)[1];
  const w = body.match(/font-weight: (\d+)/)[1];
  const url = body.match(/url\((https:[^)]+)\)/)[1];
  const range = body.match(/unicode-range: ([^;]+)/)[1];
  const file = `${fam.toLowerCase().replace(/ /g, '-')}-${w}-${subset}.woff2`;
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  writeFileSync(`assets/fonts/${file}`, buf);
  out += `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:swap;src:url(assets/fonts/${file}) format('woff2');unicode-range:${range}}\n`;
}
writeFileSync('.impeccable/fontface.css', out);
console.log(blocks.length, 'fonts');
