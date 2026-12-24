import type {Entry} from "./domain";
import {isCuratedKnowledge} from './knowledge-workflow.ts';
import type {KnowledgeData} from './domain';
export function publicEntries(records:Entry[]){const reviewed=new Set(records.filter(r=>r.type==='knowledge'&&!r.deletedAt&&isCuratedKnowledge(r.data as KnowledgeData)).map(r=>r.id));return records.filter(r=>!r.deletedAt&&!r.data.demo&&(r.type!=='knowledge'||reviewed.has(r.id))&&(r.type!=='trial'||reviewed.has((r.data as any).knowledgeId))).map(r=>{const copy=structuredClone(r);if(copy.type==="case"){const d=copy.data as import("./domain").CaseData;delete d.reviewedNetwork;delete d.spatialStudy;}if(copy.type==="source"){const data=copy.data as any;data.files=[];data.localFiles=[];}return copy;});}
