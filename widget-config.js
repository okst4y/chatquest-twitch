import {normalizeChannel} from './twitch.js';
import {DEFAULT_LEVELS,initialState,normalizeAutomation,validateLevel,getLevel,randomRound} from './engine.js?v=1.4.0';
export const WIDGET_MODES=['letters','year','semantic','mixed'];
const bounded=(n,d,min,max)=>Math.round(Math.max(min,Math.min(max,Number(n)||d)));
const modeOf=m=>WIDGET_MODES.includes(m)?m:'letters';
const builtin=new Set(DEFAULT_LEVELS.map(l=>l.id));
const customAllowed=l=>l&&!builtin.has(l.id)&&!l.generated&&!['commons','kartaview'].includes(l.provider)&&l.media!=='pano'&&(l.mode!=='year'||/^https:\/\//.test(l.image));
const MAX_FRAGMENT=16000;
function customForWidget(levels){
 const accepted=[];let skipped=0;
 for(const raw of levels||[]){
  if(builtin.has(raw.id)||raw.generated||['commons','kartaview'].includes(raw.provider))continue;
  if(!customAllowed(raw)){skipped++;continue;}
  try{
   const l=validateLevel(raw);
   const next=[...accepted,l];
   if(encodeURIComponent(JSON.stringify(next)).length>MAX_FRAGMENT){skipped++;continue;}
   accepted.push(l);
  }catch{skipped++;}
 }
 return {accepted,skipped};
}
export function widgetLink(s,base,mode=s.settings.obsMode||'current'){
 const channel=normalizeChannel(s.channel);if(!channel)return null;
 const chosen=modeOf(mode==='current'?getLevel(s)?.mode:mode);
 const url=new URL('widget.html',base);
 url.search=new URLSearchParams({channel,mode:chosen,hint:String(bounded(s.settings.hintInterval,15,5,120)),delay:String(bounded(s.settings.delay,5,2,60)),hints:s.settings.autoHints===false?'0':'1',words:s.settings.randomWords===false?'0':'1',livephotos:s.settings.livePhotos===false?'0':'1'});
 const {accepted,skipped}=customForWidget(s.levels);
 if(accepted.length)url.hash=new URLSearchParams({levels:JSON.stringify(accepted)}).toString();
 return {url:url.href,skipped};
}
export function parseWidget(href){
 const u=new URL(href),q=u.searchParams,channel=normalizeChannel(q.get('channel'));
 const mode=modeOf(q.get('mode'));
 const settings={autoStart:true,autoNext:true,autoHints:q.get('hints')!=='0',randomWords:q.get('words')!=='0',livePhotos:q.get('livephotos')!=='0',hintInterval:bounded(q.get('hint'),15,5,120),delay:bounded(q.get('delay'),5,2,60),twitchEnabled:!!channel,sound:false};
 let levels=[];
 if(u.hash.length<=MAX_FRAGMENT+2000){try{
  const raw=JSON.parse(new URLSearchParams(u.hash.slice(1)).get('levels')||'[]');
  if(Array.isArray(raw))levels=customForWidget(raw.slice(0,200)).accepted;
 }catch{}}
 return {channel,mode,settings,levels,preview:q.get('preview')==='1'};
}
export function widgetStorageKey(config){
 // Fingerprint separates channels, modes and rules. Preview never overwrites OBS.
 const data=JSON.stringify(config);let h=2166136261;
 for(const c of data){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}
 return 'chatquest-widget-v2-'+(h>>>0).toString(36);
}
export function widgetState(config,saved=null,random=Math.random){
 let state;
 if(saved?.version===1&&saved.channel===config.channel&&Array.isArray(saved.levels)&&saved.round&&getLevel(saved)&&saved.settings){
  state=normalizeAutomation(saved);
  // A reload resumes the quiz; never persist a manually paused studio state.
  if(state.round.status==='paused')state.round.connectionPaused=true;
 }else{
  state=initialState();
  const ids=new Set(state.levels.map(l=>l.id));state.levels.push(...config.levels.filter(l=>!ids.has(l.id)));
  const mode=config.mode==='mixed'?['letters','year','semantic'][Math.floor(random()*3)]:config.mode;
  state.settings={...state.settings,...config.settings};
  randomRound(state,mode,random);
 }
 state.channel=config.channel;
 state.settings={...state.settings,...config.settings,widgetMode:config.mode};
 state.messages=[];return state;
}
