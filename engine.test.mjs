import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,begin,guess,next,seconds,pause,endRound,validateLevel,getLevel,DEFAULT_LEVELS,streetViewImageUrl} from './engine.js';

test('Буквотрон: открытие всех позиций, повторная буква и полное слово',()=>{
  const s=initialState();begin(s);
  assert.equal(guess(s,'A','т').kind,'good');
  assert.equal(s.scores[0].points,10);
  assert.equal(guess(s,'a','Т').kind,'repeat');
  assert.equal(s.scores[0].points,10);
  assert.equal(guess(s,'Б','телевизор').kind,'win');
  assert.equal(s.scores[1].points,100);
  assert.equal(s.round.status,'finished');
  assert.equal(guess(s,'B','телевизор').kind,'idle');
});
test('Буквотрон: последняя буква завершает слово',()=>{
  const s=initialState();s.levels[0].answer='кот';s.levels[0].initial='';
  s.round.revealed=[];begin(s);guess(s,'A','к');guess(s,'A','о');
  assert.equal(guess(s,'Б','т').kind,'win');
  assert.equal(s.scores.find(x=>x.name==='Б').points,110);
});
test('Хронотрон: один ответ от участника, очки за погрешность',()=>{
  const s=initialState();next(s,'street-vn');begin(s,100000);
  assert.equal(guess(s,'x','2014',100001).kind,'accepted');
  assert.equal(guess(s,'X','2015',100002).kind,'repeat');
  assert.equal(guess(s,'y','2019',100003).kind,'accepted');
  endRound(s);assert.deepEqual(s.round.yearGuesses.map(g=>g.points),[100,75]);
  assert.equal(s.round.winner,'x');
});
test('Смыслотрон: авторские ранги и неизвестные ассоциации',()=>{
  const s=initialState();next(s,'s1');begin(s);
  assert.equal(guess(s,'z','море').label,'Близость 98%');
  assert.equal(guess(s,'z','неизвестно').kind,'unknown');
  assert.equal(guess(s,'z','океан').kind,'win');
});
test('Таймер сохраняет время на паузе',()=>{
  const s=initialState();next(s,'street-vn');begin(s,100000);
  assert.equal(seconds(s,105000),40);pause(s,105000);
  assert.equal(seconds(s,200000),40);pause(s,200000);
  assert.equal(seconds(s,201000),39);
});
test('Прежние уровни остаются валидными',()=>DEFAULT_LEVELS.forEach(validateLevel));
test('Street View: неподвижный кадр и ограничения редактора',()=>{
  const l=validateLevel({mode:'year',title:'Кадр',answer:'2012',media:'pano',pano:'ABCDEFGHijkl1234',points:100,duration:45,heading:135,pitch:-10,fov:72});
  const u=new URL(streetViewImageUrl(l,'test-key'));
  assert.equal(u.pathname,'/maps/api/streetview');
  assert.equal(u.searchParams.get('heading'),'135');
  assert.equal(u.searchParams.get('pitch'),'-10');
  assert.equal(u.searchParams.get('fov'),'72');
  assert.equal(u.searchParams.get('size'),'640x360');
  assert.throws(()=>streetViewImageUrl(l,''));
  assert.throws(()=>validateLevel({...l,fov:121}));
});

