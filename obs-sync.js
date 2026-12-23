import {createEncryptedRelay} from './obs-relay.js?v=1.3.1';
// One studio is authoritative. OBS receives only the presentation, over a
// read-only, encrypted WebRTC data channel. PeerServer Cloud handles signaling.
const PEER_CDNS=[
 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js',
 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js'
];
const PEER_OPTIONS={secure:true,host:'0.peerjs.com',port:443,path:'/',debug:0};
export const OBS_ROOM_KEY='chatquest-obs-room-v1';
const hex=n=>Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
export const newRoom=()=>({id:'cq-'+hex(16),secret:hex(32)});
export function validRoom(r){return Boolean(r&&/^cq-[a-f0-9]{32}$/.test(r.id)&&/^[a-f0-9]{64}$/.test(r.secret));}
export function readRoom(storage=globalThis.localStorage){try{const r=JSON.parse(storage.getItem(OBS_ROOM_KEY));return validRoom(r)?r:null;}catch{return null;}}
export function saveRoom(room,storage=globalThis.localStorage){if(!validRoom(room))throw Error('Неверная ссылка OBS');storage.setItem(OBS_ROOM_KEY,JSON.stringify(room));}
export function linkFor(room,base){if(!validRoom(room))throw Error('Неверная ссылка OBS');const u=new URL('obs.html',base);u.hash=new URLSearchParams({room:room.id,key:room.secret}).toString();return u.href;}
export function roomFromLink(url){try{const h=new URLSearchParams(new URL(url).hash.slice(1)),r={id:h.get('room'),secret:h.get('key')};return validRoom(r)?r:null;}catch{return null;}}
export function makeClock({duration,status,deadline,remaining},now=Date.now()){
 return {duration:Number(duration)||0,running:status==='active'&&Boolean(deadline),milliseconds:Math.max(0,deadline&&status==='active'?deadline-now:Math.max(0,Number(remaining)||0)*1000)};
}
export function clockSeconds(clock,elapsed=0){return Math.max(0,Math.ceil((clock.milliseconds-(clock.running?Math.max(0,elapsed):0))/1000));}
export function safeFrameURL(url){return typeof url==='string'&&url.length<=1800000&&(/^(https:\/\/[^\s]+|data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+)$/i.test(url))?url:'';}
export function createSnapshot({roundId,roundNumber,html,scores,frame,clock,connection,channel}){
 // Only the visible screen. Never transmit full levels, hidden answers, chat
 // transcript, OAuth tokens, Google API keys or browser storage.
 return {kind:'snapshot',roundId:String(roundId),roundNumber:Number(roundNumber),html:String(html),scores:(scores||[]).slice(0,3).map(p=>({name:String(p.name).slice(0,40),points:Number(p.points)||0})),frame:frame?{urls:(frame.urls||[]).map(safeFrameURL).filter(Boolean).slice(0,4),message:String(frame.message||'').slice(0,250)}:null,clock,connection:String(connection),channel:String(channel||'').slice(0,25)};
}
let peerLoader;
export function loadPeer(){
 if(globalThis.Peer)return Promise.resolve(globalThis.Peer);
 if(peerLoader)return peerLoader;
 peerLoader=(async()=>{for(const src of PEER_CDNS){try{await new Promise((resolve,reject)=>{
  const el=document.createElement('script'),timer=setTimeout(()=>{el.remove();reject(Error('PeerJS не ответил'));},6500);
  el.src=src;el.async=true;el.crossOrigin='anonymous';el.onload=()=>{clearTimeout(timer);globalThis.Peer?resolve():reject(Error('PeerJS недоступен'));};el.onerror=()=>{clearTimeout(timer);el.remove();reject(Error('PeerJS недоступен'));};document.head.append(el);
 });return globalThis.Peer;}catch{}}throw Error('Не удалось загрузить модуль синхронизации OBS.');})().catch(err=>{peerLoader=null;throw err;});
 return peerLoader;
}
const isHello=(m,room)=>m?.kind==='hello'&&m.secret===room.secret;
const errorText=e=>String(e?.type||e?.message||'').slice(0,80);

