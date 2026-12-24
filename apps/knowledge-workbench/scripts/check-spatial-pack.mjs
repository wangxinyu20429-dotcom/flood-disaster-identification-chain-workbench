import assert from 'node:assert/strict';
import {validateMapPack} from '../lib/spatial-pack.ts';
const profile={eventId:'another-flood',version:1,digest:'a'.repeat(64),sites:[{id:'P1',name:'乙站',xy:[122,41]}],pairs:[]};
const data={...profile,rasters:{},collection:{type:'FeatureCollection',features:[{type:'Feature',properties:{layerKey:'river'},geometry:{type:'LineString',coordinates:[[122,41],[122.1,41.1]]}}]},styles:[['river','本场河网','#2283b0','line']],bounds:[[121.8,40.8],[122.2,41.2]],labels:[{text:'乙河',xy:[122,41]}]};
async function encoded(d){const bytes=new TextEncoder().encode(JSON.stringify(d)),hash=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');return {file:{arrayBuffer:async()=>bytes.buffer},hash}}
const pack=await encoded(data);assert.equal((await validateMapPack(pack.file,profile,pack.hash)).styles[0][1],'本场河网');
await assert.rejects(()=>validateMapPack(pack.file,profile),/校验值/);
await assert.rejects(()=>validateMapPack(pack.file,{...profile,eventId:'wrong'},pack.hash),/事件/);
for(const patch of [{styles:[['river','河网','red','line']]},{bounds:[[181,40],[182,41]]},{rasters:{x:{url:'https://untrusted.invalid/image.png',coordinates:[[122,41],[123,41],[123,40],[122,40]]}}}]){const bad=await encoded({...data,...patch});await assert.rejects(()=>validateMapPack(bad.file,profile,bad.hash));}
const legacy=await encoded({...data,styles:undefined,bounds:undefined,labels:undefined});assert.ok(await validateMapPack(legacy.file,{...profile,digest:legacy.hash}));
const place={id:'R1',name:'溃口邻域',xy:[122,41],kind:'图示',note:'未取得精确工程坐标',precision:'公里级',method:'论文图示',sourceId:'source-1',file:'paper.pdf',page:'图4',hash:'b'.repeat(64)};
const locations=await encoded({...data,places:[place],unlocated:[{name:'穿堤管线',reason:'只有邻域参照'}],focusBounds:[[121.9,40.9],[122.1,41.1]],disabledByDefault:['river']});
assert.equal((await validateMapPack(locations.file,profile,locations.hash)).places[0].precision,'公里级');
const arrowPack=await encoded({...data,arrows:[{from:[122,41],to:[122.1,41.1],group:'主链',join:'时序',color:'#c92a2a'}]});
assert.equal((await validateMapPack(arrowPack.file,profile,arrowPack.hash)).arrows.length,1);
for(const patch of [{places:[place,place]},{places:[{...place,xy:[200,41]}]},{disabledByDefault:['not-a-layer']},{focusBounds:[[122,41],[121,40]]},{arrows:[{from:[181,41],to:[122,41]}]},{arrows:[{from:[122,41],to:[122.1,41.1],color:'red'}]}]){const bad=await encoded({...data,...patch});await assert.rejects(()=>validateMapPack(bad.file,profile,bad.hash));}
console.log('Spatial packs: cross-event identity, exact file hash, safe map metadata and legacy loading verified');
