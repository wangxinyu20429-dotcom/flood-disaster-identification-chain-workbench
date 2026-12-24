"""Read-only inventory of the explicitly authorized Zhengzhou research folder."""
from pathlib import Path
import csv,json,os
from datetime import datetime,timezone

ROOT=Path(r'E:\大数据文件夹\极端洪涝重大项目数据\郑州720')
OUT=Path(__file__).resolve().parents[1]/'lib'/'zhengzhou-catalogue.json'
FOLDERS={
 '00_目录与说明':('identification','目录与使用说明','定位原文件、读取来源与使用边界。','目录是文件说明，不是独立灾害事实。'),
 '01_调查报告与新闻':('event','调查报告与新闻','提取对象、状态变化、发生时间和官方调查结论。','分别记录发生时间、发布时间、转引关系和原文位置。'),
 '02_降雨气象与水文':('event','雨水情与工程证据','梳理致灾背景、工程节点和事件先后。','站点报文、格点产品、点值、经验估计和模拟输出分别使用；不能合并冒充实测连续过程。'),
 '03_积水与遥感':('geography','积水、遥感与影像','在识链前补充灾害位置、空间覆盖和观测时点。','灾后点位和退水期影像不能当作7月20日洪峰瞬时分布。'),
 '04_生命线与设施':('geography','设施、道路与桥梁','补充对象位置和可能的道路、水路与设施连接背景。','近期设施快照不是2021年状态；位置存在不等于受淹或功能失效。急救仿真资料列为暂缓参考。'),
 '05_事件库与灾情':('identification','事件集与灾情记录','整理郑州事件记录、状态变化和证据来源。','不同灾害库的事件尺度和合并规则不同，区域条目不能直接拆成未经证实的设施失效。'),
 '06_论文及数据溯源':('knowledge','文献与数据溯源','从论文原文提取机制、方法、成立条件和资料出处。','论文使用过的数据、公开图表和本地已取得原文件分别记录。模型复现材料暂缓。'),
 '07_待申请与缺口':('identification','资料线索与待取得项','保留具体对象、字段、时段及来源线索。','这些文件记录需求，不表示原始连续监测或工程几何已经取得。'),
 '08_郑州720重点研究区_ArcGISPro工程包':('geography','GIS工程与打包副本','查看已整理的工程及空间背景。','工程包可能包含前述数据的副本，不作为新增独立证据重复计数。'),
 'root':('identification','案例复盘与四表','阅读案例工作报告与对象、事件、关系、证据四表。','整理报告和四表需要回查原始材料，不替代原始证据。'),
}
metadata={}
index=ROOT/'00_目录与说明'/'数据总目录.csv'
if index.exists():
 for enc in ['utf-8-sig','gb18030']:
  try:
   rows=list(csv.DictReader(index.read_text(encoding=enc).splitlines()));break
  except UnicodeDecodeError:pass
 else:rows=[]
 metadata={r.get('本地相对路径','').replace('\\','/'):r for r in rows}

items=[]
def add(path,is_dir=False):
 rel=path.relative_to(ROOT).as_posix();folder=rel.split('/')[0] if '/' in rel else 'root'
 if folder not in FOLDERS:folder='root'
 st=path.stat();row=metadata.get(rel,{})
 size=st.st_size
 if is_dir:size=sum((Path(base)/f).stat().st_size for base,_,files in os.walk(path) for f in files)
 category,label,use,boundary=FOLDERS[folder]
 name=path.name
 reserve=folder.startswith('08_') or ('ArcGISPro工程包' in name and name.endswith('.zip')) or any(t.lower() in rel.lower() for t in ['EMS','急救','Chen2025','公开模型输入','WorldPop','IBTrACS','Gu等','全国历史洪涝','设计暴雨','CFDID'])
 role='空间数据集' if is_dir else ('压缩包' if path.suffix.lower() in ['.zip','.rar','.gz','.7z'] else row.get('资料性质','文件目录记录'))
 description=row.get('内容和备注','') or use
 if name=='README.md' or any(t in name for t in ['下载记录','下载来源','使用说明','总目录','数据开放目录','文件索引']):
  category='identification';role='说明与索引';description='资料目录、来源或使用说明；不是独立灾害事实。'+description
 if '已提取_水情与工程节点证据' in name:
  category='identification';role='整理后的事件证据';description='29条工程、水情和事件时间证据，保留来源、页码、时间精度和使用限制；调查、快报、经验估计与模型输出分别记录。'
 if name=='雨水情和淹没_公开报告点值.csv':description='29条公开雨水情或淹没点值，含时段、数值、单位和出处；可做关键时刻表，不能当作完整连续监测。'
 if '生命线中断恢复' in name:
  category='identification';role='整理后的事件证据';description='23条供电、通信和交通等官方披露；区分河南、郑州和具体设施范围，提取中断与恢复状态。'
 if name.endswith('.md') and any(t in name for t in ['工信部_通信','灾后供电交通恢复','人防防汛']):
  category='event';role='事件原文';description='查功能中断、恢复或防汛经过的原文；按具体设施、地区和统计时点使用。'
 if '重要设施点位_分类与来源' in name:description='设施名称、分类、坐标、快照日期与2021年核实状态。近期位置不能直接证明灾时受淹或失效。'
 if '桥梁与高架道路分段' in name:description='现有道路bridge标记分段，适合查道路连接背景；分段数不等于独立桥梁数量。'
 if '郑州720事件集' in name:
  category='identification';role='事件集整理表';description='首轮郑州主事件和子事件记录；保留原始出处，继续补充发生时间、对象身份与状态变化。'
 if name=='郑州720_对象事件关系证据四表.xlsx':
  category='identification';role='对象事件关系证据四表';description='分别记录物理对象、状态变化、关系和原始依据。已有记录不等于每条连接均已验证。'
 items.append({'path':rel,'name':name,'folder':folder,'category':category,'size':size,'lastModified':int(st.st_mtime*1000),'format':'GDB' if is_dir else path.suffix.lstrip('.').upper() or 'FILE','directory':is_dir,'reserve':reserve,'role':role,'description':description,'url':row.get('出处或入口',''),'sha256':row.get('SHA256','')})

for base,dirs,files in os.walk(ROOT):
 dirs.sort();files.sort()
 for name in list(dirs):
  if name.lower().endswith('.gdb'):
   add(Path(base)/name,True);dirs.remove(name)
 for name in files:
  if name.startswith('~$') or name.endswith('.lock') or name.lower() in ['thumbs.db','.ds_store']:continue
  add(Path(base)/name)
out={'rootId':'zhengzhou720','rootName':'郑州720','rootPath':str(ROOT),'snapshotDate':'2026-12-01','yuqueUrl':'https://dlut-water.yuque.com/gdlb9i/project_doc/iuhmpucgssos4yy3','folders':[{'id':id,'category':v[0],'name':v[1],'use':v[2],'boundary':v[3]} for id,v in FOLDERS.items()], 'files':items}
OUT.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'indexed_files_or_datasets':len(items),'core_entries':sum(not x['reserve'] for x in items),'reference_entries':sum(x['reserve'] for x in items),'output':str(OUT)},ensure_ascii=False))