import {normalizePhoto,randomStreet,KARTA_ID} from './kartaview.js';
const testPhoto={id:'123456789',shotDate:'2018-05-01 10:00:00',fileurlProc:'https://storage9.openstreetcam.org/files/photo/2022/10/6/proc/a.jpg',visibility:'public',status:'active',projection:'PLANE',width:1600,height:900,lat:50,lng:20};
test('KartaView: год из даты съёмки, а не даты записи файла',()=>{
 const p=normalizePhoto(testPhoto,'Тест');
 assert.equal(p.year,'2018');
 assert.equal(p.photoId,'123456789');
 assert.match(p.caption,/KartaView/);
 assert.equal(normalizePhoto({...testPhoto,shotDate:undefined,dateAdded:'2020-01-01'}),null);
 assert.equal(normalizePhoto({...testPhoto,projection:'SPHERE'}),null);
 assert.equal(normalizePhoto({...testPhoto,visibility:'private'}),null);
 assert.equal(normalizePhoto({...testPhoto,fileurlProc:'https://evil.example/a.jpg'}),null);
});
test('KartaView: выбор через открытый API, проверка изображения и счёт',async()=>{
 const requested=[];
 const fetcher=async url=>{
  requested.push(url);
  return {ok:true,status:200,json:async()=>({result:{data:url.includes('?')?[{id:testPhoto.id,projection:'PLANE'}]:testPhoto}})};
 };
 const seen=[];
 const level=await randomStreet({random:()=>.1,fetcher,loadImage:async url=>seen.push(url)});
 assert.equal(requested.length,2);
 assert.equal(new URL(requested[0]).hostname,'api.kartaview.org');
 assert.equal(seen.length,1);
 assert.equal(level.id,KARTA_ID);
 assert.equal(level.answer,'2018');
 const s=initialState();s.levels.push(level);next(s,level.id);begin(s,100000);
 guess(s,'test','2017',100001);endRound(s);
 assert.equal(s.scores[0].points,95);
});
test('KartaView: не повторяет фото, не подставляет ненастоящую дату',async()=>{
 const fetcher=async()=>({ok:true,status:200,json:async()=>({result:{data:[testPhoto]}})});
 await assert.rejects(randomStreet({fetcher,exclude:[testPhoto.id]}),/Не найден/);
 await assert.rejects(randomStreet({fetcher,loadImage:async()=>{throw Error('offline')}}),/Не найден/);
});
test('KartaView: лимит не приводит к серии запросов',async()=>{
 let calls=0;
 await assert.rejects(randomStreet({fetcher:async()=>{calls++;return {ok:false,status:429}}}),/Лимит/);
 assert.equal(calls,1);
});
test('KartaView: предпочитается официальный CDN, затем обработанный файл',()=>{
 const photo=normalizePhoto({...testPhoto,imageProcUrl:'https://cdn.kartaview.org/pr:sharp/example',imageLthUrl:'https://cdn.kartaview.org/pr:sharp/thumbnail'});
 assert.equal(photo.images[0],'https://cdn.kartaview.org/pr:sharp/example');
 assert.equal(photo.images[1],testPhoto.fileurlProc);
 assert.equal(photo.images[2],'https://cdn.kartaview.org/pr:sharp/thumbnail');
});

