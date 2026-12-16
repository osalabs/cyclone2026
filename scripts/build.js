import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const options = { bundle: true, write: false, minify: true, target: 'es2022' };
const [script, style, html, ...licenses] = await Promise.all([
  build({ ...options, entryPoints: ['src/main.js'], format: 'iife' }),
  build({ ...options, entryPoints: ['styles/main.css'], loader: { '.woff2': 'dataurl' } }),
  readFile('index.html', 'utf8'),
  ...['LICENSE', 'vendor/three-LICENSE.txt', 'vendor/barlow-LICENSE.txt',
    'vendor/barlow-condensed-LICENSE.txt', 'vendor/archivo-black-LICENSE.txt']
    .map(path => readFile(path, 'utf8')),
]);

const standalone = html
  .replace('<link rel="stylesheet" href="styles/main.css">', () => '<style>' + style.outputFiles[0].text + '</style>')
  .replace('<script type="module" src="src/main.js"></script>', () => '<script>' + script.outputFiles[0].text + '</script>')
  .replace('</body>', () => '<!--\n' + licenses.join('\n\n').replaceAll('-->', '-- >') + '\n-->\n</body>');
if (standalone.includes('src="src/') || standalone.includes('href="styles/')) {
  throw new Error('A local entry was not bundled. Check the script and stylesheet tags in index.html.');
}
await mkdir('dist', { recursive: true });
await writeFile('dist/Cyclone-2026.html', standalone);
console.log('Built dist/Cyclone-2026.html');
