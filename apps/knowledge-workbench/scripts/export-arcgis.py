import arcpy,sys,json,os
from pathlib import Path
out=Path(sys.argv[2])
out.mkdir(exist_ok=True,parents=True)
p=arcpy.mp.ArcGISProject(sys.argv[1])
m=p.listMaps('郑州720_事件与数据综合鸟瞰')[0]
fields={
 'reference_sites':'site_name site_id precision_note coordinate_basis',
 'obs_points_0723':'place_name point_id snapshot_bjt hazard coord_note',
 'important_facilities':'name osm_id kind snapshot',
 'bridge_segments':'name osm_id bridge layer',
 'osm_roads_2026':'name osm_id fclass layer',
 'zhengzhou_counties_4547':'县名',
 'zhengzhou_water':'name','zhengzhou_rivers':'name','zhengzhou_major_rivers':'name',
 'zhengzhou_stations':'站名','traffic_unique_place_refs':'location_text report_bjt position_note',
 'osm_facility_areas_2026':'name fclass','local_image_envelopes':'scene_id acq_bjt','era5_grid_references':'point_id note'}
wgs=arcpy.SpatialReference(4326)
index={}
for l in m.listLayers():
 if l.isGroupLayer or not l.supports('DATASOURCE'):continue
 k=os.path.basename(l.dataSource)
 if l.isRasterLayer and ('30米' in l.name or 'WorldPop' in l.name):
  print(l.dataSource)
  r=arcpy.Raster(l.dataSource)
  print(r.spatialReference.factoryCode,r.width,r.height,r.meanCellWidth,r.extent.XMin,r.extent.YMax,r.noDataValue)
  continue
 if k not in fields:continue
 assert not l.isBroken
 cols=fields[k].split()
 code='pond' if '积水点' in l.name else 'collapse' if '塌方点' in l.name else k
 with (out/(code+'.jsonl')).open("w",encoding='utf8') as fd:
  n=0
  for geom,*attrs in arcpy.da.SearchCursor(l.dataSource if k=="important_facilities" else l,['SHAPE@',*cols],spatial_reference=wgs):
   if not geom:continue
   d=dict(zip(['name',*cols[1:]],attrs))
   # Retain source identifiers and feature geometries, not machine paths.
   fd.write(json.dumps([d,geom.__geo_interface__],ensure_ascii=False,default=str)+'\n')
   n+=1
 index[code]=[l.name,n]
 print(code,n,flush=True)
(out/'inventory.json').write_text(json.dumps(index,ensure_ascii=False),encoding='utf8')
