import {createServer} from 'node:http';
import {readFileSync,mkdirSync,existsSync,writeFileSync} from 'node:fs';
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {networkInterfaces} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import QRCode from 'qrcode';
import {Store,AVATARS} from './store.ts';
import {Catalog} from './catalog.ts';
import {MacPlayer} from './player.ts';
import {findLyrics} from './lyrics.ts';
import {syncPlayback} from './playback.ts';
const root=fileURLToPath(new URL('../',import.meta.url));
const data=process.env.HOUSEQUEUE_DATA_DIR??join(root,'data');mkdirSync(data,{recursive:true,mode:0o700});
const configPath=join(data,'admin.json');
if(!existsSync(configPath))writeFileSync(configPath,JSON.stringify({Host:randomBytes(24).toString('hex'),'Co-host':randomBytes(24).toString('hex')},null,2),{mode:0o600});
const adminKeys=JSON.parse(readFileSync(configPath,'utf8'));
const store=new Store(join(data,'room.sqlite'));
const catalog=new Catalog((process.env.APPLE_STOREFRONT??'FR').toUpperCase());
const player=new MacPlayer();
const port=Number(process.env.PORT??4317);
const addresses=Object.values(networkInterfaces()).flat().filter((n:any)=>n?.family==='IPv4'&&!n.internal).map((n:any)=>n.address);
const hostnames=new Set(['localhost','127.0.0.1',...addresses]);
const joinUrl=`http://${addresses[0]??'localhost'}:${port}`;
let active:any=null;let busy=false;let enabled=false;let bridge:any={ok:false,error:'Checking Music connection…'};
const connections=new Map<string,number>();
const publicId=(id:string)=>createHash('sha256').update(id).digest('hex');
const publicPerson=(p:any)=>({id:publicId(p.id),name:p.name,avatar:p.avatar,role:p.role});
const publicState=()=>({people:store.people().map(p=>({...publicPerson(p),online:connections.has(p.id)})),avatars:AVATARS,queue:store.entries().map(({person,request_key,...entry}:any)=>({...entry,personId:publicId(person)})),player:bridge,enabled,busy,currentId:active?.id??null,joinUrl,country:catalog.country});
let lastBroadcast='';const listeners=new Set<any>();
function publish(){const state=JSON.stringify(publicState());if(state===lastBroadcast)return;lastBroadcast=state;for(const client of listeners)client.write(`data: ${state}\n\n`);}
async function tick(){
 if(busy)return;busy=true;
 const state={active,enabled,bridge};
 try{await syncPlayback(store,player,state,publish);}
 finally{active=state.active;enabled=state.enabled;bridge=state.bridge;busy=false;publish();}
}
function equal(a:string,b:string){const x=Buffer.from(a);const y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
const rate=new Map<string,{time:number;count:number}>();
function limited(key:string,limit:number){const now=Date.now();let r=rate.get(key);if(!r||now-r.time>60_000){r={time:now,count:0};rate.set(key,r);}return ++r.count>limit;}
async function body(req:any){let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>8192)throw new Error('Request is too large.');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString()||'{}');}
const server=createServer(async(req,res)=>{
 const send=(status:number,value:any)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
 try{
  const host=new URL(`http://${req.headers.host??''}`);
  if(!hostnames.has(host.hostname)||host.port!==String(port))return send(403,{error:'Invalid host.'});
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://*.mzstatic.com; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  const url=new URL(req.url??'/',host);
  const session=String(req.headers.cookie??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('hq='))?.slice(3)??'';
  const person=store.person(session);
  const ip=req.socket.remoteAddress??'';
  if(req.method==='POST'){
   if(req.headers.origin!==host.origin||!String(req.headers['content-type']).startsWith('application/json'))return send(403,{error:'Use this page to submit requests.'});
   if(limited(`post:${ip}`,120))return send(429,{error:'Too many requests. Please wait a minute.'});
  }
  if(req.method==='GET'&&url.pathname==='/api/me')return send(200,{person:person?publicPerson(person):null,profileToken:person?.id});
  if(req.method==='POST'&&url.pathname==='/api/switch'){
   const input=await body(req);const p=store.person(String(input.token??''));
   if(!p)return send(401,{error:'This saved profile is no longer available. Join again.'});
   res.setHeader('Set-Cookie',`hq=${p.id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`);
   return send(200,{person:publicPerson(p),profileToken:p.id});
  }
  if(req.method==='POST'&&url.pathname==='/api/join'){
   const input=await body(req);const name=String(input.name??'').trim().slice(0,32);
   if(!name)return send(400,{error:'Enter your name to join.'});
   let role='admin';let actualName=name;
   if(input.adminKey){const match=Object.entries(adminKeys).find(([,key])=>equal(String(key),String(input.adminKey)));if(!match)return send(403,{error:'Invalid admin link.'});role='owner';actualName=match[0];}
   const p=store.join(actualName,role,String(input.avatar??AVATARS[0]));res.setHeader('Set-Cookie',`hq=${p.id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`);publish();return send(200,{person:publicPerson(p),profileToken:p.id});
  }
  if(url.pathname==='/api/shortcuts'){
   if(!person)return send(401,{error:'Choose your profile first.'});
   if(req.method==='GET')return send(200,{shortcuts:store.shortcuts(person.id)});
   if(req.method==='POST'){
    const input=await body(req);
    if(input.action==='remove')store.removeShortcut(person.id,String(input.id));
    else store.saveShortcut(person.id,String(input.title??''),String(input.kind??''),String(input.value??''));
    return send(200,{shortcuts:store.shortcuts(person.id)});
   }
  }
  if(req.method==='POST'&&url.pathname==='/api/shortcut/open'){
   if(!person || person.role==='guest')return send(403,{error:'Admin access is required to open Music on the house Mac.'});
   const input=await body(req);const shortcut=store.shortcuts(person.id).find(s=>s.id===input.id);
   if(!shortcut || shortcut.kind!=='link')return send(404,{error:'Shortcut not found.'});
   if(busy)return send(409,{error:'Music is responding. Try again in a moment.'});
   busy=true;try{await player.openShortcut(String(shortcut.value));}finally{busy=false;publish();}
   return send(200,{ok:true});
  }
  if(req.method==='POST'&&url.pathname==='/api/profile'){
   if(!person)return send(401,{error:'Join the room first.'});
   const input=await body(req);store.setAvatar(person.id,String(input.avatar));publish();return send(200,{person:publicPerson(store.person(person.id))});
  }
  if(req.method==='POST'&&url.pathname==='/api/access'){
   if(person?.role!=='owner')return send(403,{error:'Only the room owners can change admin access.'});
   const input=await body(req);const target=store.people().find(p=>publicId(p.id)===input.id);
   if(!target)return send(404,{error:'Person not found.'});
   if(target.role==='owner')return send(403,{error:'Room owners retain admin access.'});
   if(typeof input.allowed!=='boolean')return send(400,{error:'Invalid access setting.'});
   store.setAccess(target.id,input.allowed);publish();return send(200,{ok:true});
  }
  if(req.method==='GET'&&url.pathname==='/api/state')return send(200,publicState());
  if(req.method==='GET'&&url.pathname==='/api/events'){
   if(listeners.size>=100)return send(503,{error:'Room is full.'});
   if(person)connections.set(person.id,(connections.get(person.id)??0)+1);
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'});res.write(`data: ${JSON.stringify(publicState())}\n\n`);listeners.add(res);publish();
   const timer=setInterval(()=>res.write(': heartbeat\n\n'),20_000);req.on('close',()=>{clearInterval(timer);listeners.delete(res);if(person){const count=(connections.get(person.id)??1)-1;if(count)connections.set(person.id,count);else connections.delete(person.id);}publish();});return;
  }
  if(req.method==='GET'&&url.pathname==='/api/lyrics'){
   if(!person)return send(401,{error:'Join the room first.'});
   const title=(url.searchParams.get('title')??'').trim();const artist=(url.searchParams.get('artist')??'').trim();const duration=Number(url.searchParams.get('duration')??0);
   if(!title||title.length>300||artist.length>500||!Number.isFinite(duration)||duration<0||duration>86400)return send(400,{error:'Invalid song details.'});
   if(limited(`lyrics:${session}`,30))return send(429,{error:'Please wait before trying lyrics again.'});
   try{return send(200,await findLyrics(title,artist,duration));}catch{return send(503,{error:'Lyrics could not load. Try Genius.'});}
  }
  if(req.method==='GET'&&url.pathname==='/api/search'){
   if(!person)return send(401,{error:'Join the room first.'});
   const q=(url.searchParams.get('q')??'').trim();if(q.length<2||q.length>120)return send(400,{error:'Search with 2–120 characters.'});
   if(limited(`search:${session}`,20))return send(429,{error:'Please wait a minute before searching again.'});
   return send(200,{tracks:await catalog.search(q)});
  }
  if(req.method==='POST'&&url.pathname==='/api/queue'){
   if(!person)return send(401,{error:'Join the room first.'});const input=await body(req);
   const track=catalog.tracks.get(String(input.trackId));if(!track)return send(400,{error:'Search again to refresh this song.'});
   if(typeof input.requestKey!=='string'||input.requestKey.length>80||!input.requestKey)return send(400,{error:'Invalid request.'});
   if(input.position!==undefined && !['next','last'].includes(input.position))return send(400,{error:'Invalid queue position.'});
   if(input.position==='next'){
    if(person.role==='guest')return send(403,{error:'Admin access is required to choose the next song.'});
    if(busy)return send(409,{error:'Music is responding. Try again in a moment.'});
    busy=true;
    try{
     const entry=store.enqueue(person,track,input.requestKey);
     const saved=store.entries().find((e:any)=>e.id===entry.id);
     if(saved?.status==='pending'){
      store.update(entry.id,'starting');publish();
      try{bridge=await player.playNext(track);store.placeNext(entry.id);store.update(entry.id,'queued');}
      catch(error:any){store.update(entry.id,'failed',error.message);throw error;}
     }
     return send(201,entry);
    }finally{busy=false;publish();}
   }
   const entry=store.enqueue(person,track,input.requestKey);publish();return send(201,entry);
  }
  if(req.method==='POST'&&url.pathname==='/api/control'){
   if(!person||person.role==='guest')return send(403,{error:'Your admin access has been disabled by a room owner.'});
   if(busy)return send(409,{error:'Music is responding. Please try again in a moment.'});
   const input=await body(req);busy=true;
   try{
    if(input.action==='start'){enabled=true;await player.resume();}
    else if(input.action==='pause'){enabled=false;await player.pause();if(active)store.update(active.id,'paused');}
    else if(input.action==='skip'){await player.skip();if(active){store.update(active.id,'played');active=null;}enabled=true;}
    else if(input.action==='retry'){const entry=store.entries().find((e:any)=>e.id===input.id&&e.status==='failed');if(entry)store.update(entry.id,'pending');}
    else if(input.action==='remove'){
     const entry=store.entries().find((e:any)=>e.id===input.id);
     if(entry && ['queued','playing','paused'].includes(entry.status))return send(409,{error:'This song is already in Apple Music. Remove it from Music’s Playing Next queue.'});
     store.update(String(input.id),'removed');if(active?.id===input.id)active=null;}
    else return send(400,{error:'Unknown control.'});
   }finally{busy=false;publish();}
   void tick();return send(200,{ok:true});
  }
  if(req.method==='GET'&&url.pathname==='/qr.svg'){res.writeHead(200,{'Content-Type':'image/svg+xml'});return res.end(await QRCode.toString(joinUrl,{type:'svg',margin:1,color:{dark:'#152d37',light:'#ffffff'}}));}
  const files:Record<string,[string,string]>={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css']};
  if(req.method==='GET'&&files[url.pathname]){const[file,type]=files[url.pathname];res.writeHead(200,{'Content-Type':type});return res.end(readFileSync(join(root,'public',file)));}
  send(404,{error:'Not found.'});
 }catch(error:any){send(400,{error:error.message??'Something went wrong.'});}
});
server.listen(port,'0.0.0.0',()=>{console.log(`Housequeue: http://localhost:${port}\nGuest room: ${joinUrl}\nAdmin links are in data/admin-links.txt`);});
writeFileSync(join(data,'admin-links.txt'),Object.entries(adminKeys).map(([name,key])=>`${name}: http://localhost:${port}/#admin=${key}`).join('\n')+'\n',{mode:0o600});
setInterval(()=>void tick(),1800);void tick();
setInterval(()=>{for(const[key,value]of rate)if(Date.now()-value.time>120_000)rate.delete(key);},60_000).unref();
