// Experimental secondary transport for OBS browsers where WebRTC cannot connect.
// Public EMQX WSS broker: transient, non-retained, AES-GCM encrypted presentation
// packets only; no Twitch chat transcript, account details or API keys.
export const RELAY_URL='wss://broker.emqx.io:8084/mqtt';
const te=new TextEncoder(),td=new TextDecoder();
const MAX_PACKET=3_000_000;
const concat=(...arr)=>{const a=new Uint8Array(arr.reduce((n,x)=>n+x.length,0));let offset=0;for(const x of arr){a.set(x,offset);offset+=x.length;}return a;};
const utf=s=>{const a=te.encode(s);return concat(Uint8Array.of(a.length>>8,a.length&255),a);};
function variable(n){const out=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;out.push(b);}while(n);return Uint8Array.from(out);}
const packet=(type,body)=>concat(Uint8Array.of(type),variable(body.length),body);
export const connectPacket=id=>packet(0x10,concat(utf('MQTT'),Uint8Array.of(4,2,0,45),utf(id)));
export const subscribePacket=topic=>packet(0x82,concat(Uint8Array.of(0,1),utf(topic),Uint8Array.of(0)));
export const publishPacket=(topic,payload)=>packet(0x30,concat(utf(topic),payload));
export function parsePackets(input){
 const packets=[];let offset=0;
 while(offset+2<=input.length){
  let n=0,m=1,i=offset+1,b=0,count=0;
  do{if(i>=input.length)return {packets,rest:input.slice(offset)};b=input[i++];n+=(b&127)*m;m*=128;if(++count>4)throw Error('MQTT length');}while(b&128);
  if(n>MAX_PACKET)throw Error('MQTT packet too large');
  if(i+n>input.length)break;
  packets.push({type:input[offset],body:input.slice(i,i+n)});offset=i+n;
 }return {packets,rest:input.slice(offset)};
}
const bytes=hex=>Uint8Array.from(hex.match(/../g)||[],s=>parseInt(s,16));
export const relayKey=secret=>crypto.subtle.importKey('raw',bytes(secret),'AES-GCM',false,['encrypt','decrypt']);
const aad=topic=>te.encode('chatquest-obs-v1:'+topic);
export async function seal(key,topic,message,now=Date.now()){
 const iv=crypto.getRandomValues(new Uint8Array(12)),plain=te.encode(JSON.stringify({time:now,message}));
 if(plain.length>MAX_PACKET-64)throw Error('OBS packet too large');
 const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(topic)},key,plain));
 return concat(iv,ciphertext);
}
export async function unseal(key,topic,data,now=Date.now()){
 if(data.length<28||data.length>MAX_PACKET)return null;
 try{const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:aad(topic)},key,data.slice(12));const x=JSON.parse(td.decode(plain));
 if(!Number.isFinite(x.time)||Math.abs(now-x.time)>90000)return null;return x.message;}catch{return null;}
}
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),b=>b.toString(16).padStart(2,'0')).join('');
export function createEncryptedRelay(room,role,{onReady=()=>{},onMessage=()=>{},onStatus=()=>{},WebSocketClass=globalThis.WebSocket}={}){
 const incoming='chatquest/obs/v1/'+room.id+'/'+(role==='studio'?'view':'screen');
 const outgoing='chatquest/obs/v1/'+room.id+'/'+(role==='studio'?'screen':'view');
 let ws=null,destroyed=false,ready=false,retryTimer=null,deadlineTimer=null,heartbeat=null,lastFrame=0,buffer=new Uint8Array(),generation=0,sendChain=Promise.resolve(),receiveChain=Promise.resolve();
 let keyPromise=relayKey(room.secret);
 const sendRaw=packet=>{if(ws?.readyState===1)ws.send(packet);};
 const clear=()=>{clearTimeout(retryTimer);clearTimeout(deadlineTimer);clearInterval(heartbeat);retryTimer=deadlineTimer=heartbeat=null;};
 const release=()=>{const old=ws;ws=null;ready=false;if(old)try{old.close();}catch{}};
 const retry=()=>{if(destroyed)return;clear();release();onStatus(false);retryTimer=setTimeout(open,4000);};
 function handle({type,body},socket){
  if(ws!==socket)return;
  if((type>>4)===2){if(body.length!==2||body[1]!==0){retry();return;}sendRaw(subscribePacket(incoming));}
  else if((type>>4)===9){if(body.length<3||body[2]===128){retry();return;}clearTimeout(deadlineTimer);ready=true;onStatus(true);onReady();}
  else if((type>>4)===3){
   // We subscribe with QoS 0. Ignore unrelated/unsupported messages.
   if((type&6)!==0||body.length<2)return;
   const n=(body[0]<<8)|body[1];if(n+2>body.length||td.decode(body.slice(2,n+2))!==incoming)return;
   const data=body.slice(n+2);receiveChain=receiveChain.then(async()=>{try{const m=await unseal(await keyPromise,incoming,data);if(ws===socket&&m)onMessage(m);}catch{}});
  }else if((type>>4)===14)retry();
 }
 function open(){
  retryTimer=null;if(destroyed)return;const gen=++generation;buffer=new Uint8Array();lastFrame=Date.now();
  try{const socket=new WebSocketClass(RELAY_URL,'mqtt');ws=socket;socket.binaryType='arraybuffer';
   deadlineTimer=setTimeout(()=>{if(ws===socket&&!ready)retry();},12000);
   socket.onopen=()=>{if(ws!==socket)return;try{sendRaw(connectPacket('cq'+randomId()));}catch{retry();}};
   socket.onmessage=event=>{if(ws!==socket)return;lastFrame=Date.now();try{
    if(!(event.data instanceof ArrayBuffer)&&!ArrayBuffer.isView(event.data))return;
    const data=event.data instanceof ArrayBuffer?new Uint8Array(event.data):new Uint8Array(event.data.buffer,event.data.byteOffset,event.data.byteLength);
    const parsed=parsePackets(concat(buffer,data));buffer=parsed.rest;
    for(const p of parsed.packets)if(ws===socket)handle(p,socket);
   }catch{retry();}};
   socket.onclose=()=>{if(ws===socket)retry();};socket.onerror=()=>{if(ws===socket)retry();};
   heartbeat=setInterval(()=>{if(ws!==socket)return;if(Date.now()-lastFrame>60000){retry();return;}try{sendRaw(Uint8Array.of(0xc0,0));}catch{retry();}},20000);
  }catch{if(gen===generation)retry();}
 }
 function send(message){
  if(!ready||destroyed||!ws)return false;
  const socket=ws;
  sendChain=sendChain.then(async()=>{if(ws!==socket||!ready||destroyed)return;
   try{const encrypted=await seal(await keyPromise,outgoing,message);if(ws===socket&&ready&&socket.bufferedAmount<MAX_PACKET*2)sendRaw(publishPacket(outgoing,encrypted));}catch{}
  });return true;
 }
 open();return {send,stop(){destroyed=true;generation++;clear();release();},isReady:()=>ready};
}
