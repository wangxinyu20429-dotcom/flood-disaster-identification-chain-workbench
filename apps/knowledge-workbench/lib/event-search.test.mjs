import test from 'node:test';
import assert from 'node:assert/strict';
import {eventLocation,initialFilters,indexEvents,searchEvents} from './event-search.ts';

const index=indexEvents([
 {id:'z',title:'郑州“7·20”特大暴雨洪涝',country:'中国 · 河南郑州',date:'2021-07-17 至 2021-07-23',local:true},
 {id:'a',title:'河流洪水',country:'德国',date:'2020年12月至2021年1月'},
 {id:'b',title:'湖区洪水',country:'中国 · 湖南',date:''},
 {id:'c',title:'暴雨',country:'美国 · 得州',date:'2021-07'}
]);
const find=filters=>searchEvents(index,{...initialFilters,...filters}).map(x=>x.event.id);
test('地名按国家分组，未知地区不猜测洲',()=>{
 assert.deepEqual(eventLocation('中国 · 河南郑州'),{continent:'亚洲',country:'中国'});
 assert.equal(eventLocation('危地马拉').continent,'北美洲');
 assert.equal(eventLocation('巴西').continent,'南美洲');
 assert.equal(eventLocation('澳大利亚').continent,'大洋洲');
 assert.equal(eventLocation('肯尼亚').continent,'非洲');
 assert.equal(eventLocation('地区待核').continent,'洲待核');
});
test('多个检索框取交集并兼容名称中的标点',()=>{
 assert.deepEqual(find({term:'郑州720',continent:'亚洲',country:'中国',year:'2021'}),['z']);
 assert.deepEqual(find({term:'暴雨',country:'美国',continent:'亚洲'}),[]);
 assert.deepEqual(find({term:'湖区 湖南',undated:true}),['b']);
});
test('部分年份和跨年区间按相交筛选，未知时间仅在不限或待核时出现',()=>{
 assert.deepEqual(find({year:'2021'}).sort(),['a','c','z']);
 assert.deepEqual(find({year:'2020'}),['a']);
 assert.deepEqual(find({year:'2022'}),[]);
 assert.deepEqual(find({undated:true}),['b']);
 assert.equal(find({}).length,4);
});
