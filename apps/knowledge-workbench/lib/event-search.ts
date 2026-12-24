import type {FloodEvent} from './event-library';

// Geographic directory only. Keep original country and date strings on each event.
const regions:Record<string,string>={
 亚洲:'AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KP KR KW KG LA LB MO MY MV MN MM NP OM PK PS PH QA SA SG LK SY TR TW TJ TH TL TM AE UZ VN YE',
 欧洲:'AL AD AT BY BE BA BG HR CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA AX FO GI GG IM JE SJ',
 北美洲:'AG BS BB BZ CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US AI AW BL BM BQ CW GL GP KY MF MQ MS PR SX TC VG VI PM',
 南美洲:'AR BO BR CL CO EC GY PY PE SR UY VE GF FK GS',
 非洲:'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW EH YT RE SH',
 大洋洲:'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU AS CK PF GU NC NU NF MP PN TK WF UM',
 南极洲:'AQ BV HM TF'
};
const names=['zh-CN','en'].map(lang=>new Intl.DisplayNames(lang,{type:'region'}));
const aliases:Record<string,string[]>={
 US:['USA','美国','United States of America'],GB:['UK'],CN:['中华人民共和国','中国大陆','中国内地','PRC'],
 KR:['韩国'],TR:['土耳其','Turkey'],ID:['印度尼西亚','印尼'],NZ:['新西兰'],AU:['澳洲']
};
const places=new Map<string,{continent:string;country:string}>();
for(const [continent,codes] of Object.entries(regions)){
 for(const code of codes.split(' ')){
  const place={continent,country:names[0].of(code)!};
  for(const label of [code,...names.map(n=>n.of(code)!),...(aliases[code]||[])]){
   places.set(label.toLowerCase(),place);
  }
 }
}
const chineseNames=[...places.keys()].filter(n=>/^\p{Script=Han}/u.test(n)).sort((a,b)=>b.length-a.length);
export function eventLocation(raw:string){
 const text=(raw||'').trim().toLowerCase();
 const first=text.split(/[·,，、/|；;（(]/)[0].trim();
 const name=chineseNames.find(n=>first.startsWith(n));
 return places.get(first)||places.get(first.split(/\s+/)[0])||(name&&places.get(name))||
  {continent:'洲待核',country:(raw||'').split(/[·,，、/|；;（(]/)[0].trim()||'国家待核'};
}
export const initialFilters={term:'',continent:'',country:'',year:'',undated:false,page:0};
export type Filters=typeof initialFilters;
const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu,'');
export function indexEvents(events:FloodEvent[]){
 return events.map(event=>{
  const location=eventLocation(event.country);
  const years=Array.from((event.date||'').matchAll(/(?<!\d)([12]\d{3})(?!\d)/g),m=>Number(m[1]));
  const start=years.length?Math.min(...years):0,end=years.length?Math.max(...years):0;
  const text=[event.title,event.country||'',location.country,event.date||''].map(normalize).join(' ');
  return {event,...location,start,end,text};
 });
}
export function searchEvents(index:ReturnType<typeof indexEvents>,f:Filters){
 const terms=f.term.trim().split(/\s+/).map(normalize);
 return index.filter(x=>
  (!f.continent||x.continent===f.continent)&&(!f.country||x.country===f.country)&&
  (f.undated?!x.start:(!f.year||x.start<=Number(f.year)&&x.end>=Number(f.year)))&&
  terms.every(t=>x.text.includes(t))
 ).sort((a,b)=>Number(b.event.local)-Number(a.event.local)||b.start-a.start||(b.event.date||'').localeCompare(a.event.date||'')||a.event.title.localeCompare(b.event.title,'zh-CN'));
}