import {autoStartRound,idleHint,normalizeAutomation,positionMask} from './engine.js';
import {TWITCH_URL,createTwitchReader,normalizeChannel,parseIRC,chatMessage} from './twitch.js';
test('Автозапуск: только при готовом подключении и задании, ручная пауза сохраняется',()=>{
 const s=initialState();
 assert.equal(autoStartRound(s,false,1000),false);
 assert.equal(autoStartRound(s,true,1000),true);
 assert.equal(s.round.status,'active');
 pause(s,2000);assert.equal(autoStartRound(s,true,3000),false);
 s.round.connectionPaused=true;
 assert.equal(autoStartRound(s,true,3000),true);
 assert.equal(s.round.status,'active');
 assert.equal(s.round.connectionPaused,false);
});
test('Автоподсказка: открывает букву без очков после 15 с, прогресс сбрасывает таймер',()=>{
 const s=initialState();begin(s,100000);
 assert.equal(idleHint(s,114999),false);
 guess(s,'viewer','щ',114999); // wrong answer must not prevent a hint
 assert.equal(idleHint(s,115000),true);
 assert.ok(s.round.revealed.includes('т'));
 assert.equal(s.scores.length,0);
 assert.equal(s.round.autoHintCount,1);
 assert.equal(guess(s,'viewer','т',115100).kind,'repeat');
 guess(s,'viewer','л',120000);
 assert.equal(idleHint(s,134999),false);
 assert.equal(idleHint(s,135000),true);
 assert.equal(s.scores[0].points,10);
});
test('Автоподсказка не начисляет очки и завершает неразгаданный короткий уровень',()=>{
 const s=initialState();s.levels[0].answer='кот';s.levels[0].initial='';s.round.revealed=[];
 begin(s,100000);
 assert.equal(idleHint(s,115000),true);
 assert.equal(idleHint(s,130000),true);
 assert.equal(idleHint(s,145000),true);
 assert.equal(s.round.status,'finished');
 assert.equal(s.round.reason,'no-answer');
 assert.equal(s.round.winner,'');
 assert.equal(s.scores.length,0);
});
test('Хронотрон: открывает позиции года, не показывает весь год до завершения',()=>{
 const s=initialState();next(s,'street-vn');begin(s,100000);
 idleHint(s,115000);
 assert.deepEqual(positionMask(getLevel(s),s.round),['_','_','_','4']);
 idleHint(s,130000);
 assert.deepEqual(positionMask(getLevel(s),s.round),['_','0','_','4']);
 assert.equal(idleHint(s,145000),false);
 assert.equal(s.round.status,'active'); // round clock independently finishes at this point
});
test('Автоподсказки останавливаются на паузе и сбрасываются только при реальном прогрессе',()=>{
 const s=initialState();next(s,'s1');begin(s,100000);
 pause(s,105000);assert.equal(idleHint(s,150000),false);pause(s,155000);
 assert.equal(idleHint(s,164999),false);assert.equal(idleHint(s,165000),true);
 assert.equal(positionMask(getLevel(s),s.round).join(''),'о____');
 guess(s,'A','море',170000);guess(s,'A','лес',180000);
 assert.equal(idleHint(s,184999),false);assert.equal(idleHint(s,185000),true);
});
test('Миграция сохранённых настроек включает автозапуск и подсказки, не удаляет уровни',()=>{
 const s=initialState();s.settings={sound:false,autoNext:false,delay:7};s.channel='test';
 const levels=s.levels;normalizeAutomation(s,1000);
 assert.equal(s.settings.autoStart,true);assert.equal(s.settings.autoNext,true);
 assert.equal(s.settings.autoHints,true);assert.equal(s.settings.hintInterval,15);
 assert.equal(s.settings.delay,7);assert.equal(s.settings.twitchEnabled,true);
 assert.equal(s.levels,levels);assert.equal(s.settings.sound,false);
 s.settings.autoHints=false;normalizeAutomation(s,1000);assert.equal(s.settings.autoHints,false);
});
test('Twitch IRC: разбор сообщения, проверка канала и игнорирование неподходящих команд',()=>{
 assert.equal(normalizeChannel(' #My_Channel '),'my_channel');
 assert.equal(normalizeChannel('test\r\nJOIN #other'),'');
 const m=parseIRC('@id=abc;display-name=Hello :hello!hello@hello.tmi.twitch.tv PRIVMSG #my_channel :слово: целиком');
 assert.deepEqual(chatMessage(m,'my_channel'),{name:'hello',text:'слово: целиком',id:'abc'});
 assert.equal(chatMessage(m,'other'),null);
 assert.equal(chatMessage(parseIRC(':server NOTICE #my_channel :No'),'my_channel'),null);
});
test('Twitch IRC: гостевой вход, PING/PONG, реальные сообщения только после JOIN, без отправки в чат',()=>{
 const sockets=[],statuses=[],messages=[],timers=new Map();let seq=0;
 class FakeSocket{constructor(url){this.url=url;this.sent=[];sockets.push(this);}send(data){this.sent.push(data);}close(){this.closed=true;}}
 const reader=createTwitchReader({WebSocketClass:FakeSocket,onStatus:(x)=>statuses.push(x),onMessage:m=>messages.push(m),
  schedule:(fn,delay)=>{const id=++seq;timers.set(id,{fn,delay});return id;},cancel:id=>timers.delete(id),random:()=>0.1});
 assert.equal(reader.start('My_Channel'),true);
 const ws=sockets[0];assert.equal(ws.url,TWITCH_URL);ws.onopen();
 assert.match(ws.sent[0],/CAP REQ.*membership/);assert.match(ws.sent[2],/^NICK justinfan\d+$/);assert.equal(ws.sent.length,3);
 assert.doesNotMatch(ws.sent.join(' '),/oauth:|PRIVMSG/);
 ws.onmessage({data:':tmi.twitch.tv 001 justinfan18999999 :Welcome\r\n'});assert.equal(statuses.at(-1),'connecting');assert.equal(ws.sent.at(-1),'JOIN #my_channel');
 ws.onmessage({data:'@room-id=1 :tmi.twitch.tv ROOMSTATE #my_channel\r\nPING :tmi.twitch.tv\r\n'});
 assert.equal(statuses.at(-1),'connected');assert.match(ws.sent.at(-1),/^PONG :tmi.twitch.tv/);
 const line='@id=xyz :viewer!viewer@viewer.tmi.twitch.tv PRIVMSG #my_channel :кот';
 ws.onmessage({data:line+'\r\n'+line+'\r\n@id=other :person!x PRIVMSG #other :кот'});
 assert.equal(messages.length,1);assert.equal(messages[0].name,'viewer');assert.equal(messages[0].text,'кот');
 ws.onmessage({data:':tmi.twitch.tv RECONNECT\r\n'});assert.equal(statuses.at(-1),'reconnecting');
 const job=[...timers.values()][0];assert.equal(job.delay,1000);job.fn();assert.equal(sockets.length,2);
 reader.stop();assert.equal(statuses.at(-1),'offline');assert.equal(sockets[1].closed,true);
});

