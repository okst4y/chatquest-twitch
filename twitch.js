// Anonymous, read-only IRC connection to public Twitch chat.
export const TWITCH_URL='wss://irc-ws.chat.twitch.tv:443';
export function normalizeChannel(value){
 let channel=String(value??'').trim();
 if(/^https?:\/\//i.test(channel)){try{const u=new URL(channel);if(!/^(www\.|m\.)?twitch\.tv$/i.test(u.hostname))return '';channel=u.pathname.split('/').filter(Boolean)[0]||'';}catch{return '';}}
 channel=channel.replace(/^#/,'').toLowerCase();
 return /^[a-z0-9_]{1,25}$/.test(channel)?channel:'';
}
export function parseIRC(line){
 const match=String(line).match(/^(?:@([^ ]+) )?(?::([^ ]+) )?([A-Z]+|\d{3})(?: (.*))?$/);
 if(!match)return null;
 const tags=Object.fromEntries((match[1]||'').split(';').filter(Boolean).map(tag=>{const i=tag.indexOf('=');return i===-1?[tag,'']:[tag.slice(0,i),tag.slice(i+1)];}));
 const raw=match[4]||'',separator=raw.indexOf(' :');
 let middle=raw,trailing='';
 if(raw.startsWith(':')){middle='';trailing=raw.slice(1);}else if(separator>=0){middle=raw.slice(0,separator);trailing=raw.slice(separator+2);}
 return {tags,prefix:match[2]||'',command:match[3],params:middle.split(' ').filter(Boolean),trailing};
}
export function chatMessage(message,channel){
 if(!message||message.command!=='PRIVMSG'||message.params[0]?.toLowerCase()!=='#'+channel)return null;
 const login=message.prefix.split('!')[0].toLowerCase();
 if(!/^[a-z0-9_]{1,25}$/.test(login)||!message.trailing)return null;
 return {name:login,text:message.trailing,id:message.tags.id||''};
}
export function createTwitchReader({WebSocketClass=globalThis.WebSocket,onStatus=()=>{},onMessage=()=>{},schedule=setTimeout,cancel=clearTimeout,random=Math.random,now=Date.now}={}){
 let ws=null,channel='',wanted=false,retry=0,retryTimer=null,deadlineTimer=null,joinFallback=null,heartbeat=null,guest='',joined=false,lastFrame=0;
 const seen=new Set(),recent=[];
 function clearTimers(){for(const t of [retryTimer,deadlineTimer,joinFallback,heartbeat])if(t!==null)cancel(t);retryTimer=deadlineTimer=joinFallback=heartbeat=null;}
 function release(){const old=ws;ws=null;joined=false;if(old)try{old.close();}catch{}}
 function stop({silent=false}={}){wanted=false;clearTimers();release();retry=0;if(!silent)onStatus('offline','Чат отключён.');}
 function reconnect(message){
  clearTimers();release();if(!wanted)return;
  const wait=Math.min(30000,1000*2**Math.min(retry++,5));
  onStatus('reconnecting',message+' Повтор через '+Math.round(wait/1000)+' сек.');
  retryTimer=schedule(open,wait);
 }
 function keepAlive(socket){
  heartbeat=schedule(()=>{if(ws!==socket)return;
   if(now()-lastFrame>90000){reconnect('Twitch перестал отвечать.');return;}
   try{socket.send('PING :tmi.twitch.tv');keepAlive(socket);}catch{reconnect('Связь с Twitch прервана.');}
  },60000);
 }
 function markJoined(socket){
  if(joined)return;joined=true;retry=0;
  if(deadlineTimer!==null){cancel(deadlineTimer);deadlineTimer=null;}
  if(joinFallback!==null){cancel(joinFallback);joinFallback=null;}
  onStatus('connected','Публичный чат #'+channel+' подключён.');keepAlive(socket);
 }
 function open(){
  retryTimer=null;if(!wanted)return;
  onStatus('connecting','Открываем защищённый WebSocket Twitch…');
  let socket;try{socket=new WebSocketClass(TWITCH_URL);}catch{reconnect('WebSocket недоступен.');return;}
  ws=socket;guest='justinfan'+Math.floor(10000+random()*89999);
  let requestedJoin=false,opened=false;
  const sendJoin=()=>{if(ws!==socket||requestedJoin)return;requestedJoin=true;
   if(joinFallback!==null){cancel(joinFallback);joinFallback=null;}
   try{socket.send('JOIN #'+channel);onStatus('connecting','Входим в публичный чат #'+channel+'…');}catch{reconnect('Не удалось отправить JOIN.');}
  };
  deadlineTimer=schedule(()=>{if(ws===socket&&!joined)reconnect(opened?'Twitch не подтвердил вход в #'+channel+'. Проверьте название канала.':'Не удалось открыть WebSocket Twitch. Проверьте сеть, расширения и фильтрацию трафика.');},15000);
  socket.onopen=()=>{if(ws!==socket)return;opened=true;lastFrame=now();
   onStatus('connecting','WebSocket открыт. Гостевой вход Twitch…');
   try{
    // One IRC command per WebSocket frame, as supported by Twitch clients.
    socket.send('CAP REQ :twitch.tv/tags twitch.tv/commands twitch.tv/membership');
    socket.send('PASS SCHMOOPIIE');
    socket.send('NICK '+guest);
    // Normally 001 triggers JOIN. Also tolerate a server that omits its greeting.
    joinFallback=schedule(sendJoin,1500);
   }catch{reconnect('Не удалось отправить запрос подключения.');}
  };
  socket.onmessage=event=>{if(ws!==socket)return;lastFrame=now();for(const line of String(event.data).split(/\r?\n/)){
   if(ws!==socket)break;
   const msg=parseIRC(line);if(!msg)continue;
   if(msg.command==='PING'){try{socket.send('PONG '+(msg.trailing?':'+msg.trailing:msg.params.join(' ')));}catch{reconnect('Связь с Twitch прервана.');}continue;}
   if(msg.command==='RECONNECT'){reconnect('Twitch запросил переподключение.');break;}
   if(msg.command==='001'||msg.command==='376'){sendJoin();continue;}
   if(msg.command==='NOTICE'&&(/Login authentication failed|Improperly formatted auth|Invalid NICK|Login unsuccessful/i.test(msg.trailing)||['msg_channel_suspended','msg_banned','msg_room_not_found'].includes(msg.tags['msg-id']))){
    stop({silent:true});onStatus('offline','Twitch отказал в гостевом подключении: '+msg.trailing);break;
   }
   if((msg.command==='ROOMSTATE'&&msg.params[0]?.toLowerCase()==='#'+channel)||(msg.command==='JOIN'&&msg.prefix.split('!')[0].toLowerCase()===guest&&(msg.params[0]||msg.trailing).toLowerCase()==='#'+channel)||(msg.command==='366'&&msg.params.some(p=>p.toLowerCase()==='#'+channel)))markJoined(socket);
   const message=chatMessage(msg,channel);if(!message)continue;
   markJoined(socket);if(message.id){if(seen.has(message.id))continue;seen.add(message.id);recent.push(message.id);if(recent.length>500)seen.delete(recent.shift());}
   onMessage(message);
  }};
  socket.onerror=()=>{if(ws===socket)reconnect(opened?'Ошибка связи с Twitch.':'WebSocket Twitch недоступен. Проверьте сеть или блокировку WebSocket.');};
  socket.onclose=()=>{if(ws===socket)reconnect('Соединение с Twitch закрыто.');};
 }
 return {start(value){const next=normalizeChannel(value);if(!next)return false;stop({silent:true});if(next!==channel){seen.clear();recent.length=0;}channel=next;wanted=true;open();return true;},stop};
}
