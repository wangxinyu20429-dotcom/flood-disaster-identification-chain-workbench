import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import Workspace from './apps/knowledge-workbench/app/workspace';
import './apps/knowledge-workbench/app/globals.css';
import './apps/knowledge-workbench/app/evidence.css';

function App(){
 const [session,setSession]=useState<any>(null),[code,setCode]=useState(''),[error,setError]=useState('');
 const manage=location.pathname.startsWith('/signin')||new URLSearchParams(location.search).has('manage');
 async function login(token:string){
  const r=await fetch('/api/session',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token})});
  const j=await r.json();
  if(!r.ok)throw Error(j.error||'登录失败');
  history.replaceState(null,'','/');
  setSession(j);
 }
 useEffect(()=>{
  const token=new URLSearchParams(location.hash.slice(1)).get('manage');
  if(token){
   history.replaceState(null,'','/?manage=1');
   void login(token).catch(e=>{setError(e.message);setSession({manage:false});});
  }else{
   void fetch('/api/session').then(r=>r.json()).then(setSession).catch(e=>setError(e.message));
  }
 },[]);
 if(!session)return <div className="loading">正在读取研究工作台…{error}</div>;
 if(manage&&!session.manage){
  return <main className="panel" style={{maxWidth:550,margin:'10vh auto'}}>
   <h1>研究者管理</h1>
   <p>进入个人工作台查看原文、运行 DeepSeek 知识提炼与事件识链。公开页面无需登录。</p>
   <form onSubmit={e=>{e.preventDefault();void login(code).catch(e=>setError(e.message));}}>
    <label className="field"><span>工作台访问码</span><input type="password" aria-label="工作台访问码" value={code} onChange={e=>setCode(e.target.value)} required autoComplete="current-password"/></label>
    {error&&<p role="alert" style={{color:'#b42318'}}>{error}</p>}
    <button className="btn primary">进入研究工作台</button> <a className="btn" href="/">公开阅览</a>
   </form>
  </main>;
 }
 const owner=Boolean(session.manage)&&new URLSearchParams(location.search).get('view')!=='public';
 const displayName=owner?(session.userName||'研究者'):'公开阅览';
 return <Workspace userName={displayName} userId={owner?'standalone-research-owner':'public-reader'} readOnly={!owner}/>;
}

createRoot(document.getElementById('root')!).render(<App/>);
