import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { getDynastyV22Board } from '../server/dynastyDraft.js';
import { getTodayDateKey } from '../shared/dailyCalendar.js';

const fixture = await mkdtemp(join(tmpdir(), 'hoopduel-nightcourt-'));
const port = 21937;
const origin = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['--input-type=module','-e',
  "import net from 'node:net';const old=net.Server.prototype.listen;net.Server.prototype.listen=function(p,h,...args){return old.call(this,p,'127.0.0.1',...args)};await import('./server/index.js')"],
  { env: {...process.env, PORT:String(port), DATABASE_URL:'', SUPABASE_DB_URL:'', HOOPDUEL_LOCAL_DATA_FILE:join(fixture,'data.json')}, stdio: ['ignore','pipe','pipe'] });
const sockets=[];
let log='';
const waitFor = async (fn, timeout=12000) => {
  const end=Date.now()+timeout;
  do { try {if(await fn())return;} catch{} await new Promise(r=>setTimeout(r,50)); } while(Date.now()<end);
  assert.fail('Timed out waiting for isolated server: '+log);
};
const connect = async (presenceId) => {
  const s=io(origin,{forceNew:true,reconnection:false,transports:['websocket'],auth:{presenceId}});
  sockets.push(s);
  await waitFor(()=>s.connected);
  return s;
};
const emit=async(s,event,payload={})=>{const r=await s.timeout(8000).emitWithAck(event,payload);assert.equal(r.ok,true,r.error||event);return r;};
try {
  server.stderr.on('data',d=>log+=d);
  server.stdout.on('data',d=>log+=d);
  await waitFor(()=>log.includes('server running'));
  const home=await fetch(origin);assert.equal(home.status,200);const text=await home.text();assert.match(text,/night-court\/favicon\.png/);
  const rankings=await fetch(origin+'/rankings');assert.equal(rankings.status,200);assert.match(await rankings.text(),/Daily rankings/i);
  const assets=['draft-stage.jpg','draft-stage-mobile.jpg','fox.png','favicon.png','shotclock.jpg','open-auction.jpg','blind-auction.jpg','mystery-stats.jpg','sealed-bid.jpg','team-spin.jpg','draft-class.jpg','salary-cap.jpg','snake-draft.jpg'];
  for(const asset of assets){const res=await fetch(origin+'/night-court/'+asset);assert.equal(res.status,200,asset);assert.match(res.headers.get('content-type'),/^image\//,asset);assert.ok((await res.arrayBuffer()).byteLength>100,asset);}
  assert.match(text,/rel="manifest" href="\/manifest\.webmanifest"/);assert.match(text,/rel="apple-touch-icon"[^>]*href="\/icons\/apple-touch-icon\.png"/);
  const manifestRes=await fetch(origin+'/manifest.webmanifest');assert.equal(manifestRes.status,200);assert.match(manifestRes.headers.get('content-type'),/^application\/manifest\+json/);
  const manifest=await manifestRes.json();assert.equal(manifest.display,'standalone');
  for(const src of ['/icons/apple-touch-icon.png',...manifest.icons.map(i=>i.src)]){const res=await fetch(origin+src);assert.equal(res.status,200,src);assert.match(res.headers.get('content-type'),/^image\/png/,src);}
  console.log('Web app manifest and every home screen icon served.');
  console.log('Homepage, rankings route and all 13 production illustration assets served.');
  const response=await fetch(origin+'/api/daily-feature');assert.equal(response.status,200);
  const feature=await response.json(), today=getTodayDateKey();
  assert.equal(feature.dateKey,today);assert.ok(feature.players.length<=3);
  const board=getDynastyV22Board('daily',today).players;
  for(const p of feature.players){
    const athlete=board.find(candidate=>candidate.id===p.id);
    assert.ok(athlete, 'Exact illustrated pick exists in the draft');
    assert.equal(athlete.capCost,p.cost);assert.equal(athlete.boardPos,p.position);
    assert.equal(athlete.id,p.id);assert.equal(athlete.name,p.name);
    assert.ok(!('ovr' in p)&&!('ratings' in p),'No hidden Dynasty rating leakage');
    const image=await fetch(origin+'/caricatures/'+p.portrait+'.jpg');assert.equal(image.status,200);assert.match(image.headers.get('content-type'),/^image\//);
  }
  assert.equal(new Set(feature.players.map(p=>p.position)).size,feature.players.length);
  console.log('Featured Dynasty picks correspond to the real current board, have portraits, and expose no hidden OVR.');
  const a=await connect('nightCourtTesterA'), duplicate=await connect('nightCourtTesterA'), b=await connect('nightCourtTesterB');
  await waitFor(async()=> (await emit(a,'presence:get')).online===2);
  duplicate.disconnect();await waitFor(async()=> (await emit(a,'presence:get')).online===2);
  b.disconnect();await waitFor(async()=> (await emit(a,'presence:get')).online===1);
  const other=await connect('nightCourtTesterC');await waitFor(async()=> (await emit(a,'presence:get')).online===2);
  const queue=await emit(a,'queue:join',{name:'Fixture A',mode:'open-auction',memberId:'nightCourtTesterA',requestId:'nightcourtQueue01'});
  assert.equal(queue.queued,true);
  await waitFor(async()=> (await emit(other,'presence:get')).queue['open-auction']===1);
  await emit(a,'queue:leave',{requestId:'nightcourtQueue01'});
  await waitFor(async()=> (await emit(other,'presence:get')).queue['open-auction']===0);
  console.log('Presence reflects distinct browser identities, connect/disconnect and genuine format-specific queue counts.');
  const modes=['open-auction','blind-clue','mystery-stats','sealed-bid','team-auction','draft-class-auction','salary-cap','random-team-snake','deep-cut-duel'];
  for(const mode of modes){
    for(const intent of ['host','cpu','local']){
      const playStyle=intent==='local'?'local':'online';
      const created=await emit(a,'room:create',{hostName:'Fixture A',memberId:'nightCourtTesterA',playStyle,initialSettings:{mode},cpu:intent==='cpu',requestId:'nightcourt_'+mode+'_'+intent});
      assert.equal(created.state.settings.mode,mode); assert.equal(created.state.playStyle,playStyle);
      if(intent==='cpu')assert.ok(created.state.managers.some(m=>m.isBot));
      else assert.equal(created.state.phase,'lobby');
      if(intent==='host'){
        const joined=await emit(other,'room:join',{code:created.code,name:'Fixture B',memberId:'nightCourtTesterC'});
        assert.equal(joined.state.settings.mode,mode);
        await emit(other,'room:leave',{code:created.code});
      }
      await emit(a,'room:leave',{code:created.code});
    }
  }
  console.log('All nine mode IDs survive host, CPU, same-screen, and room-join flows.');
  console.log('NIGHT COURT INTEGRATION CHECKS PASSED');
} finally {
  sockets.forEach(s=>s.disconnect());
  server.kill();await Promise.race([once(server,'exit'),new Promise(r=>setTimeout(r,3000))]);
  await rm(fixture,{recursive:true,force:true});
}
