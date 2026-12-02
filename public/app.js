const $=id=>document.getElementById(id);
const avatars={Fox:'🦊',Otter:'🦦',Owl:'🦉',Panda:'🐼',Koala:'🐨',Lynx:'🐱',Gecko:'🦎',Robin:'🐦'};
let selectedAvatar='Fox',events;
const isAdmin=()=>person&&person.role!=='guest';
function avatarBadge(value){const el=node('span','avatar',avatars[value]||avatars.Fox);el.setAttribute('role','img');el.setAttribute('aria-label',value);return el;}
function avatarPicker(target,selected,onSelect){$(target).replaceChildren();for(const [name]of Object.entries(avatars)){const b=node('button','avatar-choice');b.type='button';b.append(avatarBadge(name));b.setAttribute('aria-label',name);b.setAttribute('aria-pressed',String(selected===name));b.onclick=()=>onSelect(name);$(target).append(b);}}
function renderJoinAvatars(){avatarPicker('join-avatars',selectedAvatar,name=>{selectedAvatar=name;renderJoinAvatars();});}
renderJoinAvatars();
let person=null,state=null,results=[],adminKey=new URLSearchParams(location.hash.slice(1)).get('admin');
if(adminKey)history.replaceState(null,'',location.pathname);
let feedbackTimer;
function feedback(message,error=false){$('feedback').textContent=message;$('feedback').className=error?'error':'';$('feedback').hidden=false;clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>$('feedback').hidden=true,6000);}
async function api(path,body){const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const value=await response.json();if(!response.ok)throw new Error(value.error??'Request failed.');return value;}
function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
function time(seconds){return `${Math.floor((seconds||0)/60)}:${String(Math.floor((seconds||0)%60)).padStart(2,'0')}`;}
function entered(){ $('join-panel').hidden=!!person;$('room').hidden=!person;$('mobile-player').hidden=!person||!listeningTrack();if(person){$('identity').replaceChildren(avatarBadge(person.avatar),node('span','',`${person.name}${isAdmin()?' · Admin':''}`));$('admin-controls').hidden=!isAdmin();if(state)renderState();loadShortcuts();}else renderSavedProfiles();}
$('join-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const joined=await api('/api/join',{name:$('name').value,avatar:selectedAvatar,...(adminKey?{adminKey}:{})});person=joined.person;rememberProfile(person,joined.profileToken);adminKey=null;connectEvents();entered();$('query').focus();}catch(error){feedback(error.message,true);}finally{button.disabled=false;}});
if(adminKey){$('name').value='House admin';$('join-form').requestSubmit();}else api('/api/me').then(value=>{person=value.person;if(person){rememberProfile(person,value.profileToken);connectEvents();}entered();}).catch(error=>feedback(error.message,true));
$('search-form').addEventListener('submit',async e=>{e.preventDefault();$('search-button').disabled=true;$('search-button').textContent='Searching…';try{const value=await api('/api/search?q='+encodeURIComponent($('query').value.trim()));results=value.tracks;renderResults();$('search-caption').textContent=`${results.length} recordings found`;}catch(error){feedback(error.message,true);}finally{$('search-button').disabled=false;$('search-button').textContent='Search';}});
// Keep the vertical page scroll native; only a deliberate left swipe commits.
function swipeNext(row,surface,action,allowed){
 let gesture=null,suppressClick=false;
 const reset=()=>{gesture=null;row.classList.remove('swiping','swipe-ready');surface.style.transform='';};
 surface.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||!allowed()||e.target.closest('button,a,input'))return;
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,locked:false};
 });
 surface.addEventListener('pointermove',e=>{
  if(!gesture||e.pointerId!==gesture.id)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
  if(!gesture.locked){
   if(Math.abs(dy)>10&&Math.abs(dy)>=Math.abs(dx)){reset();return;}
   if(dx>=-12)return;
   if(Math.abs(dx)<Math.abs(dy)*1.4){reset();return;}
   gesture.locked=true;surface.setPointerCapture(e.pointerId);row.classList.add('swiping');
  }
  gesture.dx=Math.max(-140,Math.min(0,dx));
  surface.style.transform=`translateX(${gesture.dx}px)`;
  row.classList.toggle('swipe-ready',gesture.dx<=-80);
 });
 surface.addEventListener('pointerup',e=>{
  if(!gesture||e.pointerId!==gesture.id)return;
  const commit=gesture.locked&&gesture.dx<=-80;
  suppressClick=gesture.locked;
  reset();if(commit&&allowed())action();
  setTimeout(()=>suppressClick=false,0);
 });
 surface.addEventListener('pointercancel',reset);
 surface.addEventListener('lostpointercapture',e=>{if(e.target===surface)reset();});
 surface.addEventListener('click',e=>{if(suppressClick){e.preventDefault();e.stopPropagation();}},true);
}
function renderResults(){
 $('results').replaceChildren();
 if(!results.length){$('results').append(node('p','queue-empty','No songs found. Try another title or artist.'));return;}
 for(const track of results){
  const shell=node('article','swipe-track');const reveal=node('div','swipe-action','Play next');reveal.setAttribute('aria-hidden','true');const row=node('div','track');shell.append(reveal,row);const image=node('img','cover');image.src=track.artwork;image.alt='';image.loading='lazy';if(track.artwork)row.append(image);
  const text=node('div','track-content');text.append(node('h3','track-title',track.title),node('p','track-artist',track.artist),node('p','track-album',`${track.album} · ${time(track.duration)}`));
  const link=node('a','track-link','View on Apple Music');link.href=track.url;link.target='_blank';link.rel='noreferrer';text.append(link);
  const add=node('button','track-add');add.type='button';add.setAttribute('aria-label',`Add ${track.title} by ${track.artist} to the queue`);add.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v14M3 10h14"/></svg><span>Add</span>';
  const next=node('button','secondary track-next','Play next');next.type='button';next.hidden=!isAdmin();next.setAttribute('aria-label',`Play ${track.title} next, after the current song`);
  let sending=false;
  async function request(position){
   if(sending)return;sending=true;add.disabled=next.disabled=true;shell.classList.add('requesting');
   const key=crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36);
   try{await api('/api/queue',{trackId:track.id,requestKey:key,position});feedback(position==='next'?`${track.title} will play next.`:`${track.title} added to the end of the queue.`);}
   catch(error){feedback(error.message,true);}
   finally{sending=false;shell.classList.remove('requesting');syncResultActions();}
  }
  add.addEventListener('click',()=>request('last'));next.onclick=()=>request('next');
  swipeNext(shell,row,()=>request('next'),()=>isAdmin()&&!sending&&!add.disabled);
  const save=node('button','quiet','Save');save.type='button';save.setAttribute('aria-label',`Save ${track.title} to your shortcuts`);save.onclick=()=>saveFavorite(track.title,'link',track.url);const actions=node('div','track-actions');actions.append(save,next,add);row.append(text,actions);shell.dataset.trackId=track.id;$('results').append(shell);
 }
 syncResultActions();
}
function syncResultActions(){
 for(const row of document.querySelectorAll('.swipe-track')){
  const queued=state?.queue.some(entry=>entry.track.id===row.dataset.trackId&&entry.status!=='failed');
  row.classList.toggle('in-queue',!!queued);
  const add=row.querySelector('.track-add');add.disabled=!!queued||row.classList.contains('requesting');add.querySelector('span').textContent=queued?'Added':'Add';
  const next=row.querySelector('.track-next');next.hidden=!isAdmin();next.disabled=add.disabled;
 }
 $('swipe-hint').hidden=!isAdmin()||!results.length;
}
function renderState(){
 if(!state)return;
 const me=state.people.find(p=>p.id===person?.id);
 if(me){person=me;$('admin-controls').hidden=!isAdmin();$('identity').replaceChildren(avatarBadge(person.avatar),node('span','',`${person.name}${isAdmin()?' · Admin':''}`));}
 renderPeople();syncResultActions();
 $('storefront').textContent=state.country+' storefront';$('join-link').textContent=state.joinUrl;$('join-link').href=state.joinUrl;
 $('connection').textContent=state.player.ok?'Connected to Music on the Mac':'Music needs attention';$('connection').className='connection'+(state.player.ok?' ready':'');
 const waiting=state.queue.filter(entry=>entry.id!==state.currentId);$('queue-count').textContent=`${waiting.length} waiting`;
 const current=state.queue.find(entry=>entry.id===state.currentId)||state.queue.find(entry=>entry.status==='starting');
 $('now-playing').replaceChildren();
 if(current){
  $('now-playing').append(node('span','status-label',current.status==='starting'?'Adding to Music’s queue…':state.player.playing?'Now playing':'Paused'),node('h3','',current.track.title),node('p','',current.track.artist));const attribution=node('p','queue-person',`Added by ${current.name}`);attribution.prepend(avatarBadge(current.avatar));$('now-playing').append(attribution);
  const progress=document.createElement('progress');progress.max=current.track.duration||1;progress.value=state.player.position||0;progress.setAttribute('aria-label','Song progress');
  const timing=node('div','timing');timing.append(node('span','',time(state.player.position)),node('span','',time(current.track.duration)));$('now-playing').append(progress,timing);
 }else{$('now-playing').append(node('span','status-label',state.enabled?'Ready for the next request':'Ready when you are'),node('h3','','Nothing playing yet'),node('p','',isAdmin()?'Add a song, then start the queue.':'Add a song. Someone with admin access can start the queue.'));}
 $('player-notice').hidden=state.player.ok;
 $('player-notice').textContent=isAdmin()?(state.player.error||'Check the Music app.'):'The host Mac needs attention. You can still add songs to the queue.';
 $('queue-list').replaceChildren();$('queue-empty').hidden=waiting.length>0;
 waiting.forEach((entry,index)=>{const li=node('li','queue-item');li.append(node('span','queue-position',String(index+1)));const info=node('div','track-content');info.append(node('h3','track-title',entry.track.title),node('p','track-artist',entry.track.artist),attributed(entry));if(entry.status==='queued')info.append(node('p','queue-person','In Apple Music’s queue'));if(entry.status==='failed')info.append(node('p','error',entry.error||'Could not play this song.'));if(isAdmin()){if(entry.status==='failed'){const retry=node('button','secondary','Retry');retry.onclick=()=>control('retry',entry.id);info.append(retry);}if(entry.status!=='queued'){const remove=node('button','quiet','Remove');remove.onclick=()=>control('remove',entry.id);info.append(remove);}}li.append(info);$('queue-list').append(li);});
 $('start').textContent=state.currentId?'Resume':'Start queue';
 for(const id of ['start','pause','skip','mobile-skip'])$(id).disabled=state.busy||controlPending;
 renderListeningBar();
}
let controlPending=false;
async function control(action,id){if(controlPending)return;controlPending=true;for(const key of ['start','pause','skip','mobile-skip'])$(key).disabled=true;try{await api('/api/control',{action,id});if(action==='skip')feedback('Skipped to the next song.');}catch(error){feedback(error.message,true);}finally{controlPending=false;if(state)renderState();}}
$('mobile-skip').onclick=()=>control('skip');
$('start').onclick=()=>control('start');$('pause').onclick=()=>control('pause');$('skip').onclick=()=>control('skip');
function attributed(entry){const p=node('p','queue-person',`Added by ${entry.name}`);p.prepend(avatarBadge(entry.avatar));return p;}
function renderPeople(){
 if(!person)return;
 const people=[...state.people].sort((a,b)=>Number(b.online)-Number(a.online));
 $('online-count').textContent=`${people.filter(p=>p.online).length} connected`;
 $('people-list').replaceChildren();
 for(const p of people){if(!p.online&&person.role!=='owner')continue;const row=node('div','person-row');row.append(avatarBadge(p.avatar));const text=node('div','person-info');text.append(node('strong','',p.name+(p.id===person.id?' (you)':'')),node('span','person-status',`${p.online?'Connected':'Offline'} · ${p.role==='owner'?'Room owner':p.role==='admin'?'Admin':'Guest'}`));row.append(text);
 if(person.role==='owner'&&p.role!=='owner'){const b=node('button','secondary',p.role==='admin'?'Remove admin':'Allow admin');b.onclick=async()=>{b.disabled=true;try{await api('/api/access',{id:p.id,allowed:p.role!=='admin'});}catch(error){feedback(error.message,true);}finally{b.disabled=false;}};row.append(b);} $('people-list').append(row);}
 avatarPicker('profile-avatars',person.avatar,async avatar=>{try{({person}=await api('/api/profile',{avatar}));entered();}catch(error){feedback(error.message,true);}});
}
function connectEvents(){events?.close();events=new EventSource('/api/events');events.onmessage=e=>{state=JSON.parse(e.data);renderState();};events.onerror=()=>{$('connection').textContent='Reconnecting to the room…';$('connection').className='connection';};}
connectEvents();
$('share').onclick=()=>$('invite').showModal();$('close-invite').onclick=()=>$('invite').close();$('copy-link').onclick=async()=>{try{await navigator.clipboard.writeText(state.joinUrl);feedback('Room link copied.');}catch{feedback('Select and copy the room link shown above.');}};

