import type { Track } from './store.ts';
export function normalizeTrack(raw:any):Track|null {
  if(raw.kind!=='song' || raw.isStreamable!==true || !Number.isSafeInteger(raw.trackId)) return null;
  let url:URL;
  try { url=new URL(raw.trackViewUrl); } catch { return null; }
  if(url.protocol!=='https:' || url.hostname!=='music.apple.com' || url.searchParams.get('i')!==String(raw.trackId)) return null;
  url.searchParams.delete('uo');
  const artwork=typeof raw.artworkUrl100==='string' && /^https:\/\/[^/]+\.mzstatic\.com\//.test(raw.artworkUrl100) ? raw.artworkUrl100 : '';
  return {id:String(raw.trackId),title:String(raw.trackName??''),artist:String(raw.artistName??''),album:String(raw.collectionName??''),duration:Number(raw.trackTimeMillis??0)/1000,artwork,url:url.toString()};
}
export class Catalog {
  cache=new Map<string,{expires:number;tracks:Track[]}>();
  tracks=new Map<string,Track>();
  inflight=new Map<string,Promise<Track[]>>();
  lastRequest=0;
  country:string;
  constructor(country:string) { this.country=country; }
  async search(query:string) {
    const key=query.toLowerCase();
    const cached=this.cache.get(key);
    if(cached && cached.expires>Date.now()) return cached.tracks;
    const running=this.inflight.get(key); if(running) return running;
    if(this.inflight.size || Date.now()-this.lastRequest<3100) throw new Error('Search is busy. Please try again in a few seconds.');
    this.lastRequest=Date.now();
    const promise=this.fetch(query);this.inflight.set(key,promise);
    try {const tracks=await promise; this.cache.set(key,{expires:Date.now()+300_000,tracks}); if(this.cache.size>100)this.cache.delete(this.cache.keys().next().value!);return tracks;}finally{this.inflight.delete(key);}
  }
  async fetch(query:string) {
    const url=new URL('https://itunes.apple.com/search');
    url.search=new URLSearchParams({term:query,entity:'song',media:'music',country:this.country,limit:'30'}).toString();
    const response=await fetch(url,{signal:AbortSignal.timeout(15_000)});
    if(!response.ok) throw new Error('Apple search is unavailable. Please try again shortly.');
    const body=await response.json() as any;
    const tracks=(body.results??[]).map(normalizeTrack).filter(Boolean) as Track[];
    for(const track of tracks)this.tracks.set(track.id,track);
    // Bound metadata retained by a long-running room.
    while(this.tracks.size>3000)this.tracks.delete(this.tracks.keys().next().value!);
    return tracks;
  }
}
