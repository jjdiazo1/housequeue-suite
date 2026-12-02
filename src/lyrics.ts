export type LyricsResult={lyrics:string|null;instrumental:boolean};
const cache=new Map<string,LyricsResult>();
export async function findLyrics(title:string,artist:string,duration:number,request:typeof fetch=fetch):Promise<LyricsResult>{
 const query=new URLSearchParams({track_name:title,artist_name:artist});
 if(duration>0)query.set('duration',String(Math.round(duration)));
 const key=query.toString();if(cache.has(key))return cache.get(key)!;
 const response=await request(`https://lrclib.net/api/get?${query}`,{headers:{'User-Agent':'Housequeue/0.0.1'},signal:AbortSignal.timeout(8000)});
 if(response.status===404)return {lyrics:null,instrumental:false};
 if(!response.ok)throw new Error('Lyrics provider is unavailable.');
 const data=await response.json();
 const result={lyrics:typeof data.plainLyrics==='string'?data.plainLyrics.slice(0,100000):null,instrumental:data.instrumental===true};
 if(cache.size>=100)cache.delete(cache.keys().next().value!);
 cache.set(key,result);return result;
}
