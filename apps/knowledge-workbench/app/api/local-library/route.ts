import {context,fail,ok,parseRow,validate} from "../../../lib/server";
import {DEVICE_NAME,LIBRARY_DIR} from "../../../lib/device-paths";
import {CORE_STUDY_AREA_RULES} from "../../../lib/zotero-collections";
import {planLocalLibrarySync,type ScannedLibraryFile} from "../../../lib/local-library-sync";

export const dynamic="force-dynamic";

export async function GET(request:Request){
 try{
  await context(request);
  return ok({
   workbenchRoot:DEVICE_NAME,
   libraryDir:LIBRARY_DIR,
   recommendedPath:`<你的资料库根目录>/${DEVICE_NAME}/${LIBRARY_DIR}`,
   folders:CORE_STUDY_AREA_RULES.map(({key,label,matchers})=>({key,label,matchers})),
  });
 }catch(e){return fail(e);}
}

export async function POST(request:Request){
 try{
  const {owner,db}=await context(request,true);
  const raw=await request.text();
  if(raw.length>4000000)throw new Error("413|本地目录扫描清单过大，请分批同步");
  const body=JSON.parse(raw) as any;
  if(!Array.isArray(body?.files))throw new Error("400|缺少扫描到的本地文件列表 files");
  const dryRun=Boolean(body?.dryRun);

  const rows=await db.prepare("SELECT * FROM records WHERE owner=? AND type IN ('source','case') AND deleted_at IS NULL").bind(owner).all();
  const parsed=rows.results.map(parseRow);
  const sources=parsed.filter(r=>r.type==="source");
  const cases=parsed.filter(r=>r.type==="case");

  const now=new Date().toISOString();
  const plan=planLocalLibrarySync(body.files as ScannedLibraryFile[],sources,cases,now);

  if(!dryRun){
   const stmts:any[]=[];
   for(const item of plan.toCreate){
    validate("source",item.data);
    const json=JSON.stringify(item.data);
    stmts.push(
     db.prepare("INSERT OR IGNORE INTO records(owner,id,type,data,version,created_at,updated_at) VALUES(?,?,?,?,1,?,?)")
      .bind(owner,item.id,"source",json,now,now),
     db.prepare("INSERT OR IGNORE INTO revisions VALUES(?,?,1,?,?,?)")
      .bind(owner,item.id,json,"本地资料库文件夹扫描登记",now),
    );
   }
   for(const item of plan.toUpdate){
    validate("source",item.data);
    const json=JSON.stringify(item.data);
    const nextV=item.version+1;
    stmts.push(
     db.prepare("UPDATE records SET data=?,version=?,updated_at=? WHERE owner=? AND id=? AND version=?")
      .bind(json,nextV,now,owner,item.id,item.version),
     db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,?)")
      .bind(owner,item.id,nextV,json,"本地资料库文件夹同步更新",now),
    );
   }
   for(let i=0;i<stmts.length;i+=40){
    await db.batch(stmts.slice(i,i+40));
   }
  }

  return ok({
   dryRun,
   libraryDir:LIBRARY_DIR,
   created:plan.toCreate.length,
   updated:plan.toUpdate.length,
   skipped:plan.skipped.length,
   details:{
    toCreate:plan.toCreate.slice(0,50).map(x=>({id:x.id,title:x.data.title,eventIds:x.eventIds})),
    toUpdate:plan.toUpdate.slice(0,50).map(x=>({id:x.id,title:x.data.title,eventIds:x.eventIds})),
    skipped:plan.skipped.slice(0,50),
   },
  });
 }catch(e){return fail(e);}
}
