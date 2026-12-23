// Public Wikimedia Commons Action API, no API key.
// Only dated landscape-oriented street photographs with a reusable licence.
const API='https://commons.wikimedia.org/w/api.php';
const CATEGORIES=['Street scenes in the 2010s','Street scenes in the 2000s','Street photography in the 2000s','Street scenes in China in the 2010s','Street scenes in France in the 2010s','Street scenes in Russia in the 2010s','Street photography in Amsterdam in the 2010s'];
export const COMMONS_LIVE_ID='commons-live-random';
const plain=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const photoURL=s=>{try{const u=new URL(s);return u.protocol==='https:'&&['upload.wikimedia.org','thumb.wikimedia.org'].includes(u.hostname)&&!u.username&&!u.password?u.href:''}catch{return ''}};
export function normalizeCommons(page){
 const i=page?.imageinfo?.[0],meta=i?.extmetadata;
 if(!i||!meta||i.mime!=='image/jpeg'||!page.pageid||Number(i.width)<800||Number(i.height)<500||i.width/i.height<.8||i.width/i.height>2.2)return null;
 const date=plain(meta.DateTimeOriginal?.value);
 const parsed=/^(\d{4})[-:](\d{2})[-:](\d{2})(?:[T\s]|$)/.exec(date);
 if(!parsed||+parsed[1]<1900||+parsed[1]>new Date().getFullYear()||+parsed[2]<1||+parsed[2]>12||+parsed[3]<1||+parsed[3]>31)return null;
 const licence=plain(meta.LicenseShortName?.value),licenceURL=plain(meta.LicenseUrl?.value).replace(/^http:/,'https:');
 if(!/^CC BY(?:-SA)? [1-4]\.0$|^CC0 1\.0$/.test(licence)||!/^https:\/\/creativecommons\.org\/(?:licenses\/(?:by|by-sa)\/[1-4]\.0|publicdomain\/zero\/1\.0)\/?$/.test(licenceURL))return null;
 const author=plain(meta.Artist?.value).slice(0,200);
 if(!author||/unknown|anonymous|неизвест/i.test(author))return null;
 const urls=[...new Set([photoURL(i.thumburl),photoURL(i.url)].filter(Boolean))];
 if(!urls.length)return null;
 const title=String(page.title||'').replace(/^File:/,'');
 if(!title||/graphic|diagram|map of|logo|drawing|painting|portrait|protest|riot|violence|corpse|war victim|nude|weapon|flag of/i.test(title))return null;
 return {id:COMMONS_LIVE_ID,mode:'year',media:'photo',provider:'commons',generated:true,photoId:'commons:'+page.pageid,title:'Случайная улица Wikimedia',answer:parsed[1],image:urls[0],imageAlternatives:urls.slice(1),credit:author+' · '+licence,license:licenceURL,caption:title.slice(0,200),source:'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(title.replace(/ /g,'_')),hint:'',duration:45,points:100,penalty:5};
}
export async function randomCommons({exclude=[],fetcher=globalThis.fetch,loadImage,random=Math.random,signal}={}){
 const categories=[...CATEGORIES].sort(()=>random()-.5).slice(0,2);
 for(const category of categories){
  if(signal?.aborted)throw Error('Поиск кадров остановлен');
  const url=new URL(API);
  url.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',origin:'*',generator:'categorymembers',gcmtitle:'Category:'+category,gcmnamespace:'6',gcmtype:'file',gcmlimit:'30',prop:'imageinfo',iiprop:'url|size|mime|extmetadata',iiurlwidth:'960',iiextmetadatafilter:'DateTimeOriginal|LicenseShortName|LicenseUrl|Artist'});
  try{
   const res=await fetcher(url.href,{signal,credentials:'omit'});
   if(res.status===429)throw Object.assign(Error('Wikimedia: лимит запросов'),{rateLimit:true});
   if(!res.ok)continue;
   const data=await res.json();
   const candidates=(data.query?.pages||[]).map(normalizeCommons).filter(l=>l&&!exclude.includes(l.photoId)).sort(()=>random()-.5).slice(0,4);
   for(const l of candidates){if(signal?.aborted)break;try{if(loadImage)await loadImage(l.image);return l;}catch{}}
  }catch(e){if(e.rateLimit)throw e;}
 }
 throw Error('Нет подходящего кадра Wikimedia.');
}