function savedProfiles(){try{return JSON.parse(localStorage.getItem('hq-profiles')||'[]');}catch{return [];}}
function rememberProfile(p,token){if(!token)return;try{const profiles=savedProfiles().filter(x=>x.id!==p.id);profiles.push({id:p.id,name:p.name,avatar:p.avatar,token});localStorage.setItem('hq-profiles',JSON.stringify(profiles));}catch{feedback('Your browser could not remember this profile. Keep this tab open.',true);}}
function renderSavedProfiles(){const target=$('saved-profiles');target.replaceChildren();const profiles=savedProfiles();if(!profiles.length)return;target.append(node('p','','Welcome back. Choose a saved profile:'));for(const p of profiles){const b=node('button','secondary',p.name);b.prepend(avatarBadge(p.avatar));b.onclick=async()=>{b.disabled=true;try{const value=await api('/api/switch',{token:p.token});person=value.person;connectEvents();entered();}catch(error){feedback(error.message,true);}finally{b.disabled=false;}};target.append(b);}}
$('switch-profile').onclick=()=>{events?.close();person=null;entered();$('name').focus();};
let shortcuts=[];
async function loadShortcuts(){const id=person?.id;if(!id)return;try{const value=await api('/api/shortcuts');if(person?.id!==id)return;shortcuts=value.shortcuts;renderShortcuts();}catch(error){feedback(error.message,true);}}
function renderShortcuts(){const target=$('shortcuts-list');target.replaceChildren();$('shortcuts-caption').textContent=`Favorites for ${person.name}. Only this profile can see them.`;if(!shortcuts.length)target.append(node('p','shortcuts-empty','Save your favorite radio link or a search to get here faster next time.'));for(const s of shortcuts){const row=node('div','shortcut-row');const launch=node('button','secondary',s.title);launch.type='button';launch.append(node('span','shortcut-kind',s.kind==='search'?'Search':'Open on house Mac'));launch.onclick=async()=>{if(s.kind==='search'){$('query').value=s.value;$('search-form').requestSubmit();$('query').focus();return;}launch.disabled=true;try{await api('/api/shortcut/open',{id:s.id});feedback(`${s.title} opened in Music on the house Mac. Press Play in Music if needed.`);}catch(error){feedback(error.message,true);}finally{launch.disabled=false;}};const remove=node('button','quiet','Remove');remove.setAttribute('aria-label',`Remove ${s.title} from your shortcuts`);remove.onclick=async()=>{remove.disabled=true;try{const value=await api('/api/shortcuts',{action:'remove',id:s.id});shortcuts=value.shortcuts;renderShortcuts();}catch(error){feedback(error.message,true);}finally{remove.disabled=false;}};row.append(launch,remove);target.append(row);}}
async function saveFavorite(title,kind,value){try{const result=await api('/api/shortcuts',{title,kind,value});shortcuts=result.shortcuts;renderShortcuts();feedback('Saved to your shortcuts.');return true;}catch(error){feedback(error.message,true);return false;}}
$('shortcut-form').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;const value=$('shortcut-value').value.trim();try{if(await saveFavorite($('shortcut-title').value.trim(),/^https?:/i.test(value)?'link':'search',value)){$('shortcut-form').reset();$('shortcut-editor').open=false;}}finally{button.disabled=false;}};
$('cancel-shortcut').onclick=()=>{$('shortcut-editor').open=false;$('shortcut-form').reset();};
renderSavedProfiles();

