import assert from 'node:assert/strict';
import {layoutPlaceLabels} from '../lib/spatial-labels.ts';
const labels=['堤防','溃口','采油站'].map((id,i)=>({id,x:300+i*5,y:230+i*4,width:125,height:28,offset:[0,-32],active:i===1}));
const before=structuredClone(labels),out=layoutPlaceLabels(labels,700,500);
assert.deepEqual(labels,before,'标签避让不能修改地理锚点');
const boxes=labels.map(p=>{const [dx,dy]=out.get(p.id);return {left:p.x+dx-p.width/2,top:p.y+dy-p.height/2,right:p.x+dx+p.width/2,bottom:p.y+dy+p.height/2}});
for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top,'聚集地点名称不能相互遮挡')}
assert.equal(out.size,3);assert.ok(boxes.every(b=>b.left>=0&&b.top>=0&&b.right<=700&&b.bottom<=500));
console.log('PASS: nearby named callouts remain readable; only labels move, geographic anchors do not');
