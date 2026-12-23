import {STREET_PACK,migrateStreetPack} from './street-pack.js?v=1.4.0';
import {pickWord,wordLevel,bankSimilarity} from './word-bank.js?v=1.4.0';
export const MODES = {
 letters:{title:"Буквотрон",short:"Угадай слово",desc:"Буквы или слово целиком",icon:"letters",color:"purple"},
 year:{title:"Хронотрон",short:"Угадай год",desc:"Год уличной панорамы или фото",icon:"camera",color:"amber"},
 semantic:{title:"Смыслотрон",short:"По смыслу",desc:"Найди слово по ассоциациям",icon:"brain",color:"cyan"}
};
export const DEFAULT_LEVELS = [
 {id:"l1",mode:"letters",title:"Бытовая техника",answer:"телевизор",hint:"У этого устройства есть экран и пульт.",initial:"ер",duration:0,points:100,letterPoints:10},
 {id:"l2",mode:"letters",title:"Космос",answer:"космонавт",hint:"Профессия человека, отправляющегося за пределы Земли.",initial:"",duration:0,points:100,letterPoints:10},
 {id:"l3",mode:"letters",title:"Животные",answer:"хамелеон",hint:"Может менять окраску.",initial:"",duration:0,points:100,letterPoints:10},
 ...STREET_PACK,
 {id:"s1",mode:"semantic",title:"Скрытое слово",answer:"океан",hint:"Связано с природой.",related:"море:98\nвода:92\nволна:88\nглубина:82\nрыба:73\nпляж:62\nрека:58\nозеро:50\nдождь:35\nлес:14\nмашина:3",duration:0,points:100},
 {id:"s2",mode:"semantic",title:"Скрытое слово",answer:"книга",hint:"Хранит истории и знания.",related:"чтение:97\nлитература:95\nроман:90\nстраница:88\nбиблиотека:85\nписатель:80\nтетрадь:61\nбумага:52\nгазета:40\nтелефон:12",duration:0,points:100}
];
export const norm = s => String(s??"").normalize("NFKC").toLowerCase().replace(/ё/g,"е").trim().replace(/\s+/g," ");
export const letter = c => /^\p{L}$/u.test(c);
export const getLevel=s=>s.levels.find(l=>l.id===s.round.levelId);
export const newId=()=>globalThis.crypto?.randomUUID?.()??Math.random().toString(36).slice(2);
export function createRound(level,now=Date.now()){
 return {id:newId(),levelId:level.id,status:"ready",revealed:[...new Set([...norm(level.initial)].filter(x=>letter(x)&&norm(level.answer).includes(x)))],wrong:[],attempts:0,players:[],guesses:[],yearGuesses:[],hint:false,winner:"",reason:"",remaining:level.duration||0,deadline:null,created:now,lastProgressAt:null,pausedAt:null,connectionPaused:false,autoPending:false,autoHintCount:0,commandHintCount:0,lastCommandHintAt:null,revealedPositions:[]};
}
export function initialState(){
 const levels=structuredClone(DEFAULT_LEVELS);return {version:1,streetPackVersion:2,levels,round:createRound(levels[0]),scores:[],messages:[],completed:0,channel:"",settings:{sound:true,randomWords:true,livePhotos:true,autoStart:true,autoNext:true,autoHints:true,hintInterval:15,delay:5,automationVersion:1,twitchEnabled:false}};
}
export function begin(s,now=Date.now()){
 const r=s.round,l=getLevel(s);if(!l||r.status!=="ready")return false;r.status="active";r.lastProgressAt=now;r.pausedAt=null;r.connectionPaused=false;r.autoPending=false;r.deadline=l.duration?now+l.duration*1000:null;return true;
}
export function seconds(s,now=Date.now()){const r=s.round;return r.deadline?Math.max(0,Math.ceil((r.deadline-now)/1000)):r.remaining;}
export function pause(s,now=Date.now()){
 const r=s.round;
 if(r.status==="active"){r.remaining=seconds(s,now);r.deadline=null;r.status="paused";r.pausedAt=now;return true;}
 if(r.status==="paused"){r.status="active";r.deadline=getLevel(s).duration?now+r.remaining*1000:null;
  if(Number.isFinite(r.lastProgressAt)&&Number.isFinite(r.pausedAt))r.lastProgressAt+=Math.max(0,now-r.pausedAt);else r.lastProgressAt=now;
  r.pausedAt=null;r.connectionPaused=false;return true;}
 return false;
}
export function normalizeAutomation(s,now=Date.now()){
 migrateStreetPack(s,createRound);
 const settings=s.settings??(s.settings={});
 if(settings.automationVersion!==1){settings.autoStart=true;settings.autoNext=true;settings.autoHints=true;settings.hintInterval=15;settings.automationVersion=1;settings.twitchEnabled=Boolean(s.channel);}
 settings.randomWords=settings.randomWords!==false;settings.livePhotos=settings.livePhotos!==false;settings.autoStart=settings.autoStart!==false;settings.autoNext=settings.autoNext!==false;settings.autoHints=settings.autoHints!==false;
 settings.hintInterval=Math.max(5,Math.min(120,Number(settings.hintInterval)||15));
 settings.delay=Math.max(2,Math.min(60,Number(settings.delay)||5));
 const r=s.round;
 if(!Number.isFinite(r.lastProgressAt)&&r.status==='active')r.lastProgressAt=now;
 r.revealedPositions=Array.isArray(r.revealedPositions)?r.revealedPositions:[];
 r.autoHintCount=Number(r.autoHintCount)||0;
 r.commandHintCount=Number(r.commandHintCount)||0;
 if(!Number.isFinite(r.lastCommandHintAt))r.lastCommandHintAt=null;
 return s;
}
export function autoStartRound(s,ready,now=Date.now()){
 if(!ready)return false;
 const r=s.round;
 if(r.status==='ready'&&(s.settings.autoStart||r.autoPending))return begin(s,now);
 if(r.status==='paused'&&r.connectionPaused)return pause(s,now);
 return false;
}
export const CHAT_HINT_COOLDOWN=10000;
function revealHint(s,{finishIfExhausted=false}={}){
 const r=s.round,l=getLevel(s);
 if(!l)return false;
 if(l.mode==='letters'){
  const hidden=[...new Set([...norm(l.answer)].filter(c=>letter(c)&&!r.revealed.includes(c)))];
  if(hidden.length<=1){if(finishIfExhausted){endRound(s,'no-answer');return true;}return false;}
  r.revealed.push(hidden[0]);
 }else if(l.mode==='year'){
  const open=r.revealedPositions??(r.revealedPositions=[]);
  const position=[3,1,0].find(i=>!open.includes(i));
  if(position===undefined)return false;
  open.push(position);
 }else if(l.mode==='semantic'){
  const open=r.revealedPositions??(r.revealedPositions=[]);
  const hidden=[...l.answer].map((c,i)=>letter(c)&&!open.includes(i)?i:-1).filter(i=>i>=0);
  if(hidden.length<=1){if(finishIfExhausted){endRound(s,'no-answer');return true;}return false;}
  open.push(hidden[0]);
 }else return false;
 return true;
}
export function idleHint(s,now=Date.now()){
 const r=s.round,l=getLevel(s);
 if(!l||r.status!=='active'||!s.settings.autoHints)return false;
 if(r.deadline&&now>=r.deadline)return false;
 if(!Number.isFinite(r.lastProgressAt)){r.lastProgressAt=now;return false;}
 if(now-r.lastProgressAt<s.settings.hintInterval*1000)return false;
 r.lastProgressAt=now;
 if(!revealHint(s,{finishIfExhausted:true}))return false;
 if(r.status==='active')r.autoHintCount=(r.autoHintCount||0)+1;
 return true;
}
export function chatHint(s,now=Date.now()){
 const r=s.round;
 if(r.status!=='active'||r.deadline&&now>=r.deadline)return {kind:'idle',label:'Раунд не запущен'};
 if(Number.isFinite(r.lastCommandHintAt)&&now-r.lastCommandHintAt<CHAT_HINT_COOLDOWN){
  return {kind:'repeat',label:'Подсказка через '+Math.ceil((CHAT_HINT_COOLDOWN-now+r.lastCommandHintAt)/1000)+' сек.'};
 }
 if(!revealHint(s))return {kind:'ignore',label:'Больше подсказок нет — угадайте ответ'};
 r.lastCommandHintAt=now;r.lastProgressAt=now;r.commandHintCount=(r.commandHintCount||0)+1;
 return {kind:'good',label:'Подсказка открыта'};
}
export function positionMask(level,round){
 const open=round.revealedPositions||[];
 return [...level.answer].map((c,i)=>open.includes(i)||!(level.mode==='year'?/\d/.test(c):letter(c))?c:'_');
}
export function score(s,name,amount){if(amount<=0)return;const key=norm(name);let p=s.scores.find(x=>x.key===key);if(!p){p={key,name,points:0,wins:0};s.scores.push(p);}p.points+=amount;}
export function yearPoints(l,g){return Math.max(0,Number(l.points)-Math.abs(Number(l.answer)-g)*Number(l.penalty??5));}
export function endRound(s,reason="revealed",winner=""){
 const r=s.round,l=getLevel(s);if(r.status==="finished"||!l)return false;
 r.remaining=seconds(s);r.status="finished";r.deadline=null;r.reason=reason;
 if(l.mode==="year"){r.yearGuesses.forEach(g=>{g.error=Math.abs(Number(l.answer)-g.year);g.points=yearPoints(l,g.year);score(s,g.name,g.points)});r.yearGuesses.sort((a,b)=>a.error-b.error||a.time-b.time); winner=r.yearGuesses[0]?.points>0?r.yearGuesses[0].name:"";}
 r.finishedAt=Date.now();r.winner=winner;if(winner){const p=s.scores.find(x=>x.key===norm(winner));if(p)p.wins++;}
 s.completed++;return true;
}
const defaultIds=new Set(DEFAULT_LEVELS.map(l=>l.id));
export function pickUnseen(choices,history=[],random=Math.random){
 if(!choices.length)return null;
 const used=new Set(history),fresh=choices.filter(l=>!used.has(l.id)),withoutLast=choices.filter(l=>l.id!==history.at(-1)),pool=fresh.length?fresh:withoutLast.length?withoutLast:choices;
 const level=pool[Math.min(pool.length-1,Math.floor(random()*pool.length))];
 return {level,history:[...(fresh.length?history:[]),level.id]};
}
export function randomRound(s,mode=getLevel(s)?.mode,random=Math.random){
 if(!MODES[mode])return false;
 const current=getLevel(s);
 if(mode!=='year'&&s.settings.randomWords!==false){
  const custom=s.levels.filter(l=>l.mode===mode&&!l.generated&&!defaultIds.has(l.id)&&l.id!==current?.id);
  if(custom.length&&random()<0.15){s.round=createRound(custom[Math.floor(random()*custom.length)]);return true;}
  s.wordHistory??={};
  let history=s.wordHistory[mode]||[];
  if(current?.mode===mode&&!history.includes(current.answer))history=[...history,current.answer];
  const result=pickWord(history,random);
  s.wordHistory[mode]=result.history;
  const level=wordLevel(result.entry,mode),index=s.levels.findIndex(l=>l.id===level.id);
  if(index<0)s.levels.push(level);else s.levels[index]=level;
  s.round=createRound(level);return true;
 }
 const candidates=s.levels.filter(l=>l.mode===mode&&!l.generated&&l.provider!=='kartaview'&&(!s.settings.widgetMode||l.media!=='pano'));
 if(!candidates.length)return false;
 s.roundHistory??={};
 const history=s.roundHistory[mode]||[];
 const result=pickUnseen(candidates,current?.mode===mode&&!history.includes(current.id)?[...history,current.id]:history,random);
 s.roundHistory[mode]=result.history;s.round=createRound(result.level);return true;
}
export function next(s,id){
 if(!id)return randomRound(s);
 const l=s.levels.find(l=>l.id===id);if(!l)return false;s.round=createRound(l);return true;
}
export function relatedMap(l){const m=new Map();for(const line of String(l.related??"").split(/[\n;]/)){const i=line.lastIndexOf(":");if(i<1)continue;const word=norm(line.slice(0,i));const value=Number(line.slice(i+1));if(word&&Number.isFinite(value))m.set(word,Math.max(0,Math.min(99,Math.round(value))));}return m;}
export function guess(s,name,text,now=Date.now()){
 const l=getLevel(s),r=s.round,g=norm(text),answer=norm(l?.answer);name=String(name||"Зритель").slice(0,40);
 if(!l||r.status!=="active")return {kind:"idle",label:"Раунд не запущен"};
 if(r.deadline&&now>=r.deadline){endRound(s,"timeout");return {kind:"idle",label:"Время вышло"};}
 if(!g||g.length>140)return {kind:"ignore",label:""};
 if(g==="!подсказка")return chatHint(s,now);
 const track=()=>{r.attempts++;if(!r.players.includes(norm(name)))r.players.push(norm(name));};
 if(l.mode==="year"){
  if(!/^\d{4}$/.test(g)||Number(g)<1800||Number(g)>new Date().getFullYear())return {kind:"ignore",label:"Напиши год из 4 цифр"};
  if(r.yearGuesses.some(x=>x.key===norm(name)))return {kind:"repeat",label:"Ответ уже принят"};
  track();r.lastProgressAt=now;r.yearGuesses.push({key:norm(name),name,year:Number(g),time:now});return {kind:"accepted",label:"Год принят"};
 }
 if(l.mode==="letters"){
  if(g===answer){track();score(s,name,l.points);endRound(s,"solved",name);return {kind:"win",label:"Слово угадано",points:l.points};}
  if(letter(g)){
   if(r.revealed.includes(g)||r.wrong.includes(g))return {kind:"repeat",label:"Буква уже называлась"};
   track();if(answer.includes(g)){r.lastProgressAt=now;r.revealed.push(g);score(s,name,l.letterPoints);if([...answer].filter(letter).every(c=>r.revealed.includes(c))){score(s,name,l.points);endRound(s,"solved",name);return {kind:"win",label:"Все буквы открыты",points:l.points+l.letterPoints};}return {kind:"good",label:"Буква открыта",points:l.letterPoints};}r.wrong.push(g);return {kind:"bad",label:"Нет такой буквы"};
  }
  if(!/^[\p{L}\s-]+$/u.test(g))return {kind:"ignore",label:"Напиши букву или слово"};
  track();return {kind:"bad",label:"Не то слово"};
 }
 if(l.mode==="semantic"){
  if(!/^[\p{L}\s-]+$/u.test(g))return {kind:"ignore",label:"Напиши слово"};
  if(g===answer){track();score(s,name,l.points);r.guesses.unshift({word:g,name,value:100});endRound(s,"solved",name);return {kind:"win",label:"Слово угадано",points:l.points};}
  if(r.guesses.some(x=>x.word===g))return {kind:"repeat",label:"Уже предлагали"};
  const value=relatedMap(l).get(g)??bankSimilarity(l,g);if(value===undefined)return {kind:"unknown",label:"Нет в словаре уровня"};
  track();if(!r.guesses.length||value>Math.max(...r.guesses.map(x=>x.value)))r.lastProgressAt=now;r.guesses.unshift({word:g,name,value});return {kind:value>=75?"good":"bad",label:"Близость "+value+"%"};
 }
 return {kind:"ignore",label:""};
}
export function validateLevel(raw){
 const mode=raw.mode;if(!MODES[mode])throw Error("Неизвестный тип уровня");
 const title=String(raw.title??"").trim(),answer=norm(raw.answer);if(!title||title.length>100)throw Error("Укажите название (до 100 символов)");
 if(mode==="year"){if(!/^\d{4}$/.test(answer)||Number(answer)<1800||Number(answer)>new Date().getFullYear())throw Error("Введите год от 1800 до текущего года");}
 else if(!/^[\p{L}\s-]+$/u.test(answer)||answer.length>40||!/[\p{L}]/u.test(answer))throw Error("Введите слово или фразу до 40 букв");
 const numeric=(key,d,min,max)=>{const v=raw[key]===""||raw[key]===undefined?d:Number(raw[key]);if(!Number.isInteger(v)||v<min||v>max)throw Error("Проверьте числовые настройки");return v;};
 const level={id:String(raw.id||newId()).slice(0,100),mode,title,answer,hint:String(raw.hint??"").slice(0,300),duration:numeric("duration",mode==="year"?45:0,mode==="year"?10:0,600),points:numeric("points",100,1,10000)};
 if(mode==="letters"){level.initial=norm(raw.initial).slice(0,40);level.letterPoints=numeric("letterPoints",10,0,1000);if([...answer].filter(letter).every(c=>level.initial.includes(c)))throw Error("Не открывайте сразу все буквы");}
 if(mode==="year"){
 level.penalty=numeric("penalty",5,0,10000);
 level.media=raw.media==="pano"?"pano":"photo";
 if(level.media==="pano"){
  level.pano=String(raw.pano??"").trim();
  if(!/^[A-Za-z0-9_~-]{8,300}$/.test(level.pano))throw Error("Укажите ID конкретной панорамы Google");
  level.heading=numeric("heading",0,0,359);level.pitch=numeric("pitch",0,-90,90);level.fov=numeric("fov",90,10,120);
 }else{
  level.image=String(raw.image??"").trim();
  if(!/^(https:\/\/[^\s]+|data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+)$/i.test(level.image)||level.image.length>1800000)throw Error("Загрузите фотографию или вставьте HTTPS-ссылку на изображение");
 }
 level.caption=String(raw.caption??"").slice(0,400);
 if(raw.provider==="commons"&&raw.image===level.image){level.provider="commons";level.credit=String(raw.credit??"").slice(0,200);level.license=/^https:\/\/creativecommons\.org\//.test(raw.license??"")?String(raw.license):"";level.imageAlternatives=Array.isArray(raw.imageAlternatives)?raw.imageAlternatives.filter(u=>typeof u==="string"&&/^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(u)).slice(0,3):[];}
 level.source=/^https:\/\//.test(raw.source??"")?String(raw.source).slice(0,1000):"";
}
 if(mode==="semantic"){level.related=String(raw.related??"").slice(0,30000);if(!relatedMap(level).size)throw Error("Добавьте слова с оценками близости, например: море:90");}
 return level;
}

export function streetViewImageUrl(level,key){
 if(!key)throw Error("Добавьте ключ Google Maps в настройках.");
 const url=new URL("https://maps.googleapis.com/maps/api/streetview");
 url.search=new URLSearchParams({size:"640x360",pano:level.pano,heading:String(level.heading??0),pitch:String(level.pitch??0),fov:String(level.fov??90),return_error_code:"true",key:String(key)}).toString();
 return url.href;
}
