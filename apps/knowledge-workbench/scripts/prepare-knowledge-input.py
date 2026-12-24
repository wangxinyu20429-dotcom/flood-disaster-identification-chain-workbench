"""Convert a local PDF/MD/TXT to the reusable extraction input. No upload/API calls."""
import argparse,hashlib,json,pathlib,uuid
p=argparse.ArgumentParser();p.add_argument('--file',required=True);p.add_argument('--out',required=True);p.add_argument('--title');p.add_argument('--kind',choices=['literature','event_report','news','expert_record','data_note'],default='literature');p.add_argument('--zotero-key',default='');p.add_argument('--url',default='');a=p.parse_args();f=pathlib.Path(a.file)
if f.suffix.lower()=='.pdf':
 import pymupdf
 with pymupdf.open(f) as doc:pages=[dict(id=f'p{n+1}',label=f'PDF第{n+1}页',text=page.get_text(sort=True)) for n,page in enumerate(doc)]
 if sum(len(x['text'].strip()) for x in pages)<20:raise SystemExit('PDF无可读文字层，请先OCR')
elif f.suffix.lower() in ['.md','.txt']:
 try:text=f.read_text(encoding='utf-8-sig')
 except UnicodeDecodeError:text=f.read_text(encoding='gb18030')
 pages=[dict(id='text',label='导入原文（页码待补）',text=text)]
else:raise SystemExit('仅支持PDF、MD、TXT')
d=dict(title=a.title or f.stem,materials=[dict(documentId=str(uuid.uuid4()),title=a.title or f.stem,kind=a.kind,zoteroKey=a.zotero_key,url=a.url,sourceSha256=hashlib.sha256(f.read_bytes()).hexdigest(),pages=pages)])
pathlib.Path(a.out).write_text(json.dumps(d,ensure_ascii=False,indent=2),encoding='utf-8');print('Saved extraction input with',len(pages),'pages/blocks')
