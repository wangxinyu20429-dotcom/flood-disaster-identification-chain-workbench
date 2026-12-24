"""Assemble private, evidence-checked reading results; never promote a scan to reading."""
import argparse,collections,hashlib,json,pathlib,re,unicodedata

def norm(s):return re.sub(r'\s+',' ',unicodedata.normalize('NFKC',s)).strip()
def source_work_id(copies):
 """Group manifestations, without declaring shared results independent or read."""
 dois=set()
 for item in copies:
  raw=item.get('doi') or item.get('metadata',{}).get('DOI') or ''
  doi=re.sub(r'^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)','',raw.strip(),flags=re.I).lower()
  if doi.startswith('10.') and '/' in doi:dois.add(doi)
 if len(dois)==1:return 'doi:'+next(iter(dois))
 if len(dois)>1:return None
 keys=sorted({x['zoteroKey'] for x in copies if x.get('zoteroKey')})
 if len(keys)==1:return 'zotero:'+keys[0]
 return None
def supported(candidate,doc):
 for e in candidate.get('evidence',[]):
  page=e['page']
  if not isinstance(page,int) or page<1 or page>len(doc['pages']):return False
  p=doc['pages'][page-1];texts=[p['text']]+[x['text'] for x in p.get('blocks',[])]
  if not any(norm(e['quote']) in norm(t) for t in texts):return False
 return bool(candidate.get('evidence'))

def merge_reviews(previous,current):
 """Use the newest narrative while preserving anchored claims and inspected pages.

 A later reading may correct an earlier interpretation. Stable candidate IDs are
 replaced rather than appended; distinct readings never count as distinct papers.
 The reader, not page union, declares whether semantic reading is complete.
 """
 if not previous:return current
 merged=dict(current)
 claims={c['id']:c for c in previous.get('knowledge',[])}
 claims.update({c['id']:c for c in current.get('knowledge',[])})
 seen=set();merged['knowledge']=[]
 for candidate in claims.values():
  key=norm(candidate['claim'])
  if key not in seen:merged['knowledge'].append(candidate);seen.add(key)
 merged['pagesInspected']=sorted(set(previous.get('pagesInspected',[]))|set(current.get('pagesInspected',[])))
 if previous.get('readingStatus')=='partial_text_gaps' and not current.get('resolvedTextGaps',False):
  merged['readingStatus']='partial_text_gaps'
  older=previous.get('limitations',[]);newer=current.get('limitations',[])
  older=[older] if isinstance(older,str) else older
  newer=[newer] if isinstance(newer,str) else newer
  merged['limitations']=list(dict.fromkeys(older+newer))
 return merged
