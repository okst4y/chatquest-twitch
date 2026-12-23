import {roomFromLink,createObsReceiver,clockSeconds,safeFrameURL} from './obs-sync.js?v=1.3.1';
const $=s=>document.querySelector(s),stage=$('#obs-stage'),scores=$('#obs-scores'),banner=$('#obs-banner'),round=$('#obs-round');
const room=roomFromLink(location.href);
let current=null,clock=null,receivedAt=0,connected=false,lastHTML='',lastFrameKey='',imageNode=null,imageAttempt=0;
const allowed=new Set(['DIV','SPAN','H2','B','I','STRONG','A','SMALL','P']);
const attrs=new Set(['class','id','aria-label','data-timer','data-timer-bar']);
function safeMarkup(html){
 const fragment=document.createDocumentFragment(),doc=new DOMParser().parseFromString(String(html).slice(0,100000),'text/html');
 function copy(node,parent){
  if(node.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(node.textContent));return;}
  if(node.nodeType!==Node.ELEMENT_NODE||!allowed.has(node.tagName))return;
  const el=document.createElement(node.tagName.toLowerCase());
  for(const a of node.attributes){
   if(attrs.has(a.name))el.setAttribute(a.name,a.value);
   else if(a.name==='style'&&/^width:\s*\d+(?:\.\d+)?%\s*;?$/.test(a.value))el.style.width=a.value.match(/\d+(?:\.\d+)?%/)[0];
   else if(a.name==='href'&&node.tagName==='A'&&/^https:\/\//.test(a.value)){el.href=a.value;el.target='_blank';el.rel='noopener noreferrer';}
  }
  for(const c of node.childNodes)copy(c,el);parent.append(el);
 }
 for(const node of doc.body.childNodes)copy(node,fragment);return fragment;
}
function setBanner(text){banner.hidden=!text;banner.textContent=text||'';}
function showWaiting(text){if(current){setBanner(text);return;}const content=stage.querySelector('.game-content');if(content){content.querySelector('h2').textContent=text;}}
function setFrame(frame,roundId,slot){
 if(!slot)return;
 if(!frame?.urls?.length){slot.replaceChildren();const message=document.createElement('div');message.className='pano-message';message.textContent=frame?.message||'Кадр загружается…';slot.append(message);return;}
 const urls=frame.urls.map(safeFrameURL).filter(Boolean);
 const key=roundId+'|'+urls[0];
 if(imageNode&&lastFrameKey===key){slot.replaceChildren(imageNode);return;}
 lastFrameKey=key;imageNode=null;let i=0;const attempt=++imageAttempt;
 const image=new Image();image.className='street-view-frame';image.alt='Уличная фотография для угадывания года';image.draggable=false;image.referrerPolicy='no-referrer';
 const next=()=>{if(attempt!==imageAttempt||!slot.isConnected)return;if(i<urls.length){image.src=urls[i++];return;}slot.textContent='Не удалось загрузить фото.';};
 image.onload=()=>{if(attempt!==imageAttempt||!slot.isConnected)return;imageNode=image;slot.replaceChildren(image);};
 image.onerror=next;next();
}
function renderScores(list){
 scores.replaceChildren();
 if(!list?.length){const item=document.createElement('div');item.className='strip-item';item.textContent='Напишите ответ в чат Twitch';scores.append(item);return;}
 list.slice(0,3).forEach((p,i)=>{const item=document.createElement('div');item.className='strip-item';const name=document.createElement('strong'),points=document.createElement('b');name.textContent=p.name;points.textContent=p.points+' оч.';item.append((i+1)+'. ',name,points);scores.append(item);});
}
function updateClock(){
 if(!clock?.duration)return;
 const sec=clockSeconds(clock,connected?Date.now()-receivedAt:0),timer=stage.querySelector('[data-timer]'),bar=stage.querySelector('[data-timer-bar]');
 if(timer)timer.textContent=String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
 if(bar)bar.style.width=Math.max(0,Math.min(100,sec/clock.duration*100))+'%';
}
function receive(m){
 if(m.kind==='clock'){if(current?.roundId!==m.roundId)return;clock=m.clock;receivedAt=Date.now();connected=true;updateClock();return;}
 if(typeof m.html!=='string'||typeof m.roundId!=='string'||!m.clock)return;
 const prior=current;if(prior?.roundId===m.roundId&&!Object.hasOwn(m,'frame'))m={...m,frame:prior.frame};current=m;clock=m.clock;receivedAt=Date.now();connected=true;
 round.textContent='Раунд '+m.roundNumber;setBanner('');
 if(prior?.roundId!==m.roundId||lastHTML!==m.html){
  lastHTML=m.html;stage.replaceChildren(safeMarkup(m.html));
  setFrame(m.frame,m.roundId,stage.querySelector('#pano-slot'));
 }else if(!imageNode&&m.frame?.urls?.length)setFrame(m.frame,m.roundId,stage.querySelector('#pano-slot'));
 renderScores(m.scores);updateClock();
}
if(!room){
 showWaiting('Ссылка OBS не настроена');
 stage.querySelector('.game-meta').textContent='Откройте ЧатКвест → Экран для OBS → Создать ссылку. Вставьте новую ссылку в источник «Браузер».';
}else{
 const reader=createObsReceiver(room,{onData:receive,onStatus:({connected:isConnected,message})=>{
  if(!isConnected&&connected&&clock){clock={...clock,milliseconds:clockSeconds(clock,Date.now()-receivedAt)*1000,running:false};}
  connected=isConnected;
  if(isConnected)setBanner('');else showWaiting(message||'Ожидаем студию…');
 }});
 addEventListener('pagehide',()=>reader.stop());setInterval(updateClock,200);
}
