import fs from 'node:fs/promises';
import {extractKnowledge} from '../lib/extraction/engine.ts';
const args=process.argv.slice(2),inputPath=args[args.indexOf('--input')+1],outputPath=args[args.indexOf('--out')+1];
if(!args.includes('--input')||!args.includes('--out'))throw new Error('Usage: node scripts/run-knowledge-extraction.mjs --input input.json --out run.json (Node 24+)');
const data=JSON.parse(await fs.readFile(inputPath,'utf8'));const run=await extractKnowledge(data.input||data);
await fs.writeFile(outputPath,JSON.stringify(run,null,2));console.log(JSON.stringify({engine:run.engine,inputHash:run.inputHash,statistics:run.statistics,note:'Functional baseline only; candidate counts are not precision or recall.'},null,2));
