import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';

export const AVATARS=['Fox','Otter','Owl','Panda','Koala','Lynx','Gecko','Robin'];
export type Track = { id: string; title: string; artist: string; album: string; duration: number; artwork: string; url: string };
export type Person = { id: string; name: string; avatar: string; role: string };
export class Store {
  db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'guest');
      CREATE TABLE IF NOT EXISTS queue (id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES sessions(id), track TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', error TEXT, created INTEGER NOT NULL, request_key TEXT NOT NULL, UNIQUE(person,request_key));
      CREATE TABLE IF NOT EXISTS shortcuts (id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES sessions(id), title TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL, UNIQUE(person,kind,value));
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    if(!this.db.prepare('PRAGMA table_info(queue)').all().some((column:any)=>column.name==='sort_order'))this.db.exec('ALTER TABLE queue ADD COLUMN sort_order INTEGER');
    if(this.setting('shared-admin-migration','')!=='1') {
      this.db.exec("UPDATE sessions SET role='owner' WHERE role='admin'; UPDATE sessions SET role='admin' WHERE role='guest';");
      this.setSetting('shared-admin-migration','1');
    }
    this.db.prepare("UPDATE queue SET status='failed', error='Delivery was interrupted. Check Music’s Playing Next queue before retrying.' WHERE status='starting'").run();
    this.db.prepare("UPDATE queue SET status='queued', error=NULL WHERE status IN ('playing','paused')").run();
  }
  person(id: string) { return this.db.prepare('SELECT * FROM sessions WHERE id=?').get(id) as Person | undefined; }
  join(name: string, role='admin', avatar=AVATARS[0]) {
    if(!AVATARS.includes(avatar)) throw new Error('Choose one of the available avatars.');
    const person = { id:randomBytes(24).toString('hex'), name, role, avatar };
    this.db.prepare('INSERT INTO sessions(id,name,avatar,role) VALUES(?,?,?,?)').run(person.id,name,person.avatar,role);
    return person;
  }
  shortcuts(id:string) { return this.db.prepare('SELECT id,title,kind,value FROM shortcuts WHERE person=? ORDER BY rowid').all(id); }
  saveShortcut(person:string,title:string,kind:string,value:string) {
    if(!title.trim() || title.length>80) throw new Error('Give your shortcut a name (up to 80 characters).');
    if(kind==='link') {
      let url:URL;try{url=new URL(value);}catch{throw new Error('Paste an Apple Music link.');}
      if(url.protocol!=='https:' || url.hostname!=='music.apple.com' || url.username || url.password || url.port || !/^\/[a-z]{2}\/(station|album|playlist|song|artist)\//i.test(url.pathname)) throw new Error('Paste a supported music.apple.com link.');
      url.hash='';url.searchParams.delete('l');value=url.toString();
    } else if(kind!=='search' || value.trim().length<2 || value.length>120) throw new Error('Enter a search with 2–120 characters.');
    else value=value.trim();
    if(this.shortcuts(person).length>=50) throw new Error('You have 50 shortcuts. Remove one before adding another.');
    this.db.prepare('INSERT INTO shortcuts VALUES(?,?,?,?,?) ON CONFLICT(person,kind,value) DO UPDATE SET title=excluded.title').run(randomUUID(),person,title.trim(),kind,value);
    return this.shortcuts(person);
  }
  removeShortcut(person:string,id:string) { this.db.prepare('DELETE FROM shortcuts WHERE person=? AND id=?').run(person,id); }
  setAvatar(id:string,avatar:string) {
    if(!AVATARS.includes(avatar)) throw new Error('Choose one of the available avatars.');
    this.db.prepare('UPDATE sessions SET avatar=? WHERE id=?').run(avatar,id);
  }
  setAccess(id:string,allowed:boolean) {
    this.db.prepare("UPDATE sessions SET role=? WHERE id=? AND role!='owner'").run(allowed?'admin':'guest',id);
  }
  people() { return this.db.prepare('SELECT * FROM sessions ORDER BY rowid').all() as Person[]; }
  setting(key:string, fallback:string) { return (this.db.prepare('SELECT value FROM settings WHERE key=?').get(key) as any)?.value ?? fallback; }
  setSetting(key:string,value:string) { this.db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,value); }
  entries() {
    return this.db.prepare(`SELECT q.*, s.name, s.avatar FROM queue q JOIN sessions s ON s.id=q.person WHERE status NOT IN ('played','removed') ORDER BY COALESCE(q.sort_order,q.created),q.rowid`).all().map((row:any) => ({...row,track:JSON.parse(row.track)}));
  }
  placeNext(id:string) {
    const first=this.entries().filter((entry:any)=>entry.id!==id)[0];
    if(first)this.db.prepare('UPDATE queue SET sort_order=? WHERE id=?').run(Number(first.sort_order??first.created)-1,id);
  }
  next() { return this.entries().find((entry:any)=>entry.status==='pending'); }
  update(id:string,status:string,error:string|null=null) { this.db.prepare('UPDATE queue SET status=?, error=? WHERE id=?').run(status,error,id); }
  enqueue(person:Person,track:Track,key:string) {
    const previous=this.db.prepare('SELECT id FROM queue WHERE person=? AND request_key=?').get(person.id,key);
    if(previous) return {id:String(previous.id)};
    const active=this.entries();
    if(active.filter((entry:any)=>entry.person===person.id && ['pending','starting','queued'].includes(entry.status)).length>=20) throw new Error('You already have 20 songs waiting. Let a few play first.');
    if(active.some((entry:any)=>entry.track.id===track.id && ['pending','starting','queued','playing','paused'].includes(entry.status))) throw new Error('That recording is already in the queue.');
    const id=randomUUID();
    this.db.prepare('INSERT INTO queue(id,person,track,created,request_key) VALUES(?,?,?,?,?)').run(id,person.id,JSON.stringify(track),Date.now(),key);
    return {id};
  }
}
