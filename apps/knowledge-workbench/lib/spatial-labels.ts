type Label={id:string;x:number;y:number;width:number;height:number;offset:[number,number];active?:boolean};
type Box={left:number;top:number;right:number;bottom:number};
const overlap=(a:Box,b:Box)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
/** Move only text callouts, never a geographic anchor. No labels are numbered or hidden. */
export function layoutPlaceLabels(labels:Label[],width:number,height:number,obstacles:Box[]=[]){
 const occupied=[...obstacles],result=new Map<string,[number,number]>();
 for(const p of [...labels].sort((a,b)=>Number(!!b.active)-Number(!!a.active))){
  const offsets:[number,number][]=[p.offset,[0,-32],[0,38],[85,-42],[-85,-42],[90,35],[-90,35],[105,0],[-105,0],[0,-75],[0,80],[140,-65],[-140,-65],[140,65],[-140,65],[185,0],[-185,0],[80,-115],[-80,-115],[80,115],[-80,115]];
  let best=offsets[0],box:Box|undefined,score=Infinity;
  for(const [dx,dy] of offsets){const b={left:p.x+dx-p.width/2-5,top:p.y+dy-p.height/2-4,right:p.x+dx+p.width/2+5,bottom:p.y+dy+p.height/2+4};
   const visible=overlap(b,{left:4,top:4,right:width-4,bottom:height-4}),area=(b.right-b.left)*(b.bottom-b.top);
   const value=occupied.reduce((n,o)=>n+overlap(b,o),0)*1000+(area-visible)*2000+(dx*dx+dy*dy)*.01+(dx===p.offset[0]&&dy===p.offset[1]?-30:0);
   if(value<score){score=value;best=[dx,dy];box=b}
  }
  result.set(p.id,best);occupied.push(box!);
 }
 return result;
}