import {STREET_PACK} from './street-pack.js';
test('Миграция заменяет только старые демо-фото, сохраняет пользовательские уровни и очки',()=>{
 const s=initialState();
 delete s.streetPackVersion;
 const demo={id:'y1',mode:'year',title:'Демо-фото',answer:'1969',image:'https://upload.wikimedia.org/wikipedia/commons/9/9c/Aldrin_Apollo_11.jpg'};
 const edited={id:'y2',mode:'year',title:'Моё фото',answer:'2021',image:'https://example.com/photo.jpg'};
 s.levels=[s.levels[0],demo,edited];s.round.levelId=demo.id;s.scores=[{key:'test',name:'test',points:42}];
 normalizeAutomation(s);assert.equal(s.round.levelId,'street-vn');assert.ok(s.levels.includes(edited));
 assert.equal(s.levels.filter(l=>l.provider==='commons').length,29);assert.ok(!s.levels.some(l=>l.id==='y1'));
 assert.equal(s.scores[0].points,42);normalizeAutomation(s);assert.equal(s.levels.filter(l=>l.provider==='commons').length,29);
 s.levels=s.levels.filter(l=>l.id!=='street-us');normalizeAutomation(s);assert.ok(!s.levels.some(l=>l.id==='street-us'));
});
test('Архив содержит 29 датированных кадров, лицензии и источники, без космоса и самолёта',()=>{
 assert.equal(STREET_PACK.length,29);
 assert.equal(new Set(STREET_PACK.map(l=>l.id)).size,29);
 for(const l of STREET_PACK){assert.equal(validateLevel(l).provider,'commons');assert.match(l.source,/^https:\/\/commons.wikimedia.org\/wiki\/File:/);assert.ok(l.credit&&l.license);assert.ok(!l.title.includes(l.answer));}
});
test('Twitch: ссылка на канал и подтверждение JOIN для тихого чата',()=>{
 assert.equal(normalizeChannel('https://www.twitch.tv/Mushketzabey'),'mushketzabey');
 assert.equal(normalizeChannel('https://example.com/mushketzabey'),'');
 const sockets=[],statuses=[],timers=new Map();let seq=0;
 class FakeSocket{constructor(){sockets.push(this);this.sent=[];}send(x){this.sent.push(x);}close(){}}
 const reader=createTwitchReader({WebSocketClass:FakeSocket,onStatus:x=>statuses.push(x),random:()=>0.1,schedule:(f,d)=>{timers.set(++seq,{f,d});return seq;},cancel:i=>timers.delete(i)});
 reader.start('mushketzabey');const ws=sockets[0];ws.onopen();
 ws.onmessage({data:':tmi.twitch.tv 001 justinfan18999 :Welcome'});
 const guest=ws.sent[2].slice(5);ws.onmessage({data:':'+guest+'!'+guest+'@'+guest+'.tmi.twitch.tv JOIN #mushketzabey'});
 assert.equal(statuses.at(-1),'connected');assert.ok(ws.sent.includes('JOIN #mushketzabey'));assert.ok([...timers.values()].some(t=>t.d===60000));reader.stop();
});

