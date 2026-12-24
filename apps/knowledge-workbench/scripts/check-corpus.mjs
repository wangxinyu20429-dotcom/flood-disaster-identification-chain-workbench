import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {validateCorpusDocument,validateCorpusPackage,canAdoptCorpus,CORPUS_FORMAT} from '../lib/corpus-contract.ts';
const base={documentId:'synthetic',title:'仅供功能检查的虚构材料',sourceHash:'a'.repeat(64),sourceKind:'literature',status:'rules_scanned_all_text',coverage:{totalPages:2,readPages:0},overview:'',dataMethods:[],findings:[],limitations:[],knowledge:[]};
assert.throws(()=>validateCorpusDocument({...base,status:'semantic_read_complete'}));
assert.equal(validateCorpusDocument({...base,status:'semantic_read_partial',coverage:{totalPages:2,readPages:1,pagesInspected:[1],unreadPages:[2]}}).status,'semantic_read_partial');
assert.throws(()=>validateCorpusDocument({...base,coverage:{totalPages:2,readPages:2,pagesInspected:[1,1]}}));
const c={id:'test',title:'虚构测试',claim:'功能检查',cause:'x',effect:'y',relation:'触发',knowledgeClass:'conditional_rule',sourceStatementType:'analyst_hypothesis',conditions:[],scope:'不能用作研究证据',evidence:[{page:1,quote:'虚构引句仅测试字段'}]};
assert.throws(()=>validateCorpusDocument({...base,knowledge:[{...c,evidence:[]}]}));
assert.throws(()=>validateCorpusDocument({...base,knowledge:[{...c,evidence:[{page:3,quote:'越界'}]}]}));
assert.throws(()=>validateCorpusDocument({...base,knowledge:[{...c,evidence:[{page:1,quote:'x',sourceHash:'b'.repeat(64)}]}]}));
assert.equal(canAdoptCorpus({...c,knowledgeClass:'methodology'}),false);
assert.equal(canAdoptCorpus({...c,knowledgeClass:'event_observation'}),false);
assert.equal(canAdoptCorpus(c),true);
assert.throws(()=>validateCorpusPackage({format:CORPUS_FORMAT,documents:[base,base]}));
if(process.argv[2]){const raw=JSON.parse(await fs.readFile(process.argv[2],'utf8'));const p=validateCorpusPackage(raw,10000);console.log(JSON.stringify({validatedDocuments:p.documents.length,candidates:p.documents.reduce((n,d)=>n+d.knowledge.length,0)}));}
console.log('PASS corpus coverage, quote/locator/hash validation and knowledge-type separation; these checks do not measure extraction accuracy.');