// BroadcastChannel is ONLY a same-browser preview fallback; it carries the
// same authenticated presentation and never opens or changes a game.
function localChannel(room){try{return typeof BroadcastChannel==='function'?new BroadcastChannel(room.id+'-'+room.secret):null;}catch{return null;}}
export function createObsHost(room,{snapshot,onStatus=()=>{},peerFactory=loadPeer,relayFactory=createEncryptedRelay,relay=true,local=true,heartbeatMs=3000}={}){
 if(!validRoom(room))throw Error('Ссылка OBS недействительна');
 let peer=null,destroyed=false,reconnectTimer=null,setupTimer=null,heartbeat=null,generation=0,ready=false,lastMessage='',relayReady=false,relayClient=null,relayViewers=new Map(),relayRound='',relaySignature='',clients=new Map(),locals=new Map();
 const channel=local?localChannel(room):null;
 const report=(message)=>{if(message!==undefined)lastMessage=message;onStatus({ready:ready||relayReady,peerReady:ready,relayReady,peers:[...clients.values()].filter(c=>c.auth).length,relays:relayViewers.size,previews:locals.size,message:lastMessage});};
 function latest(){return snapshot();}
 function send(c,m){try{if(c.open)c.send(m);}catch{}}
 function sendSnapshot(conn){send(conn,latest());}
 function reportClock(){const snap=latest();return {kind:'clock',roundId:snap.roundId,clock:snap.clock,connection:snap.connection};}
 function alive(){const time=Date.now();for(const [id,t] of locals)if(time-t>10000)locals.delete(id);for(const [id,t] of relayViewers)if(time-t>12000)relayViewers.delete(id);}
 function broadcast(m){
  for(const [conn,c] of clients)if(c.auth)send(conn,m);
  if(channel&&locals.size)try{channel.postMessage({kind:'presentation',data:m});}catch{}
  if(relayClient&&relayViewers.size&&relayReady){
   if(m.kind==='snapshot'){
    const sig=JSON.stringify([m.roundId,m.html,m.scores,m.connection,m.clock.running]);
    if(sig===relaySignature)return;relaySignature=sig;
    if(relayRound===m.roundId){const wire={...m};delete wire.frame;relayClient.send(wire);}
    else{relayRound=m.roundId;relayClient.send(m);}
   }else relayClient.send(m);
  }
 }
 function publish(){if(destroyed)return;const snap=latest();broadcast(snap);}
 function beat(){if(destroyed)return;alive();broadcast(reportClock());report();}
 function cleanupConn(conn){const info=clients.get(conn);if(info)clearTimeout(info.timer);clients.delete(conn);report();}
 function handle(conn){
  const info={auth:false,timer:null};clients.set(conn,info);
  const close=()=>{try{conn.close();}catch{}cleanupConn(conn);};
  info.timer=setTimeout(close,10000);
  conn.on('data',msg=>{if(!info.auth){
   if(!isHello(msg,room)){close();return;}
   clearTimeout(info.timer);info.auth=true;sendSnapshot(conn);report();return;
  }if(msg?.kind==='request')sendSnapshot(conn);});
  conn.on('close',()=>cleanupConn(conn));conn.on('error',close);
 }
 function retry(message){
  if(destroyed)return;ready=false;report(message);
  if(reconnectTimer!==null)return;
  reconnectTimer=setTimeout(()=>{reconnectTimer=null;start();},3500);
 }
 async function start(){
  if(destroyed)return;
  const gen=++generation;clearTimeout(setupTimer);ready=false;
  if(peer){const old=peer;peer=null;try{old.destroy();}catch{}for(const [conn,info] of clients){clearTimeout(info.timer);try{conn.close();}catch{}}clients.clear();}
  report('Подключаем сервис синхронизации…');
  try{const Peer=await peerFactory();if(destroyed||gen!==generation)return;
   const p=new Peer(room.id,PEER_OPTIONS);peer=p;
   setupTimer=setTimeout(()=>{if(peer===p&&!ready)retry('Сервис синхронизации не ответил. Повторяем подключение…');},13000);
   p.on('open',()=>{if(peer!==p||destroyed)return;clearTimeout(setupTimer);clearTimeout(reconnectTimer);reconnectTimer=null;ready=true;report('Ссылка готова.');});
   p.on('connection',conn=>{if(peer===p&&!destroyed)handle(conn);else conn.close();});
   p.on('disconnected',()=>{if(peer===p&&!destroyed)retry('Связь с сервисом прервана. Переподключаем…');});
   p.on('error',err=>{if(peer===p&&!destroyed)retry('Сервис OBS: '+errorText(err)+'. Повторяем подключение…');});
   p.on('close',()=>{if(peer===p&&!destroyed)retry('Сервис OBS отключён. Переподключаем…');});
  }catch(e){if(gen===generation)retry(e.message||'Не удалось подключиться к сервису OBS.');}
 }
 if(channel)channel.onmessage=e=>{const m=e.data;if(m?.kind==='preview-hello'&&isHello({kind:'hello',secret:m.secret},room)&&typeof m.id==='string'){
  locals.set(m.id,Date.now());channel.postMessage({kind:'presentation',data:latest()});report();
 }else if(m?.kind==='preview-ping'&&locals.has(m.id))locals.set(m.id,Date.now());};
 if(relay)try{relayClient=relayFactory(room,'studio',{onStatus:available=>{relayReady=available;if(!available){relayViewers.clear();relayRound=relaySignature='';}report();},onMessage:m=>{
  if(!m||typeof m.id!=='string'||!/^([a-f0-9]{16})$/.test(m.id))return;
  if(m.kind==='relay-hello'||m.kind==='relay-ping'){
   const known=relayViewers.has(m.id);relayViewers.set(m.id,Date.now());
   if(!known||m.kind==='relay-hello'){const snap=latest();relayRound=snap.roundId;relaySignature='';relayClient?.send(snap);}
   report();
  }
 }});}catch{}
 heartbeat=setInterval(beat,heartbeatMs);start();
 return {publish,stop(){destroyed=true;generation++;clearTimeout(setupTimer);clearTimeout(reconnectTimer);clearInterval(heartbeat);for(const [conn,info] of clients){clearTimeout(info.timer);try{conn.close();}catch{}}clients.clear();if(channel)channel.close();relayClient?.stop();try{peer?.destroy();}catch{}peer=null;}};
}