import {EventEmitter} from 'node:events';
import {newRoom,validRoom,linkFor,roomFromLink,createSnapshot,makeClock,clockSeconds,createObsHost,createObsReceiver} from './obs-sync.js';
test('OBS: ссылка содержит случайную комнату и секрет только во фрагменте URL',()=>{
 const room=newRoom();assert.ok(validRoom(room));const u=new URL(linkFor(room,'https://okst4y.github.io/chatquest-twitch/'));
 assert.equal(u.pathname,'/chatquest-twitch/obs.html');assert.equal(u.search,'');assert.deepEqual(roomFromLink(u.href),room);
 assert.equal(roomFromLink('https://example.com/obs.html'),null);assert.notEqual(newRoom().id,room.id);
});
test('OBS: передаёт только видимый экран, не скрытые ответы или ключи',()=>{
 const s=createSnapshot({roundId:'r',roundNumber:1,html:'<div>Угадайте слово</div>',scores:[{name:'a',points:10,answer:'hidden'}],frame:{urls:['https://example.com/photo.jpg','javascript:alert(1)']},clock:{duration:45,milliseconds:33000,running:true},connection:'connected',channel:'test',answer:'секрет',mapKey:'secret',messages:[{text:'chat secret'}]});
 assert.equal(s.kind,'snapshot');assert.equal(s.frame.urls.length,1);assert.deepEqual(s.scores,[{name:'a',points:10}]);
 assert.doesNotMatch(JSON.stringify(s),/секрет|secret|hidden|mapKey|messages/);
});
test('OBS: таймер зеркалирует активный раунд и настоящую паузу независимо от браузера',()=>{
 const running=makeClock({duration:45,status:'active',deadline:145000,remaining:45},100000);
 assert.equal(clockSeconds(running,10000),35);
 assert.equal(clockSeconds(running,100000),0);
 const paused=makeClock({duration:45,status:'paused',remaining:21},100000);
 assert.equal(clockSeconds(paused,30000),21);
});
test('OBS: отдельный клиент получает актуальный экран, подсказку и переподключение без общего хранилища',async()=>{
 const peers=new Map();let serial=0;
 class Conn extends EventEmitter{
  constructor(){super();this.open=false;this.other=null;}
  send(m){if(this.open)queueMicrotask(()=>{if(this.other.open)this.other.emit('data',structuredClone(m));});}
  close(){if(!this.open)return;this.open=false;this.emit('close');if(this.other.open){this.other.open=false;this.other.emit('close');}}
 }
 class Peer extends EventEmitter{
  constructor(id){super();this.id=id||'viewer'+(++serial);peers.set(this.id,this);queueMicrotask(()=>this.emit('open',this.id));}
  connect(id){const a=new Conn(),b=new Conn();a.other=b;b.other=a;queueMicrotask(()=>{peers.get(id).emit('connection',b);a.open=b.open=true;a.emit('open');b.emit('open');});return a;}
  destroy(){peers.delete(this.id);this.emit('close');}
 }
 const peerFactory=async()=>Peer,room=newRoom();let roundNumber=1,html='<div>Первый раунд</div>',got=[],statuses=[];
 const snapshot=()=>createSnapshot({roundId:'r'+roundNumber,roundNumber,html,scores:[],clock:{duration:45,milliseconds:30000,running:true},connection:'connected'});
 const host=createObsHost(room,{snapshot,onStatus:s=>statuses.push(s),peerFactory,relay:false,local:false});
 const tick=()=>new Promise(r=>setTimeout(r,5));await tick();
 const receiver=createObsReceiver(room,{onData:m=>got.push(m),peerFactory,relay:false,local:false});
 try{
  await tick();assert.equal(got.at(-1).roundNumber,1);assert.equal(got.at(-1).clock.running,true);assert.equal(statuses.at(-1).peers,1);
  html='<div>Автоподсказка</div>';roundNumber=2;host.publish();await tick();assert.equal(got.at(-1).roundNumber,2);assert.match(got.at(-1).html,/Автоподсказка/);
  const unauthorized=new Peer('bad');await tick();const other=unauthorized.connect(room.id);let leaked=false;other.on('open',()=>other.send({kind:'hello',secret:'wrong-key'}));other.on('data',()=>{leaked=true;});await tick();assert.equal(leaked,false);unauthorized.destroy();
  receiver.stop();
  const nextViewer=createObsReceiver(room,{onData:m=>got.push(m),peerFactory,relay:false,local:false});await tick();assert.equal(got.at(-1).roundNumber,2);nextViewer.stop();
 }finally{receiver.stop();host.stop();}
});
import {connectPacket,subscribePacket,publishPacket,parsePackets,relayKey,seal,unseal} from './obs-relay.js';
test('OBS резервный канал: MQTT-пакеты и зашифрованный экран без открытых данных',async()=>{
 const room=newRoom(),key=await relayKey(room.secret),topic='chatquest/obs/v1/'+room.id+'/screen';
 const content={kind:'snapshot',html:'Вопрос, игроки и очки'};
 const encrypted=await seal(key,topic,content,100000);assert.ok(encrypted.length>28);
 assert.doesNotMatch(new TextDecoder().decode(encrypted),/Вопрос|игроки/);
 assert.deepEqual(await unseal(key,topic,encrypted,100001),content);
 assert.equal(await unseal(key,topic+'/wrong',encrypted,100001),null);
 assert.equal(await unseal(key,topic,encrypted,200000),null);
 const wrong=await relayKey(newRoom().secret);assert.equal(await unseal(wrong,topic,encrypted,100001),null);
 const mqtt=publishPacket(topic,encrypted),parsed=parsePackets(mqtt);
 assert.equal(parsed.packets[0].type,0x30);assert.equal(parsed.rest.length,0);
 assert.equal(parsePackets(mqtt.slice(0,5)).packets.length,0);
 assert.equal(parsePackets(connectPacket('test')).packets[0].type,0x10);assert.equal(parsePackets(subscribePacket(topic)).packets[0].type,0x82);
});
test('OBS: удалённая синхронизация через резервный канал даже без WebRTC',async()=>{
 const room=newRoom(),transports=new Map(),received=[],statuses=[];let number=1;
 const relayFactory=(r,role,callbacks)=>{const entry={role,callbacks,send(m){queueMicrotask(()=>transports.get(role==='studio'?'viewer':'studio')?.callbacks.onMessage(structuredClone(m)));},stop(){transports.delete(role);},isReady:()=>true};transports.set(role,entry);queueMicrotask(()=>{callbacks.onStatus?.(true);callbacks.onReady?.();});return entry;};
 const noPeer=async()=>{throw Error('WebRTC недоступен');};
 const host=createObsHost(room,{snapshot:()=>createSnapshot({roundId:'r'+number,roundNumber:number,html:'<div>Экран</div>',scores:[],clock:{duration:0,milliseconds:0,running:false}}),onStatus:s=>statuses.push(s),peerFactory:noPeer,relayFactory,local:false});
 const user=createObsReceiver(room,{onData:m=>received.push(m),peerFactory:noPeer,relayFactory,local:false});
 try{await new Promise(r=>setTimeout(r,15));assert.equal(received.at(-1).roundNumber,1);assert.equal(statuses.at(-1).relays,1);number=2;host.publish();await new Promise(r=>setTimeout(r,10));assert.equal(received.at(-1).roundNumber,2);}finally{user.stop();host.stop();}
});

