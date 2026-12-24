import {context,fail,ok} from "../../../../lib/server";
import seed from "../../../../lib/extraction/zhengzhou-literature-seed.json";
export const dynamic="force-dynamic";
export async function GET(request:Request){try{await context(request);if(!seed.input.materials.length)throw new Error("404|仓库不包含研究原文语料，请导入本地PDF、MD或TXT；线上站点的试跑材料仍单独保管");return ok(seed);}catch(e){return fail(e);}}