export function createObsReceiver(room,{onData=()=>{},onStatus=()=>{},peerFactory=loadPeer,relayFactory=createEncryptedRelay,relay=true,local=true,heartbeatMs=2500}={}){
 if(!validRoom(room))throw Error('Неверная ссылка OBS');
 let peer=null,conn=null,destroyed=false,generation=0,attemptTimer=null,retryTimer=null,lastFrame=0,lastPeerFrame=0,lastRelayFrame=0,source='',heartbeat=null,relayClient=null;
 const id=hex(8),channel=local?localChannel(room):null;
 function status(message){onStatus({source,connected:!!source,message});}
 function data(m,from){if(!m||!['snapshot','clock'].includes(m.kind))return;
  if(from!=='peer'&&lastPeerFrame&&Date.now()-lastPeerFrame<8000)return;
  if(from==='local'&&lastRelayFrame&&Date.now()-lastRelayFrame<8000)return;
  if(m.kind==='clock'&&!source)return;
  if(from==='peer')lastPeerFrame=Date.now();if(from==='relay')lastRelayFrame=Date.now();
  lastFrame=Date.now();source=from;onData(m);status('');
 }
 function sendHello(){try{if(conn?.open)conn.send({kind:'hello',secret:room.secret});}catch{}}
 function retry(message){if(destroyed)return;if(source==='peer'){source='';status(message);}else if(!source)status(message);
  if(retryTimer===null)retryTimer=setTimeout(()=>{retryTimer=null;start();},2500);
 }
 function requestLocal(){if(channel)try{channel.postMessage({kind:'preview-hello',id,secret:room.secret});}catch{}}
 async function start(){
  if(destroyed)return;const gen=++generation;clearTimeout(attemptTimer);
  const prev=peer;peer=null;conn=null;try{prev?.destroy();}catch{}
  if(!source)status('Подключение к студии…');
  try{const Peer=await peerFactory();if(destroyed||gen!==generation)return;const p=new Peer(undefined,PEER_OPTIONS);peer=p;
   attemptTimer=setTimeout(()=>{if(peer===p&&(Date.now()-lastPeerFrame>9000))retry('Ожидаем студию. Проверьте, что сайт открыт.');},12000);
   p.on('open',()=>{if(peer!==p||destroyed)return;const c=p.connect(room.id,{reliable:true,serialization:'binary'});conn=c;
    c.on('open',()=>{if(conn===c)sendHello();});
    c.on('data',m=>{if(conn===c){clearTimeout(attemptTimer);data(m,'peer');}});
    c.on('close',()=>{if(conn===c)retry('Связь со студией прервана. Подключаемся снова…');});
    c.on('error',()=>{if(conn===c)retry('Ошибка связи со студией. Подключаемся снова…');});
   });
   p.on('error',()=>{if(peer===p)retry('Ожидаем студию. Проверьте ссылку и открытый сайт.');});
   p.on('disconnected',()=>{if(peer===p)retry('Переподключаем экран к студии…');});
   p.on('close',()=>{if(peer===p)retry('Переподключаем экран к студии…');});
  }catch(e){if(gen===generation)retry('Сервис OBS недоступен. Повторяем подключение…');}
 }
 if(channel)channel.onmessage=e=>{if(e.data?.kind==='presentation')data(e.data.data,'local');};
 if(relay)try{relayClient=relayFactory(room,'viewer',{onReady:()=>relayClient?.send({kind:'relay-hello',id}),onMessage:m=>data(m,'relay')});}catch{}
 requestLocal();start();
 heartbeat=setInterval(()=>{if(destroyed)return;
  if(source&&Date.now()-lastFrame>10000){const prior=source;source='';status('Связь со студией потеряна. Переподключаемся…');if(prior==='peer')retry('Связь со студией потеряна. Переподключаемся…');}
  if(!source)requestLocal();else if(source==='local')try{channel?.postMessage({kind:'preview-ping',id});}catch{}
  if(source!=='peer')relayClient?.send({kind:source==='relay'?'relay-ping':'relay-hello',id});
  if(!source&&conn?.open){try{conn.send({kind:'request'});sendHello();}catch{}}
  if(source==='peer'&&Date.now()-lastPeerFrame>10000)retry('Связь со студией потеряна. Переподключаемся…');
 },heartbeatMs);
 return {stop(){destroyed=true;generation++;clearTimeout(attemptTimer);clearTimeout(retryTimer);clearInterval(heartbeat);try{channel?.close();peer?.destroy();}catch{}relayClient?.stop();peer=conn=null;}};
}
