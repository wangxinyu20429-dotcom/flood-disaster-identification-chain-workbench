import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
const deps=path.resolve(process.env.WORKBENCH_DEPS || path.join(root,'apps/knowledge-workbench/node_modules'));
const {build}=createRequire(import.meta.url)(path.join(deps,'esbuild'));
await build({absWorkingDir:root,entryPoints:['replica-entry.tsx'],outfile:'replica-app.js',bundle:true,minify:true,platform:'browser',jsx:'automatic',nodePaths:[deps],define:{'process.env.NODE_ENV':'"production"'}});

