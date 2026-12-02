import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findLyrics} from '../src/lyrics.ts';
test('lyrics lookup encodes metadata and preserves plain lyrics',async()=>{
 const result=await findLyrics('A & B','Artist / Test',123.4,async(url:any)=>{
  const query=new URL(url).searchParams;assert.equal(query.get('track_name'),'A & B');assert.equal(query.get('artist_name'),'Artist / Test');assert.equal(query.get('duration'),'123');
  return new Response(JSON.stringify({plainLyrics:'First line\nSecond line',instrumental:false}));
 });assert.deepEqual(result,{lyrics:'First line\nSecond line',instrumental:false});
});
test('missing and instrumental lyrics are distinct from provider failures',async()=>{
 assert.deepEqual(await findLyrics('Missing','Test',0,async()=>new Response('',{status:404})),{lyrics:null,instrumental:false});
 assert.deepEqual(await findLyrics('Instrumental','Test',0,async()=>new Response(JSON.stringify({instrumental:true,plainLyrics:null}))),{lyrics:null,instrumental:true});
 await assert.rejects(findLyrics('Unavailable','Test',0,async()=>new Response('',{status:503})),/unavailable/);
});
