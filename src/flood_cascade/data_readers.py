"""Read research data in bounded memory; data parsing is NOT semantic expert review."""
from __future__ import annotations
from pathlib import Path
from collections import Counter,defaultdict
import csv,gzip,hashlib,io,json,math,re,struct,subprocess,sys,zipfile,zlib
try:
    from .corpus_reading import decode
except ImportError:
    from corpus_reading import decode

def summarize_csv(stream):
    rows=csv.reader(stream);head=next(rows,[]);n=0;bad=0;missing=Counter();numeric={};examples=[]
    for row in rows:
        n+=1
        if len(row)!=len(head):bad+=1
        if len(examples)<2:examples.append(row[:12])
        for i,value in enumerate(row):
            if not value.strip():missing[i]+=1;continue
            try:
                number=float(value)
                if math.isfinite(number):
                    a=numeric.setdefault(i,[0,number,number]);a[0]+=1;a[1]=min(a[1],number);a[2]=max(a[2],number)
            except ValueError:pass
    return {'records':n,'fields':head,'rowLengthMismatches':bad,'missingByField':{head[i] if i<len(head) else str(i):v for i,v in missing.items()},'numericRanges':{head[i] if i<len(head) else str(i):{'n':a[0],'min':a[1],'max':a[2]} for i,a in numeric.items()},'examples':examples,'interpretation':'逐行解析完成；数值范围不证明测量有效或数据适用于灾害链。'}
def xlsx_summary(file):
    import openpyxl
    wb=openpyxl.load_workbook(file,read_only=True,data_only=True);result=[]
    for ws in wb:
        n=0;nonempty=0;first=[]
        for row in ws.iter_rows(values_only=True):
            n+=1;nonempty+=sum(v is not None for v in row)
            if len(first)<3:first.append([str(v)[:200] if v is not None else '' for v in row[:15]])
        result.append({'sheet':ws.title,'rows':n,'nonemptyCells':nonempty,'firstRows':first})
    wb.close();return {'sheets':result,'records':sum(s['rows'] for s in result)}
def doc_text(path):
    import olefile
    with olefile.OleFileIO(path) as ole:
        word=ole.openstream('WordDocument').read();flags=struct.unpack_from('<H',word,10)[0];table=ole.openstream('1Table' if flags&0x200 else '0Table').read()
        fc,lcb=struct.unpack_from('<II',word,0x1A2);clx=table[fc:fc+lcb];i=0
        while i<len(clx) and clx[i]==1:i+=3+struct.unpack_from('<H',clx,i+1)[0]
        if i>=len(clx) or clx[i]!=2:raise ValueError('legacy Word piece table not found')
        length=struct.unpack_from('<I',clx,i+1)[0];plc=clx[i+5:i+5+length];n=(length-4)//12;cp=struct.unpack_from('<'+'I'*(n+1),plc,0);texts=[]
        for j in range(n):
            offset=struct.unpack_from('<I',plc,4*(n+1)+8*j+2)[0];compressed=bool(offset&0x40000000);offset&=0x3fffffff;count=cp[j+1]-cp[j]
            if compressed:offset//=2;text=word[offset:offset+count].decode('cp1252',errors='replace')
            else:text=word[offset:offset+count*2].decode('utf-16-le',errors='replace')
            texts.append(text)
        return ''.join(texts).replace('\r','\n').replace('\x07','\t')
def json_summary(data):
    counts=Counter();keys=Counter();records=0
    def walk(v):
        nonlocal records
        counts[type(v).__name__]+=1
        if isinstance(v,dict):
            keys.update(v.keys())
            for x in v.values():walk(x)
        elif isinstance(v,list):
            records+=len(v)
            for x in v:walk(x)
    walk(data);result={'records':records,'nodeTypes':dict(counts),'keys':keys.most_common(70)}
    if isinstance(data,dict) and data.get('type')=='FeatureCollection':result.update({'features':len(data.get('features',[])),'geometryTypes':dict(Counter(x.get('geometry',{}).get('type') for x in data.get('features',[]) if x.get('geometry'))),'propertyFields':sorted({k for f in data.get('features',[]) for k in f.get('properties',{})})})
    return result
