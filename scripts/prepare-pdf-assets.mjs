import {cp, mkdir} from 'node:fs/promises';
import {join, resolve} from 'node:path';

const root = resolve(import.meta.dirname, '..');
const vendor = join(root, 'web', 'vendor');
const pdfjs = join(root, 'node_modules', 'pdfjs-dist');
const pdfLib = join(root, 'node_modules', 'pdf-lib');

await Promise.all([
  mkdir(join(vendor, 'pdfjs'), {recursive: true}),
  mkdir(join(vendor, 'pdf-lib'), {recursive: true})
]);

await Promise.all([
  ...['LICENSE', 'cmaps', 'standard_fonts', 'wasm'].map(name =>
    cp(join(pdfjs, name), join(vendor, 'pdfjs', name), {recursive: true})
  ),
  ...['pdf.min.mjs', 'pdf.worker.min.mjs'].map(name =>
    cp(join(pdfjs, 'legacy', 'build', name), join(vendor, 'pdfjs', name))
  ),
  cp(join(pdfLib, 'LICENSE.md'), join(vendor, 'pdf-lib', 'LICENSE.md')),
  cp(join(pdfLib, 'dist', 'pdf-lib.min.js'), join(vendor, 'pdf-lib', 'pdf-lib.min.js'))
]);