import {WORD_BANK,pickWord,wordLevel} from './word-bank.js';
import {randomRound,pickUnseen} from './engine.js';
import {widgetLink,parseWidget,widgetStorageKey,widgetState} from './widget-config.js';
test('База слов: уникальные слова, валидные задания и полный цикл без повторов',()=>{
 assert.ok(WORD_BANK.length>=700);assert.equal(new Set(WORD_BANK.map(w=>w.word)).size,WORD_BANK.length);
 let history=[];
 for(let i=0;i<WORD_BANK.length;i++){
  const p=pickWord(history,()=>0);assert.ok(!history.includes(p.entry.word));history=p.history;
  assert.equal(validateLevel(wordLevel(p.entry,'letters')).answer,p.entry.word);
  assert.equal(validateLevel(wordLevel(p.entry,'semantic')).answer,p.entry.word);
 }
 assert.equal(history.length,WORD_BANK.length);assert.equal(pickWord(history,()=>0).history.length,1);
});
test('Автоматические словесные раунды меняются, семантика работает на базе',()=>{
 const s=initialState();randomRound(s,'letters',()=>0);const first=getLevel(s).answer;
 randomRound(s,'letters',()=>0);assert.notEqual(getLevel(s).answer,first);
 begin(s);assert.equal(guess(s,'test',getLevel(s).answer).kind,'win');
 randomRound(s,'semantic',()=>0);const l=getLevel(s);begin(s);
 const other=WORD_BANK.find(w=>w.group===WORD_BANK.find(x=>x.word===l.answer).group&&w.word!==l.answer);
 assert.equal(guess(s,'test',other.word).kind,'good');assert.equal(guess(s,'test',l.answer).kind,'win');
});
test('Архив случайный без повторов, до исчерпания списка',()=>{
 let history=[];for(let i=0;i<STREET_PACK.length;i++){const p=pickUnseen(STREET_PACK,history,()=>0);assert.ok(!history.includes(p.level.id));history=p.history;}
 assert.equal(history.length,29);assert.notEqual(pickUnseen(STREET_PACK,history,()=>0).level.id,history.at(-1));
});
test('OBS автономная ссылка переносит канал, режим и правила, но не ключи и студийную паузу',()=>{
 const s=initialState();s.channel='mushketzabey';s.settings.obsMode='mixed';s.settings.hintInterval=9;s.settings.delay=3;
 s.settings.secret='private-token';s.scores=[{name:'Private Player',points:99}];s.messages=[{text:'private text'}];begin(s);pause(s);
 s.levels.push(validateLevel({mode:'letters',id:'custom',title:'Мой уровень',answer:'брусника',points:100,letterPoints:10}));
 s.levels.push(validateLevel({mode:'year',id:'custom-pano',title:'Панорама',answer:'2019',media:'pano',pano:'ABCDEFGHijkl1234'}));
 const result=widgetLink(s,'https://example.com/quiz/');
 assert.equal(result.skipped,1);assert.match(result.url,/widget\.html\?channel=mushketzabey/);assert.ok(!result.url.includes('private-token')&&!result.url.includes('Private%20Player')&&!result.url.includes('private%20text'));
 const config=parseWidget(result.url);assert.equal(config.mode,'mixed');assert.equal(config.settings.hintInterval,9);assert.equal(config.levels.length,1);
 const receiver=widgetState(config,null,()=>0.5);assert.equal(receiver.channel,s.channel);assert.equal(receiver.round.status,'ready');assert.equal(receiver.scores.length,0);
 assert.equal(receiver.settings.autoStart,true);assert.equal(receiver.settings.autoNext,true);
 assert.ok(receiver.levels.some(l=>l.id==='custom'));assert.ok(!receiver.levels.some(l=>l.id==='custom-pano'));
 assert.ok(autoStartRound(receiver,true,1000));assert.equal(receiver.round.status,'active');
 const preview=new URL(result.url);preview.searchParams.set('preview','1');assert.notEqual(widgetStorageKey(config),widgetStorageKey(parseWidget(preview.href)));
});
test('OBS изолированная сессия сохраняет очки после обновления и возобновляет чат',()=>{
 const s=initialState();s.channel='mushketzabey';const config=parseWidget(widgetLink(s,'https://example.com/quiz/','letters').url);
 const state=widgetState(config,null,()=>0);begin(state,1000);guess(state,'viewer',getLevel(state).answer,2000);
 const revived=widgetState(config,JSON.parse(JSON.stringify(state)),()=>0.9);
 assert.equal(revived.scores[0].points,100);assert.equal(revived.round.status,'finished');
 const noChannel=parseWidget('https://example.com/widget.html?channel=%3Cbad%3E');assert.equal(noChannel.channel,'');
});
test('OBS запускает игровой движок непосредственно после IRC JOIN, без студии',()=>{
 const config=parseWidget('https://example.com/widget.html?channel=mushketzabey&mode=letters');
 const state=widgetState(config,null,()=>0);
 let socket;
 class FakeSocket{constructor(){socket=this;this.sent=[];}send(x){this.sent.push(x);}close(){}}
 const reader=createTwitchReader({WebSocketClass:FakeSocket,onStatus:x=>{if(x==='connected')autoStartRound(state,true);},onMessage:m=>guess(state,m.name,m.text),schedule:()=>0,cancel:()=>{},random:()=>0.1});
 assert.ok(reader.start(config.channel));socket.onopen();socket.onmessage({data:':tmi.twitch.tv 001 justinfan18999 :Welcome'});
 socket.onmessage({data:':tmi.twitch.tv ROOMSTATE #mushketzabey'});
 assert.equal(state.round.status,'active');
 socket.onmessage({data:':viewer!viewer@viewer.tmi.twitch.tv PRIVMSG #mushketzabey :'+getLevel(state).answer});
 assert.equal(state.round.status,'finished');assert.equal(state.scores[0].points,100);
 reader.stop();
});

