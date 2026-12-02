import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/store.ts';
import {syncPlayback,type Playback} from '../src/playback.ts';

const track={id:'123',title:'Requested song',artist:'Artist',album:'Album',duration:200,artwork:'',url:'https://music.apple.com/fr/album/test/100?i=123'};
test('Music keeps playing through an empty room queue and later requests only append',async()=>{
 const store=new Store(':memory:');
 try{
  const guest=store.join('Guest');const entry=store.enqueue(guest,track,'first');store.update(entry.id,'queued');
  let title=track.title;const commands:string[]=[];
  const player={
   async status(){return {ok:true,playing:true,title};},
   async enqueue(song:typeof track){commands.push('enqueue:'+song.id);return {ok:true,playing:true,title};},
   async pause(){commands.push('pause');return {ok:true};},
   async resume(){commands.push('resume');return {ok:true};},
   async skip(){commands.push('skip');return {ok:true};},
  };
  const state:Playback={active:null,enabled:true,bridge:{ok:true}};
  await syncPlayback(store,player,state);assert.equal(state.active.id,entry.id);
  title='Autoplay recommendation';
  await syncPlayback(store,player,state);
  await syncPlayback(store,player,state);
  assert.equal(state.active,null);assert.equal(state.bridge.playing,true);
  assert.equal(state.enabled,true);assert.deepEqual(store.entries(),[]);assert.deepEqual(commands,[]);
  store.enqueue(guest,{...track,id:'456',title:'Next request'},'second');
  await syncPlayback(store,player,state);await syncPlayback(store,player,state);
  assert.deepEqual(commands,['enqueue:456']);assert.equal(state.bridge.title,title);
 }finally{store.db.close();}
});