def build(root,out):
 m=json.loads((root/'manifest.json').read_text(encoding='utf-8'));reviews={};errors=[]
 for file in sorted((root/'semantic').glob('reviews*.json')):
  for r in json.loads(file.read_text(encoding='utf-8')):
   reviews[r['documentId']]=merge_reviews(reviews.get(r['documentId']),r)
 docs=[];gdb=[];keys=set()
 for d in m['documents']:
  if any(p.suffix.lower()=='.gdb' for p in pathlib.Path(d['path']).parents):gdb.append(d);continue
  copies=[d]+d['copies'];zkeys=sorted({c['zoteroKey'] for c in copies if c.get('zoteroKey')});keys.update(zkeys)
  kind='literature' if zkeys or d['extension']=='.pdf' else 'data_note'
  if re.search('调查报告|答记者问|人防防汛工作总结',d['title']):kind='event_report'
  elif re.search('新华|人民网|交警|应急广播|工信部|河南省_灾后',d['title']):kind='news'
  elif d['extension'] in ('.tif','.gpkg','.pbf','.geojson','.lyrx'):kind='geospatial'
  elif d['extension'] in ('.zip','.ppkx','.rar'):kind='archive'
  if d['title'].startswith('README') or '数据使用说明' in d['title'] or '论文_数据与可得性' in d['title']:kind='index'
  if d['title'] in ['河南郑州“7·20”特大暴雨灾害调查与城市灾害链机制分析','郑州“7·20”极端洪涝灾害链案例复盘与首轮识链工作报告']:kind='derived'
  result={'documentId':d['documentId'],'title':d['title'],'sourceHash':d['sha256'],'sourceKind':kind,'localPaths':list(dict.fromkeys(c['path'] for c in copies)),'zoteroKeys':zkeys,'status':'data_reader_pending','coverage':{'totalPages':d.get('pages',0),'readPages':0,'bytes':d['bytes']},'overview':'','dataMethods':[],'findings':[],'limitations':[],'knowledge':[],'processing':{'origin':d['origin'],'extension':d['extension'],'deduplicatedCopies':len(d['copies']),'semanticReview':'not_human_reviewed'}}
  work_id=source_work_id(copies)
  if work_id:result['processing'].update(sourceWorkId=work_id,independenceNote='同一作品的PDF/HTML不是独立研究证据；此编号不表示共享数据已排查或其他版本已阅读。')
  path=root/'documents'/(d['documentId']+'.json');text=json.loads(path.read_text(encoding='utf-8')) if path.exists() else None
  rulepath=root/'rules'/(d['documentId']+'.json')
  if rulepath.exists():
   run=json.loads(rulepath.read_text(encoding='utf-8'));result.update(status='rules_scanned_all_text',overview='已对取得的全部文字进行规则扫描，尚未完成逐篇AI解读。自动候选保留原句，仅供回读，不代表作者通用结论。',dataMethods=['规则版本：'+run['engine']+'；逐页/逐段扫描显式表达，不调用大模型。'],findings=['自动命中'+str(len(run['candidates']))+'条表达。数量不是正确率或已审知识数。'],limitations=['规则不能理解所有隐含机制；因果触发词、目的、否定和引用语境仍可能误判。'])
   result['processing']['ruleScan']={'engine':run['engine'],'inputHash':run['inputHash'],'pages':run['statistics']['pages'],'sentences':run['statistics']['sentences'],'candidates':len(run['candidates'])}
   result['coverage']['ocrPages']=d.get('ocrPages',[])
   if kind not in ('index','derived'):
    for c in run['candidates']:
     cl=c['knowledgeClass']
     anchors=[c['evidence'],*c.get('context',[])]
     conditions=[]
     for item in c['conditions']:
      a=item['evidence']
      if a['documentId']!=d['documentId'] or item['text'] not in a['quote']:raise ValueError('条件原文不匹配')
      index=next(i for i,ref in enumerate(anchors) if ref['pageId']==a['pageId'] and ref['start']<=a['start'] and a['end']<=ref['end'])
      conditions.append({**{k:item[k] for k in ('text','kind','logic','group') if k in item},'evidenceIndex':index})
     result['knowledge'].append({**{k:c[k] for k in ('title','claim','cause','effect','relation','knowledgeClass','modality','attribution','polarity') if k in c},
      'id':'rule-'+c['id'],'sourceStatementType':'reported_event' if cl=='event_observation' else 'method' if cl=='methodology' else 'analyst_hypothesis',
      'conditions':conditions,'scope':'适用边界待复核，请检查原文语境。','evidence':[{'page':a['page'],'quote':a['quote'],'anchor':a,'sourceHash':d['sha256']} for a in anchors]})
  datafile=root/'data'/(d['documentId']+'.json')
  if datafile.exists():
   data=json.loads(datafile.read_text(encoding='utf-8'));parsed=data.get('result',{})
   result['status']=data['status'];result['coverage']['records']=int(parsed.get('records',0));result['overview']='已使用对应文件读取器处理研究数据；解析与统计不等于已经证明灾害链。';result['dataMethods']=['逐行读取表格、逐块读取栅格或读取全部矢量属性；图像和不支持的包成员明确保留待处理状态。'];result['findings']=[json.dumps({k:v for k,v in parsed.items() if k in ['fields','rowLengthMismatches','records','layers','bands','width','height','resolution','crs','imageSize','readingStatus','findings','spreadsheetMembers']},ensure_ascii=False,default=str)[:11000]];result['limitations']=[parsed.get('interpretation','数据格式检查不提供通用机制或灾时功能状态。')]
   if data.get('error'):result['limitations'].append(data['error'])
   if parsed.get('embeddedTexts'):result['processing']['embeddedTextMembers']=len(parsed['embeddedTexts']);result['limitations'].append('压缩包内模型脚本属于仿真材料；未把模拟输出当真实事件或专家规律。')
   if d['extension'] in ('.rar','.ppkx'):result['limitations'].append('仅有包目录或有限成员解析，不能称包内全部内容已读。')
   if d['extension']=='.doc':result['status']='partial_text_gaps';result['overview']='旧版Word正文与表格文字已读取；嵌入公式仍存在对象占位符。';result['limitations'].append('设计暴雨公式不是本次2021实测雨量；嵌入公式未完整识别，不能编造公式。')
  if d['documentId'] in reviews and text:
   r=reviews[d['documentId']];good=[]
   if r.get('sourceKind') in ('literature','event_report','news','data_note'):result['sourceKind']=r['sourceKind']
   for c in r['knowledge']:
    if supported(c,text):good.append(c)
    else:errors.append({'documentId':d['documentId'],'candidateId':c['id'],'reason':'quote_not_matched'})
   for c in good:
    for v in c['conditions']:
     if v['kind'] not in ('适用条件','必要条件','例外条件'):v.update(text='【'+v['kind']+'】'+v['text'],kind='适用条件')
   result.update(status=r['readingStatus'],overview=r['overview'],dataMethods=r['dataMethods'],findings=r['findings'],limitations=r['limitations'],knowledge=good)
   result['coverage'].update(readPages=len(r['pagesInspected']),pagesInspected=r['pagesInspected'],unreadPages=sorted(set(range(1,len(text['pages'])+1))-set(r['pagesInspected'])));result['processing']['reviewedCandidateCount']=len(good);result['processing']['aiReading']=True
   if r.get('visualPagesInspected'):result['processing']['visualPagesInspected']=r['visualPagesInspected']
  if kind in ('index','derived'):result['knowledge']=[];result['status']='derived_material';result['limitations'].append('目录与衍生综述不可替代原始文献，不能回流为独立专家证据。')
  docs.append(result)
 if gdb:
  d=gdb[0];data=json.loads((root/'data'/(d['documentId']+'.json')).read_text(encoding='utf-8'));h=hashlib.sha256(''.join(sorted(x['sha256'] for x in gdb)).encode()).hexdigest()
  docs.append({'documentId':'dataset-'+h[:20],'title':'郑州重要设施与桥梁地理数据库（整体）','sourceHash':h,'sourceKind':'geospatial','localPaths':[data['componentOf']],'status':'data_parsed_complete','coverage':{'totalPages':0,'readPages':0,'records':int(data['result'].get('records',0))},'overview':'组成文件合并按一个地理数据库读取，避免将53个技术组成文件计为53份独立资料。','dataMethods':['读取数据库内所有图层与全部要素属性。'],'findings':[json.dumps(data['result'],ensure_ascii=False,default=str)[:11000]],'limitations':['设施位置和类别不等于灾时受损状态，也不证明真实电网或水力连接。'],'knowledge':[],'processing':{'components':len(gdb),'digestBasis':'sha256 of sorted component SHA256 digests'}})
 for p in m['papersWithoutPDF']:
  if p['key'] in keys:continue
  h=hashlib.sha256(('bibliographic-missing:'+p['key']).encode()).hexdigest();docs.append({'documentId':'missing-'+p['key'],'title':p['title'],'sourceHash':h,'sourceKind':'literature','zoteroKeys':[p['key']],'status':'full_text_not_obtained','coverage':{'totalPages':0,'readPages':0},'overview':'当前登记中未取得可读原文，不按题名或摘要补写知识。','dataMethods':[],'findings':[],'limitations':['无全文，不能作本轮知识证据。'],'knowledge':[],'processing':{'doi':p.get('DOI',''),'digestBasis':'bibliographic placeholder, not a file hash'}})
 out.write_text(json.dumps({'format':'flood-corpus-reading/v1','documents':docs},ensure_ascii=False),encoding='utf-8')
 summary={'documents':len(docs),'states':dict(collections.Counter(d['status'] for d in docs)),'knowledge':sum(len(d['knowledge']) for d in docs),'aiReadingDocuments':sum(bool(d['processing'].get('aiReading')) for d in docs),'quoteFailures':errors}
 (root/'bundle_summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(summary,ensure_ascii=False))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--corpus',type=pathlib.Path,required=True);p.add_argument('--out',type=pathlib.Path,required=True);a=p.parse_args();build(a.corpus,a.out)
