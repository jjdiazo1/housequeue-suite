import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/store.ts';
import {normalizeTrack} from '../src/catalog.ts';
const track={id:'123',title:'Test song',artist:'Artist',album:'Album',duration:200,artwork:'',url:'https://music.apple.com/fr/album/test/100?i=123'};
test('requests append in order, retain attribution, and are idempotent',()=>{
 const store=new Store(':memory:');const a=store.join('A');const b=store.join('B');
 const first=store.enqueue(a,track,'request-1');store.enqueue(b,{...track,id:'124'},'request-2');
 assert.deepEqual(store.enqueue(a,track,'request-1'),first);
 assert.deepEqual(store.entries().map(e=>[e.name,e.track.id]),[['A','123'],['B','124']]);store.db.close();
});
test('duplicate recordings are rejected; participants have admin access by default',()=>{
 const store=new Store(':memory:');const guest=store.join('Guest');assert.equal(guest.role,'admin');
 store.enqueue(guest,track,'first');assert.throws(()=>store.enqueue(guest,track,'second'),/already in the queue/);store.db.close();
});
test('failed tracks do not block the next queued song',()=>{
 const store=new Store(':memory:');const guest=store.join('Guest');
 const first=store.enqueue(guest,track,'a');store.enqueue(guest,{...track,id:'456'},'b');store.update(String(first.id),'failed','Unavailable');
 assert.equal(store.next().track.id,'456');store.db.close();
});
test('catalog normalization rejects arbitrary URLs and non-streamable content',()=>{
 const raw={kind:'song',isStreamable:true,trackId:123,trackName:'Test',artistName:'Artist',trackViewUrl:track.url};
 assert.equal(normalizeTrack(raw)?.id,'123');
 assert.equal(normalizeTrack({...raw,isStreamable:false}),null);
 assert.equal(normalizeTrack({...raw,trackViewUrl:'https://attacker.example/?i=123'}),null);
 assert.equal(normalizeTrack({...raw,trackViewUrl:'https://music.apple.com/fr/album/test/100?i=456'}),null);
});

test('songs delivered to Music are not sent again and still reject duplicates',()=>{
 const store=new Store(':memory:');const guest=store.join('Guest');
 const entry=store.enqueue(guest,track,'first');store.update(entry.id,'queued');
 assert.equal(store.next(),undefined);
 assert.throws(()=>store.enqueue(guest,track,'second'),/already in the queue/);
 store.enqueue(guest,{...track,id:'456'},'next');
 assert.equal(store.next().track.id,'456');store.db.close();
});

test('owners retain control; revoked permissions and chosen avatars persist',()=>{
 const store=new Store(':memory:');const owner=store.join('Host','owner');const guest=store.join('Friend','admin','Otter');
 store.setAccess(guest.id,false);assert.equal(store.person(guest.id)?.role,'guest');
 store.setAccess(owner.id,false);assert.equal(store.person(owner.id)?.role,'owner');
 store.setAvatar(guest.id,'Owl');store.enqueue(guest,track,'a');assert.equal(store.entries()[0].avatar,'Owl');
 assert.throws(()=>store.setAvatar(guest.id,'invalid'),/available avatars/);
 store.setAccess(guest.id,true);assert.equal(store.person(guest.id)?.role,'admin');store.db.close();
});

test('shortcuts belong only to their profile and duplicate links update the name',()=>{
 const store=new Store(':memory:');const a=store.join('A');const b=store.join('A');
 const url='https://music.apple.com/co/station/smooth-jazz/ra.985496511?l=en-GB';
 store.saveShortcut(a.id,'Smooth Jazz','link',url);
 assert.equal(store.shortcuts(b.id).length,0);
 store.saveShortcut(a.id,'Jazz radio','link',url);
 assert.equal(store.shortcuts(a.id).length,1);
 assert.equal(store.shortcuts(a.id)[0].title,'Jazz radio');
 const id=String(store.shortcuts(a.id)[0].id);
 store.removeShortcut(b.id,id);assert.equal(store.shortcuts(a.id).length,1);
 store.saveShortcut(b.id,'Evening jazz','search','jazz piano');
 assert.equal(store.shortcuts(b.id)[0].kind,'search');
 store.removeShortcut(a.id,id);assert.equal(store.shortcuts(a.id).length,0);
 assert.throws(()=>store.saveShortcut(a.id,'Bad','link','https://example.com/station/test'),/supported/);
 assert.throws(()=>store.saveShortcut(a.id,'Bad','link','https://music.apple.com@evil.example/co/station/test'),/supported/);
 assert.throws(()=>store.saveShortcut(a.id,'Bad','search','a'),/2–120/);
 store.db.close();
});


test('Play Next precedes delivered songs, keeps attribution, and later additions remain last',()=>{
 const store=new Store(':memory:');
 try{
  const a=store.join('A'),b=store.join('B');
  const first=store.enqueue(a,track,'first');store.update(first.id,'queued');
  const next=store.enqueue(b,{...track,id:'456'},'next');store.placeNext(next.id);store.update(next.id,'queued');
  const last=store.enqueue(a,{...track,id:'789'},'last');
  assert.deepEqual(store.entries().map(e=>[e.id,e.name]),[[next.id,'B'],[first.id,'A'],[last.id,'A']]);
  assert.deepEqual(store.enqueue(b,{...track,id:'456'},'next'),next);
  const newer=store.enqueue(a,{...track,id:'890'},'newer');store.placeNext(newer.id);
  assert.equal(store.entries()[0].id,newer.id);
 }finally{store.db.close();}
});