def tif_summary(path):
    import rasterio,numpy as np
    with rasterio.open(path) as d:
        bands=[]
        for b in range(1,d.count+1):
            n=0;vmin=None;vmax=None;total=0.
            for _,window in d.block_windows(b):
                values=d.read(b,window=window,masked=True).compressed();values=values[np.isfinite(values)]
                if not values.size:continue
                n+=int(values.size);lo=float(values.min());hi=float(values.max());total+=float(values.sum(dtype='float64'));vmin=lo if vmin is None else min(vmin,lo);vmax=hi if vmax is None else max(vmax,hi)
            bands.append({'band':b,'validPixels':n,'min':vmin,'max':vmax,'mean':total/n if n else None})
        return {'records':sum(x['validPixels'] for x in bands),'width':d.width,'height':d.height,'crs':str(d.crs),'bounds':list(d.bounds),'resolution':list(d.res),'nodata':d.nodata,'dtypes':list(d.dtypes),'bands':bands,'tags':d.tags(),'interpretation':'全栅格逐块解析；后向散射/质量码/人口数等不可当作水深或设备失效状态。'}
def vector_summary(path):
    import pyogrio
    layers=[]
    for name,typ in pyogrio.list_layers(str(path)):
        info=pyogrio.read_info(str(path),layer=name,force_feature_count=True,force_total_bounds=True)
        # Scan attributes for every feature without carrying large geometries in memory.
        frame=pyogrio.read_dataframe(str(path),layer=name,read_geometry=False)
        layers.append({'layer':str(name),'geometryType':str(typ),'records':len(frame),'crs':str(info.get('crs')),'bounds':list(info.get('total_bounds',[])),'fields':list(frame.columns),'nullCounts':{str(k):int(v) for k,v in frame.isna().sum().items()},'categories':{str(k):{str(a):int(b) for a,b in frame[k].value_counts().head(25).items()} for k in frame.columns if re.search(r'type|class|status|power|bridge|amenity|leisure',str(k),re.I)}})
    return {'layers':layers,'records':sum(x['records'] for x in layers),'interpretation':'全要素属性读取；空间存在与分类不等于灾时功能或真实依赖。'}
def wire(buf):
    i=0
    def var():
        nonlocal i
        n=0;shift=0
        while True:
            b=buf[i];i+=1;n|=(b&127)<<shift
            if not b&128:return n
            shift+=7
    while i<len(buf):
        key=var();field,typ=key>>3,key&7
        if typ==0:value=var()
        elif typ==2:n=var();value=buf[i:i+n];i+=n
        elif typ==1:value=buf[i:i+8];i+=8
        elif typ==5:value=buf[i:i+4];i+=4
        else:raise ValueError('unsupported protobuf wire type')
        yield field,typ,value
def _packed(buf):
    result=[];v=0;shift=0
    for b in buf:
        v|=(b&127)<<shift
        if b&128:shift+=7
        else:result.append(v);v=0;shift=0
    return result
def pbf_summary(path):
    counts=Counter();tags=Counter();blocks=0
    with open(path,'rb') as f:
        while (size:=f.read(4)):
            header=dict((k,v) for k,_,v in wire(f.read(struct.unpack('>I',size)[0])));blob=f.read(header[3]);blocks+=1
            if header[1]!=b'OSMData':continue
            fields=dict((k,v) for k,_,v in wire(blob));raw=fields.get(1) or zlib.decompress(fields[3]);parts=list(wire(raw));strings=[]
            for k,_,v in parts:
                if k==1:strings=[x.decode('utf-8',errors='replace') for fk,_,x in wire(v) if fk==1]
            for k,_,group in parts:
                if k!=2:continue
                for kind,_,obj in wire(group):
                    label={1:'node',2:'dense_nodes',3:'way',4:'relation',5:'changeset'}.get(kind,str(kind));fields=list(wire(obj))
                    if kind==2:
                        ids=next((v for k,_,v in fields if k==1),b'');counts['node']+=len(_packed(ids));kv=next((v for k,_,v in fields if k==10),b'');vals=_packed(kv)
                        n=0
                        while n<len(vals):
                            if vals[n]==0:n+=1;continue
                            if n+1>=len(vals):raise ValueError('truncated dense tag pair')
                            a,b=vals[n],vals[n+1];n+=2
                            if a<len(strings) and b<len(strings) and strings[a] in ('power','highway','bridge','waterway','amenity'):tags[(strings[a],strings[b])]+=1
                    else:
                        counts[label]+=1;ks=_packed(next((v for k,_,v in fields if k==2),b''));vs=_packed(next((v for k,_,v in fields if k==3),b''))
                        for a,b in zip(ks,vs):
                            if a<len(strings) and b<len(strings) and strings[a] in ('power','highway','bridge','waterway','amenity'):tags[(strings[a],strings[b])]+=1
    return {'records':sum(counts.values()),'blocks':blocks,'objects':dict(counts),'tagCounts':{'='.join(k):v for k,v in tags.items()},'interpretation':'读取全部PBF块和对象标签；未据此建立真实电网连接或灾时失效关系。'}