// The Music bridge is authoritative, including tracks started outside the room queue.
let lyricsKey='',lyricsRequest=0;
function listeningTrack(){
 if(!state?.player.ok||!state.player.title)return null;
 const current=state.queue.find(e=>e.id===state.currentId);
 const track=current?.track.title.toLocaleLowerCase()===state.player.title.toLocaleLowerCase()?current.track:null;
 return {title:state.player.title,artist:track?.artist||state.player.subtitle||'',artwork:track?.artwork||'',duration:state.player.duration||track?.duration||0};
}
function renderListeningBar(){
 const track=listeningTrack();$('mobile-player').hidden=!person||!track;
 document.body.classList.toggle('has-listening-bar',!!person&&!!track);
 $('mobile-skip').hidden=!isAdmin();
 if(!track){closeLyrics();lyricsKey='';return;}
 $('mobile-track').textContent=track.title;$('listening-artist').textContent=track.artist;
 $('listening-status').textContent=state.player.playing?'Playing in the room':'Paused in the room';
 $('open-lyrics').setAttribute('aria-label',`Read lyrics for ${track.title} by ${track.artist}`);
 const cover=$('listening-cover');
 if(cover.dataset.artwork!==track.artwork){cover.dataset.artwork=track.artwork;cover.replaceChildren();if(track.artwork){const img=node('img');img.src=track.artwork;img.alt='';img.onerror=()=>img.remove();cover.append(img);}else cover.innerHTML='<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/></svg>';}
 $('listening-progress').max=track.duration||1;$('listening-progress').value=Math.min(state.player.position||0,track.duration||0);
 $('listening-elapsed').textContent=time(state.player.position);$('listening-duration').textContent=time(track.duration);
 const key=JSON.stringify([track.title,track.artist,track.duration]);
 if(key!==lyricsKey){lyricsKey=key;lyricsRequest++;if(!$('lyrics-panel').hidden)loadLyrics(track);}
}
function closeLyrics(){ $('lyrics-panel').hidden=true;$('open-lyrics').setAttribute('aria-expanded','false');lyricsRequest++; }
async function loadLyrics(track){
 const request=++lyricsRequest;
 $('lyrics-title').textContent=track.title;$('lyrics-artist').textContent=track.artist;
 $('genius-link').href='https://genius.com/search?q='+encodeURIComponent(`${track.title} ${track.artist}`);
 $('lyrics-content').replaceChildren(node('p','lyrics-message','Finding the words…'));
 try{
  const value=await api('/api/lyrics?'+new URLSearchParams({title:track.title,artist:track.artist,duration:String(track.duration)}));
  if(request!==lyricsRequest)return;
  if(value.lyrics){const text=node('p','lyrics-text',value.lyrics);$('lyrics-content').replaceChildren(text,node('p','lyrics-source','Lyrics from LRCLIB · Not synced to playback'));}
  else $('lyrics-content').replaceChildren(node('p','lyrics-message',value.instrumental?'Just the music. This track is instrumental.':'No lyrics found here yet. Try Genius below.'));
 }catch(error){if(request===lyricsRequest)$('lyrics-content').replaceChildren(node('p','lyrics-message','Lyrics could not load. Try Genius below.'));}
}
$('open-lyrics').onclick=()=>{if(!$('lyrics-panel').hidden){closeLyrics();return;}const track=listeningTrack();if(!track)return;$('lyrics-panel').hidden=false;$('open-lyrics').setAttribute('aria-expanded','true');$('close-lyrics').focus();loadLyrics(track);};
$('close-lyrics').onclick=()=>{closeLyrics();$('open-lyrics').focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('lyrics-panel').hidden){closeLyrics();$('open-lyrics').focus();}});
