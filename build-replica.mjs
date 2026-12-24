import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from './apps/knowledge-workbench/node_modules/esbuild/lib/main.js';

const base=path.dirname(fileURLToPath(import.meta.url));
const original=path.resolve(base,'./apps/knowledge-workbench');
const runtime=path.join(base,'replica-runtime.ts');

await build({
 absWorkingDir:base,
 entryPoints:['replica-entry.tsx'],
 outfile:'replica-app.js',
 bundle:true,
 minify:true,
 platform:'browser',
 supported:{'template-literal':false},
 jsx:'automatic',
 nodePaths:[path.join(original,'node_modules')],
 define:{'process.env.NODE_ENV':'"production"'},
});

const dest=path.join(base,'replica-server.mjs');
const bundle=await build({
 write:false,
 absWorkingDir:base,
 entryPoints:['replica-server-entry.ts'],
 outfile:'replica-server.mjs',
 bundle:true,
 platform:'node',
 format:'esm',
 target:'node24',
 nodePaths:[path.join(original,'node_modules')],
 plugins:[{
  name:'standalone-adapters',
  setup(b){
   b.onResolve({filter:/^cloudflare:workers$/},()=>({path:runtime}));
   b.onLoad({filter:/[\\/]lib[\\/]server\.ts$/},({path:p})=>{
    let contents=fs.readFileSync(p,'utf8')
     .replace('import {getChatGPTUser} from "../app/chatgpt-auth";','')
     .replace('import {isSiteOwner} from "./site-owner";','');
    const start=contents.indexOf('export async function context(');
    const end=contents.indexOf('\nexport const fail=',start);
    contents=contents.slice(0,start)+'export {contextAuth as context} from '+JSON.stringify(runtime)+';'+contents.slice(end);
    return {contents,loader:'ts',resolveDir:path.dirname(p)};
   });
  },
 }],
});

// Keep replica-server.mjs decoupled from private research seed corpora by default.
// Pass PRESERVE_LEGACY_SEED=1 only if explicitly rebuilding an archival owner bundle.
let code=bundle.outputFiles[0].text;
const seed=/^var zhengzhou_literature_seed_default = \{[\s\S]*?^\};/m;
if(process.env.PRESERVE_LEGACY_SEED==='1'&&fs.existsSync(dest)&&JSON.parse(fs.readFileSync(path.join(original,'lib/extraction/zhengzhou-literature-seed.json'),'utf8')).input.materials.length===0){
 const previous=fs.readFileSync(dest,'utf8').replaceAll('\r\n','\n').match(seed);
 if(!previous||!seed.test(code))throw Error('试跑材料位置改变，暂停覆盖服务端构建文件');
 code=code.replace(seed,()=>previous[0]);
}
fs.writeFileSync(dest,code);
console.log('工作台界面与 API 构建完成');