import {normalizeCommons,randomCommons} from './commons-street.js';
test('Динамический Wikimedia: использует дату съёмки, проверяет фото, автора и лицензию',async()=>{
 const raw={pageid:123,title:'File:Street example.jpg',imageinfo:[{mime:'image/jpeg',width:1600,height:1000,thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/example.jpg/960px-example.jpg',url:'https://upload.wikimedia.org/wikipedia/commons/a/ab/example.jpg',extmetadata:{DateTimeOriginal:{value:'2013-04-04 18:25'},LicenseShortName:{value:'CC BY-SA 4.0'},LicenseUrl:{value:'https://creativecommons.org/licenses/by-sa/4.0/'},Artist:{value:'<a>Example author</a>'}}}]};
 assert.equal(normalizeCommons(raw).answer,'2013');assert.match(normalizeCommons(raw).credit,/Example author/);
 const missing=structuredClone(raw);delete missing.imageinfo[0].extmetadata.DateTimeOriginal;assert.equal(normalizeCommons(missing),null);
 const invalid=structuredClone(raw);invalid.imageinfo[0].extmetadata.LicenseShortName.value='All rights reserved';assert.equal(normalizeCommons(invalid),null);
 const l=await randomCommons({fetcher:async url=>{assert.equal(new URL(url).searchParams.get('origin'),'*');return {ok:true,json:async()=>({query:{pages:[raw]}})};},loadImage:async()=>{},random:()=>0.5});
 assert.equal(l.answer,'2013');assert.equal(l.generated,true);assert.equal(l.photoId,'commons:123');
});

test('Команда !подсказка в Буквотроне: общий кулдаун, без очков и попыток',()=>{
 const s=initialState();s.settings.autoHints=false;begin(s,100000);
 const initial=s.round.revealed.length;
 assert.equal(guess(s,'viewer',' !ПОДСКАЗКА ',100001).label,'Подсказка открыта');
 assert.equal(s.round.revealed.length,initial+1);assert.equal(s.round.commandHintCount,1);
 assert.equal(guess(s,'another','!подсказка',109999).kind,'repeat');
 assert.equal(s.round.revealed.length,initial+1);
 assert.equal(guess(s,'another','!подсказка',110001).kind,'good');
 assert.equal(s.round.revealed.length,initial+2);
 assert.equal(s.scores.length,0);assert.equal(s.round.attempts,0);assert.equal(s.round.players.length,0);
 assert.equal(s.round.lastProgressAt,110001);
});
test('Команда !подсказка открывает цифру года без зачёта ответа и не показывает весь год',()=>{
 const s=initialState();next(s,'street-vn');begin(s,100000);
 for(const now of [100001,110001,120001])assert.equal(guess(s,'viewer','!подсказка',now).kind,'good');
 assert.equal(positionMask(getLevel(s),s.round).join(''),'20_4');
 assert.equal(guess(s,'viewer','!подсказка',130001).kind,'ignore');
 assert.equal(s.round.yearGuesses.length,0);assert.equal(s.round.attempts,0);assert.equal(s.scores.length,0);
 assert.equal(guess(s,'viewer','2014',130100).kind,'accepted');
});
test('Команда !подсказка в Смыслотроне оставляет последнюю букву скрытой и работает только во время игры',()=>{
 const s=initialState();next(s,'s1');assert.equal(guess(s,'viewer','!подсказка',100000).kind,'idle');
 begin(s,100000);assert.equal(guess(s,'viewer','!подсказка',100001).kind,'good');
 assert.equal(positionMask(getLevel(s),s.round).join(''),'о____');
 pause(s,102000);assert.equal(guess(s,'viewer','!подсказка',120000).kind,'idle');
 pause(s,121000);
 for(const now of [122000,132000,142000])assert.equal(guess(s,'viewer','!подсказка',now).kind,'good');
 assert.equal(positionMask(getLevel(s),s.round).join(''),'океа_');
 assert.equal(guess(s,'viewer','!подсказка',152000).kind,'ignore');
 assert.equal(s.round.status,'active');assert.equal(s.round.attempts,0);
 assert.equal(guess(s,'viewer','океан',152100).kind,'win');assert.equal(s.scores[0].points,100);
});
test('Команда из Twitch IRC видна автономному виджету и сбрасывает таймер автоматической подсказки',()=>{
 const config=parseWidget('https://example.com/widget.html?channel=mushketzabey&mode=letters');
 const state=widgetState(config,null,()=>0);let socket,now=100000;
 class FakeSocket{constructor(){socket=this;this.sent=[];}send(x){this.sent.push(x);}close(){}}
 const reader=createTwitchReader({WebSocketClass:FakeSocket,onStatus:x=>{if(x==='connected')autoStartRound(state,true,now);},onMessage:m=>guess(state,m.name,m.text,now),schedule:()=>0,cancel:()=>{},random:()=>0.1});
 reader.start(config.channel);socket.onopen();socket.onmessage({data:':tmi.twitch.tv 001 justinfan18999 :Welcome'});socket.onmessage({data:':tmi.twitch.tv ROOMSTATE #mushketzabey'});
 now=110000;socket.onmessage({data:':viewer!viewer@viewer.tmi.twitch.tv PRIVMSG #mushketzabey :!подсказка'});
 assert.equal(state.round.commandHintCount,1);assert.equal(state.round.revealed.length,1);assert.equal(idleHint(state,124999),false);
 assert.equal(idleHint(state,125000),true);assert.equal(state.round.autoHintCount,1);assert.equal(state.scores.length,0);reader.stop();
});
