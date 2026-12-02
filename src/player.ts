import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import type {Track} from './store.ts';
const exec=promisify(execFile);
export type PlayerState={ok:boolean;playing?:boolean;subtitle?:string;title?:string;position?:number;duration?:number;error?:string};
export class MacPlayer {
  path=fileURLToPath(new URL('../native/Housequeue Bridge.app/Contents/MacOS/HousequeueBridge',import.meta.url));
  async command(action:string,...args:string[]):Promise<PlayerState> {
    try {
      const {stdout}=await exec(this.path,[action,...args],{timeout:38_000,maxBuffer:128*1024});
      const result=JSON.parse(stdout);if(!result.ok)throw new Error(result.error);return result;
    } catch(error:any) {
      if(error.stdout) {try {const result=JSON.parse(error.stdout);throw new Error(result.error??'Music bridge failed.');}catch(parsed){if(parsed instanceof SyntaxError)throw new Error('Music bridge returned an invalid response.');throw parsed;}}
      throw new Error(error.code==='ENOENT'?'Run npm run build:bridge on the host Mac.':error.message);
    }
  }
  async openShortcut(url:string){await exec('/usr/bin/open',['-g','-a','Music',url.replace(/^https:/,'itmss:')],{timeout:10_000});}
  status(){return this.command('status');}
  enqueue(track:Track){return this.command('enqueue',track.url.replace(/^https:/,'itmss:'),track.id,track.title);}
  playNext(track:Track){return this.command('enqueue-next',track.url.replace(/^https:/,'itmss:'),track.id,track.title);}
  skip(){return this.command('skip');}
  pause(){return this.command('pause');}
  resume(){return this.command('resume');}
}
