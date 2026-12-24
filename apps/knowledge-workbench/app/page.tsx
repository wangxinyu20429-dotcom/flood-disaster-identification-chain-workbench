import Workspace from "./workspace";
import { getChatGPTUser } from "./chatgpt-auth";
import {isSiteOwner} from "../lib/site-owner";
export const dynamic = "force-dynamic";
export default async function Home({searchParams}:{searchParams?:Promise<Record<string,string>>}) {
 const user=await getChatGPTUser();
 const explicitPublic=(await searchParams)?.view==="public";
 const manage=isSiteOwner(user)&&!explicitPublic;
 return <Workspace userName={manage?(user!.fullName||"我的研究空间"):"公开阅览"} userId={manage?user!.userId:"public-reader"} readOnly={!manage}/>;
}
