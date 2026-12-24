import {cpSync,mkdirSync} from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..'),source=path.join(root,'node_modules/pdfjs-dist'),target=path.join(root,'public/vendor/pdfjs');
mkdirSync(target,{recursive:true});
for(const item of ['build/pdf.mjs','build/pdf.worker.min.mjs','cmaps','standard_fonts','LICENSE'])cpSync(path.join(source,item),path.join(target,item),{recursive:true});
console.log('Prepared local PDF.js assets (no remote CDN)');
