"""Local, source-preserving corpus ingestion. No private text is sent to a provider."""
from __future__ import annotations
from pathlib import Path
from html.parser import HTMLParser
from urllib.request import urlopen
from urllib.parse import urlparse,unquote
from concurrent.futures import ThreadPoolExecutor
import argparse,csv,hashlib,json,re,datetime,collections
import pymupdf

class PlainHTML(HTMLParser):
    def __init__(self):super().__init__();self.parts=[];self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in ('script','style'):self.skip+=1
        elif tag in ('p','div','br','li','h1','h2','h3','tr'):self.parts.append('\n')
    def handle_endtag(self,tag):
        if tag in ('script','style') and self.skip:self.skip-=1
    def handle_data(self,data):
        if not self.skip:self.parts.append(data)
def decode(data):
    for enc in ('utf-8-sig','utf-16','gb18030'):
        try:return data.decode(enc),enc
        except UnicodeError:pass
    return data.decode('utf-8',errors='replace'),'unknown_with_replacement'
def htmltext(s):
    h=PlainHTML();h.feed(s);return re.sub(r'\n[ \t]*\n+', '\n\n',''.join(h.parts))
def pdf_pages(path):
    """Keep all pages and text blocks; sparse pages are explicitly flagged, not dropped."""
    with pymupdf.open(path) as d:
        pages=[]
        for i,page in enumerate(d):
            blocks=[b for b in page.get_text('blocks') if len(b)>6 and b[6]==0]
            # Keep the PDF content-stream reading order. Geometric line sorting can
            # interleave two columns and create false causal sentences. Raw blocks
            # and bounding boxes remain available for layout checks.
            text=page.get_text(sort=False)
            pages.append({'id':f'p{i+1}','label':f'PDF第{i+1}页','text':text,
                          'blocks':[{'bbox':list(b[:4]),'text':b[4]} for b in blocks],
                          'textCharacters':len(re.sub(r'\s','',text)),
                          'needsOCR':len(re.sub(r'\s','',text))<50,
                          'images':len(page.get_images())})
        return pages,dict(d.metadata)
def attachment_path(item):
    try:
        with urlopen(f"http://127.0.0.1:23119/api/users/0/items/{item['key']}/file/view/url",timeout=30) as r:raw=r.read().decode()
        u=json.loads(raw) if raw.startswith('"') else raw
        return item,Path(unquote(urlparse(u).path).lstrip('/')),''
    except Exception as e:return item,None,str(e)
def run(data_root,collections_files,out,zotero_storage=None):
    out.mkdir(parents=True,exist_ok=True);(out/'documents').mkdir(exist_ok=True)
    items={}
    for file in collections_files:
        for item in json.loads(file.read_text(encoding='utf-8-sig')):items[item['key']]=item
    parents={k:v for k,v in items.items() if v['data']['itemType'] not in ('attachment','note','annotation')}
    paths=[{'path':p,'origin':'E盘','relativePath':p.relative_to(data_root).as_posix(),'title':p.stem} for p in sorted(data_root.rglob('*')) if p.is_file()]
    attachments=[i for i in items.values() if i['data']['itemType']=='attachment']
    missing=[]
    def resolve(item):
        # A previously authorized storage root also works while Zotero is closed.
        name=item['data'].get('filename','')
        if zotero_storage and name and Path(name).name==name and re.fullmatch(r'[A-Z0-9]{8}',item['key']):
            candidate=zotero_storage/item['key']/name
            if candidate.is_file():return item,candidate,''
        return attachment_path(item)
    with ThreadPoolExecutor(max_workers=5) as pool:
        for item,path,error in pool.map(resolve,attachments):
            parent=parents.get(item['data'].get('parentItem'),{});pd=parent.get('data',{})
            if path and path.is_file():paths.append({'path':path,'origin':'Zotero','zoteroKey':parent.get('key',''),'attachmentKey':item['key'],'title':pd.get('title',item['data'].get('title',path.stem)),'doi':pd.get('DOI',''),'url':pd.get('url',''),'metadata':pd})
            else:missing.append({'item':item['key'],'parent':item['data'].get('parentItem'),'error':error or 'file_missing'})
    manifest=[];hashes={};physical=[]
    for source in paths:
        p=source['path'];digest=hashlib.sha256(p.read_bytes()).hexdigest();row={k:v for k,v in source.items() if k!='path'};row.update({'path':str(p),'sha256':digest,'bytes':p.stat().st_size,'extension':p.suffix.lower()});physical.append(row)
        if digest in hashes:
            hashes[digest]['copies'].append(row);continue
        docid='doc-'+digest[:20];entry={**row,'documentId':docid,'copies':[],'readingStatus':'unprocessed','notes':[]}
        hashes[digest]=entry;manifest.append(entry)
        try:
            if p.suffix.lower()=='.pdf':
                pages,metadata=pdf_pages(p);entry['pages']=len(pages);entry['characters']=sum(x['textCharacters'] for x in pages);entry['ocrPages']=[i+1 for i,x in enumerate(pages) if x['needsOCR']];entry['readingStatus']='text_extracted_all_pages' if not entry['ocrPages'] else 'text_extracted_with_OCR_gaps'
                (out/'documents'/f'{docid}.json').write_text(json.dumps({'source':row,'documentId':docid,'metadata':metadata,'pages':pages},ensure_ascii=False),encoding='utf-8')
                (out/'documents'/f'{docid}.txt').write_text('\n\n'.join(f"=== PDF PAGE {i+1} ===\n{x['text']}" for i,x in enumerate(pages)),encoding='utf-8')
            elif p.suffix.lower() in ('.md','.txt','.html','.htm'):
                text,enc=decode(p.read_bytes());text=htmltext(text) if p.suffix.lower() in ('.html','.htm') else text;entry.update({'readingStatus':'text_extracted_complete','characters':len(text),'encoding':enc,'pages':1})
                (out/'documents'/f'{docid}.json').write_text(json.dumps({'source':row,'documentId':docid,'pages':[{'id':'text','label':'本地全文/段落定位','text':text}]},ensure_ascii=False),encoding='utf-8')
                (out/'documents'/f'{docid}.txt').write_text(text,encoding='utf-8')
            else:entry['readingStatus']='data_reader_pending'
        except Exception as e:entry['readingStatus']='reader_error';entry['notes'].append(str(e))
    known={r.get('zoteroKey') for r in physical if r.get('extension')=='.pdf'}
    absent=[{'key':k,**v['data']} for k,v in parents.items() if k not in known]
    result={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'dataRoot':str(data_root),'physicalFiles':physical,'documents':manifest,'zoteroMissingFiles':missing,'papersWithoutPDF':absent,'bibliographicParents':list(parents.values())}
    (out/'manifest.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    pdfs=[x for x in manifest if x['extension']=='.pdf']
    print(json.dumps({'physical':len(physical),'unique':len(manifest),'pdfs':len(pdfs),'pdfPages':sum(x.get('pages',0) for x in pdfs),'pdfsNeedingOCR':sum(bool(x.get('ocrPages')) for x in pdfs),'missingFullTexts':len(absent),'out':str(out)},ensure_ascii=False),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--data-root',type=Path,required=True);p.add_argument('--collection',type=Path,action='append',required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--zotero-storage',type=Path);a=p.parse_args();run(a.data_root,a.collection,a.out,a.zotero_storage)
