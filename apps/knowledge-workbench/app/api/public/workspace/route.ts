import {env} from "cloudflare:workers";
import {context,fail,ok,parseRow} from "../../../../lib/server";
import {publicEntries} from "../../../../lib/public-snapshot";
export const dynamic="force-dynamic";
export async function GET(){try{if(!env.DB)throw new Error("503|公开资料服务尚未就绪");const saved:any=await env.DB.prepare("SELECT data,published_at FROM public_snapshot WHERE id='published'").first();return ok({records:saved?publicEntries(JSON.parse(saved.data)):[],files:[],publishedAt:saved?.published_at||null,mode:"public"});}catch(e){return fail(e);}}
export async function POST(request:Request){try{const {owner,db}=await context(request,true);const all=await db.prepare("SELECT * FROM records WHERE owner=? ORDER BY updated_at DESC").bind(owner).all();const records=publicEntries(all.results.map(parseRow)),now=new Date().toISOString();await db.prepare("INSERT INTO public_snapshot(id,data,published_at) VALUES('published',?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,published_at=excluded.published_at").bind(JSON.stringify(records),now).run();return ok({count:records.length,publishedAt:now});}catch(e){return fail(e);}}