def archive_summary(path,depth=0):
    entries=[];findings=[];text_parts=[]
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            for m in z.infolist():
                if m.is_dir():continue
                row={'path':m.filename,'bytes':m.file_size,'extension':Path(m.filename).suffix.lower()};entries.append(row)
                if m.file_size<100_000_000 and row['extension'] in ('.txt','.md','.json','.csv','.xml','.alp','.properties','.script','.xlsx'):
                    raw=z.read(m);text,enc=decode(raw);row['encoding']=enc
                    try:
                        if row['extension']=='.xlsx':row['parsed']=xlsx_summary(io.BytesIO(raw))
                        elif row['extension']=='.csv':row['parsed']=summarize_csv(io.StringIO(text))
                        elif row['extension']=='.json':row['parsed']=json_summary(json.loads(text))
                        else:text_parts.append({'member':m.filename,'text':text});row['characters']=len(text)
                    except Exception as e:row['error']=str(e)
                elif row['extension']=='.gpkg':
                    # GDAL reads the compressed member directly, without extracting outside the workspace.
                    try:row['parsed']=vector_summary('/vsizip/'+str(path).replace('\\','/')+'/'+m.filename)
                    except Exception as e:row['error']=str(e)
    elif Path(path).suffix.lower()=='.rar':
        import rarfile
        with rarfile.RarFile(path) as archive:
            for item in archive.infolist():
                if item.isdir():continue
                row={'path':item.filename,'bytes':item.file_size,'containerOnly':True};entries.append(row)
                if Path(item.filename).suffix.lower()=='.xlsx' and item.file_size<100_000_000:
                    try:
                        raw=subprocess.run(['tar','-xOf',str(path),item.filename],capture_output=True,check=True).stdout
                        row['parsed']=xlsx_summary(io.BytesIO(raw));row['containerOnly']=False
                    except Exception as e:row['error']=str(e)
        findings.append('已读取可支持的表格全部单元格；嵌套压缩成员明确待处理，不计为全文已读。')
    else:
        listing=subprocess.run(['tar','-tf',str(path)],capture_output=True,check=True).stdout
        names,enc=decode(listing)
        for name in names.splitlines():entries.append({'path':name,'containerOnly':True})
        findings.append('已读取全部包内目录。压缩成员正文另行解析；只读包目录不等于读过包内全文。')
    return {'records':len(entries),'entries':entries,'findings':findings,'embeddedTexts':text_parts,'depth':depth}
def read_data(path):
    path=Path(path);ext=path.suffix.lower()
    if ext=='.csv':
        for enc in ('utf-8-sig','gb18030','utf-16'):
            try:
                with path.open(encoding=enc,newline='') as f:r=summarize_csv(f)
                return {**r,'encoding':enc}
            except UnicodeError:pass
        raise ValueError('unrecognized text encoding')
    if ext=='.xlsx':return xlsx_summary(path)
    if ext=='.doc':text=doc_text(path);return {'records':1,'text':text,'characters':len(text),'reader':'Word binary FIB/CLX piece table'}
    if ext in ('.json','.geojson','.lyrx'):
        text,enc=decode(path.read_bytes());return {**json_summary(json.loads(text)),'encoding':enc}
    if ext=='.tif':return tif_summary(path)
    if ext=='.gpkg' or ext=='.gdb':return vector_summary(path)
    if ext=='.pbf':return pbf_summary(path)
    if ext=='.gz':
        n=0;bytes_=0;first=[]
        with gzip.open(path,'rt',encoding='ascii',errors='replace') as f:
            for line in f:n+=1;bytes_+=len(line);first.extend([line.strip()] if len(first)<2 else [])
        return {'records':n,'uncompressedCharacters':bytes_,'firstRecords':first,'interpretation':'逐行读完压缩报文；字段含义须按ISD说明解释，不自行填充逐小时实测。'}
    if ext in ('.zip','.rar','.ppkx'):return archive_summary(path)
    if ext in ('.png','.jpg','.jpeg'):
        from PIL import Image
        with Image.open(path) as im:return {'records':1,'imageSize':list(im.size),'mode':im.mode,'format':im.format,'readingStatus':'image_structure_read_visual_review_pending'}
    return {'records':1,'readingStatus':'technical_component','interpretation':'技术组成文件，应通过所属数据库或工程软件读取，不作为独立文献。'}
