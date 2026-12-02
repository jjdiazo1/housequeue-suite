import type {Store,Track} from './store.ts';
import type {PlayerState} from './player.ts';

type Player={status():Promise<PlayerState>;enqueue(track:Track):Promise<PlayerState>};
export type Playback={active:any;enabled:boolean;bridge:PlayerState};

export async function syncPlayback(store:Store,player:Player,state:Playback,onStarting=()=>{}) {
 try{
  state.bridge=await player.status();
  const matches=(entry:any)=>(state.bridge.title??'').toLocaleLowerCase()===entry.track.title.toLocaleLowerCase();
  if(state.active && !matches(state.active)){
   store.update(state.active.id,'played');state.active=null;
  }
  if(!state.active)state.active=store.entries().find((entry:any)=>entry.status==='queued' && matches(entry))??null;
  if(state.active)store.update(state.active.id,state.bridge.playing?'playing':'paused');
  // Music owns track transitions and Autoplay. An empty room queue sends no commands.
  if(state.enabled){
   const entry=store.next();
   if(entry){
    store.update(entry.id,'starting');onStarting();
    try{state.bridge=await player.enqueue(entry.track);store.update(entry.id,'queued');}
    catch(error:any){store.update(entry.id,'failed',error.message);state.enabled=false;state.bridge={ok:false,error:error.message};}
   }
  }
 }catch(error:any){state.bridge={ok:false,error:error.message};state.enabled=false;}
}
