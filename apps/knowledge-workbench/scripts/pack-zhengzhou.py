"""Pack Zhengzhou layers locally. Inputs: ArcPy export directory, OSM gpkg, EPSG:4547 DSM, output directory, optional WorldPop TIFF."""
import json,math,sys,sqlite3,hashlib,base64,io,datetime
from pathlib import Path
from shapely import from_wkb, to_geojson, set_precision
from shapely.geometry import shape,LineString
from shapely.ops import transform
from pyproj import Transformer
from PIL import Image
import numpy as np
src,osm,dem,out=map(Path,sys.argv[1:5])
out.mkdir(exist_ok=True,parents=True)
layers={}
def add(k,p,g):
    if g.is_empty:return
    layers.setdefault(k,[]).append((p,g))
for k in json.loads((src/'inventory.json').read_text(encoding='utf8')):
    for line in (src/(k+'.jsonl')).read_text(encoding='utf8').splitlines():
        p,g=json.loads(line)
        add(k,p,shape(g))
c=sqlite3.connect(osm.resolve().as_uri()+"?mode=ro",uri=True)
assert 'WGS 84' in c.execute('select definition from gpkg_spatial_ref_sys where srs_id=(select srs_id from gpkg_geometry_columns where table_name="gis_osm_railways_free")').fetchone()[0]
for oid,blob,name in c.execute("select osm_id,geom,name from gis_osm_railways_free where fclass='subway'"):
    g=from_wkb(blob[8+[0,32,48,48,64][(blob[3]>>1)&7]:])
    add('line5' if name=='郑州地铁5号线' else 'metro',dict(name=name,osm_id=oid),g)
c.close()
proj=Transformer.from_crs(4326,4547,always_xy=True).transform
inv=Transformer.from_crs(4547,4326,always_xy=True).transform
def metric(g):return transform(proj,g)
img=Image.open(dem)
assert img.tag_v2[33550][:2]==(30.,30.) and 4547 in img.tag_v2[34735]
x0,y0=img.tag_v2[33922][3:5]
z=np.asarray(img)
def elev(pt):
    x,y=int((pt.x-x0)//30),int((y0-pt.y)//30)
    if not (0<=x<img.width and 0<=y<img.height) or z[y,x]<-500 or not np.isfinite(z[y,x]):return None
    return round(float(z[y,x]),1)
# Topology only at coincident OSM vertices. Never snap tracks to approximate station points.
parents={}
def root(a):
    while parents[a]!=a:
        parents[a]=parents[parents[a]]
        a=parents[a]
    return a
for k in ['line5','metro']:
    for p,g in layers[k]:
        a=g.coords[0]
        for b in g.coords:
            parents.setdefault(b,b)
            parents[root(b)]=root(a)
for k in ['line5','metro']:
    for p,g in layers[k]:p['network']=str(root(g.coords[0]))
tracks=[(p,metric(g)) for k in ['line5','metro'] for p,g in layers[k]]
sites=[]
for p,g in layers['reference_sites']:
    pt=metric(g)
    county=[v['name'] for v,t in layers['zhengzhou_counties_4547'] if t.covers(g)]
    nearest=min(tracks,key=lambda x:pt.distance(x[1]))
    near5=min(pt.distance(t) for _,t in tracks[:len(layers['line5'])])
    wet=[pt.distance(metric(s)) for _,s in layers['pond']]
    sites.append(dict(id=p['site_id'],name=p['name'],xy=list(g.coords[0]),precision=p['precision_note'],district='、'.join(county),
        elev=elev(pt),rail=round(pt.distance(nearest[1])),trackId=nearest[0]['osm_id'],network=nearest[0]['network'],line5=round(near5),pond1km=sum(x<=1000 for x in wet)))
for p,g in layers['important_facilities']+layers['pond']+layers['collapse']:
    p['elev']=elev(metric(g))
sites.sort(key=lambda s:s['id'])
assert [s['id'] for s in sites]==['S0'+str(i) for i in range(1,7)]
pairs=[]
for i,a in enumerate(sites):
    for b in sites[i+1:]:
        pairs.append(dict(a=a['id'],b=b['id'],meters=round(math.dist(proj(*a['xy']),proj(*b['xy']))),sharedTrackComponent=a['network']==b['network']))
for s in sites:del s['network']
def png(arr,coords):
    buf=io.BytesIO()
    Image.fromarray(arr).save(buf,format="PNG",optimize=True)
    return dict(url="data:image/png;base64,"+base64.b64encode(buf.getvalue()).decode(),coordinates=coords)
# Regrid the preview to Web Mercator. Elevations above use only original cells.
def preview(im,terrain):
    x,y=im.tag_v2[33922][3:5];dx,dy=im.tag_v2[33550][:2]
    code=4547 if terrain else 4326
    project=Transformer.from_crs(code,3857,always_xy=True).transform
    back=Transformer.from_crs(3857,code,always_xy=True).transform
    geo=Transformer.from_crs(3857,4326,always_xy=True).transform
    left,low,right,top=Transformer.from_crs(code,3857,always_xy=True).transform_bounds(x,y-im.height*dy,x+im.width*dx,y)
    h,w=(820,1440) if terrain else (180,360)
    xx,yy=back(*np.meshgrid(np.linspace(left,right,w),np.linspace(top,low,h)))
    values=np.asarray(im,dtype='float32')
    data=values[np.clip(((y-yy)/dy).astype(int),0,im.height-1),np.clip(((xx-x)/dx).astype(int),0,im.width-1)]
    valid=(data>=0)&np.isfinite(data)
    data=np.where(valid,data,0.)
    if terrain:
        gy,gx=np.gradient(data)
        shade=np.clip((gx+gy)*.7,-35,35)
        u=np.clip(data/650,0,1)
        rgba=np.stack([226+u*12+shade,240-u*31+shade,224-u*61+shade,valid*255],-1)
    else:rgba=np.stack([valid*219,valid*91,valid*44,valid*np.clip(np.log1p(data)*17,0,220)],-1)
    return png(np.clip(rgba,0,255).astype('uint8'),[geo(a,b) for a,b in [(left,top),(right,top),(right,low),(left,low)]])
rasters={'terrain':preview(img,True)}
if len(sys.argv)>5:rasters['population']=preview(Image.open(sys.argv[5]),False)
features=[]
for k,items in layers.items():
    for p,g in items:
        p.pop('network',None)
        rounded=set_precision(g.simplify(.000006,preserve_topology=True),.0000001,mode='pointwise')
        features.append(dict(type="Feature",properties=dict(p,layerKey=k),geometry=json.loads(to_geojson(rounded))))
payload=dict(eventId="zhengzhou720",version=1,created=datetime.datetime.now(datetime.timezone.utc).isoformat(),crs="EPSG:4547",sites=sites,pairs=pairs,counts={k:len(x) for k,x in layers.items()},rasters=rasters,collection=dict(type="FeatureCollection",features=features))
encoded=json.dumps(payload,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
summary={k:v for k,v in payload.items() if k not in ['collection','rasters']}
summary['digest']=hashlib.sha256(encoded).hexdigest()
(out/'layers.json').write_bytes(encoded)
(out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False),encoding='utf8')
print(len(encoded),payload['counts'],sites[3:5],pairs[12])
