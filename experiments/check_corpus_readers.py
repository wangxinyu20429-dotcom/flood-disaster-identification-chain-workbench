import io,json,pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'src'))
from flood_cascade.data_readers import summarize_csv,json_summary,wire,_packed
from flood_cascade.corpus_bundle import supported,merge_reviews,source_work_id
class CorpusIntegrityTests(unittest.TestCase):
 def test_all_rows_and_malformed_width(self):
  r=summarize_csv(io.StringIO('id,value\n1,3\n2,\n3,6,extra\n'))
  self.assertEqual(r['records'],3);self.assertEqual(r['rowLengthMismatches'],1);self.assertEqual(r['missingByField']['value'],1)
 def test_geojson_is_not_a_causal_observation(self):
  r=json_summary({'type':'FeatureCollection','features':[{'geometry':{'type':'Point'},'properties':{'amenity':'hospital'}}]})
  self.assertEqual(r['features'],1);self.assertNotIn('knowledge',r)
 def test_quote_must_match_its_page(self):
  d={'pages':[{'text':'flood caused outage','blocks':[]},{'text':'no outage reported','blocks':[]}]}
  self.assertTrue(supported({'evidence':[{'page':1,'quote':'flood caused outage'}]},d))
  self.assertFalse(supported({'evidence':[{'page':2,'quote':'flood caused outage'}]},d))
  self.assertFalse(supported({'evidence':[{'page':1,'quote':'invented mechanism'}]},d))
 def test_dense_protobuf_varints(self):
  self.assertEqual(_packed(bytes([0,1,2,0,130,1])),[0,1,2,0,130])
 def test_manifestations_share_work_but_titles_do_not_prove_identity(self):
  self.assertEqual(source_work_id([{'doi':'https://doi.org/10.1234/ABC'}]),'doi:10.1234/abc')
  self.assertEqual(source_work_id([{'metadata':{'DOI':'doi:10.1234/abc'}}]),'doi:10.1234/abc')
  self.assertEqual(source_work_id([{'title':'same title','zoteroKey':'KEY-A'}]),'zotero:KEY-A')
  self.assertIsNone(source_work_id([{'title':'same title'}]))
 def test_conflicting_identity_is_not_silently_resolved(self):
  self.assertIsNone(source_work_id([{'doi':'10.1234/a','zoteroKey':'A'},{'doi':'10.1234/b','zoteroKey':'A'}]))
  self.assertIsNone(source_work_id([{'zoteroKey':'A'},{'zoteroKey':'B'}]))
  self.assertEqual(source_work_id([{'doi':'10.1234/a'},{'doi':'https://doi.org/10.1234/A'}]),'doi:10.1234/a')
 def test_continued_reading_replaces_interpretation_without_inventing_completion(self):
  old={'overview':'old','readingStatus':'partial_text_gaps','pagesInspected':[1,2],'knowledge':[{'id':'claim-a','claim':'old interpretation'}]}
  new={'overview':'corrected','readingStatus':'semantic_read_partial','pagesInspected':[2,3],'knowledge':[{'id':'claim-a','claim':'corrected interpretation'}]}
  result=merge_reviews(old,new)
  self.assertEqual(result['overview'],'corrected')
  self.assertEqual(result['pagesInspected'],[1,2,3])
  self.assertEqual(result['readingStatus'],'partial_text_gaps')
  self.assertEqual(result['knowledge'],new['knowledge'])
  new['resolvedTextGaps']=True
  self.assertEqual(merge_reviews(old,new)['readingStatus'],'semantic_read_partial')
if __name__=='__main__':unittest.main()
