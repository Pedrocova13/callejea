// Copia a dist/ solo lo que se publica (sin tests, docs ni scripts).
import { cpSync, existsSync, rmSync } from 'node:fs';

const files = ['index.html', 'styles.css', 'sw.js', 'manifest.webmanifest', 'robots.txt', 'sitemap.xml', '_headers', 'assets', 'src']; // functions/ lo compila Pages desde la raíz: copiarlo lo publicaría como archivos
rmSync('dist', { recursive: true, force: true });
const copied = files.filter((f) => existsSync(f));
for (const f of copied) cpSync(f, `dist/${f}`, { recursive: true });
console.log(`dist/ listo: ${copied.join(', ')}`);
