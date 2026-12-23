// Public KartaView v2 API. No API key, account or proxy.
const API='https://api.kartaview.org/2.0/photo/';
export const KARTA_ID='kartaview-random';
export const KARTA_CREDIT='Grab и участники KartaView · CC BY-SA 4.0';
export const KARTA_LICENSE='https://creativecommons.org/licenses/by-sa/4.0/';
const LOCATIONS=[
 ['Лондон',[51.5074,-0.1278]],['Берлин',[52.52,13.405]],['Париж',[48.8566,2.3522]],
 ['Хельсинки',[60.1699,24.9384]],['Прага',[50.0755,14.4378]],['Нью-Йорк',[40.758,-73.9855]],
 ['Сиэтл',[47.6097,-122.3331]],['Мехико',[19.4326,-99.1332]],['Сан-Паулу',[-23.5505,-46.6333]],
 ['Джакарта',[-6.1939,106.8494]],['Бангкок',[13.7563,100.5018]],['Токио',[35.6762,139.6503]],
 ['Сидней',[-33.8688,151.2093]],['Куала-Лумпур',[3.139,101.6869]],['Сингапур',[1.3521,103.8198]]
];
function shuffle(list,random){const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function imageUrl(value){
 if(typeof value!=='string')return '';
 try{const u=new URL(value.replace('[[sizeprefix]]','proc').replace('{{sizeprefix}}','proc'));if(u.protocol==='http:')u.protocol='https:';
 if(u.protocol!=='https:'||u.username||u.password||!/(^|\.)(openstreetcam\.org|kartaview\.org)$/i.test(u.hostname))return '';
 return u.href;}catch{return '';}
}
function isFlat(p){
 return !(Number(p.fieldOfView)>=300||/sphere|equirect|fisheye/i.test(String(p.projection??''))||/sphere|equirect|fisheye/i.test(String(p.imagePartProjection??''))||Number(p.width)>0&&Number(p.height)>0&&Number(p.width)/Number(p.height)>2.1);
}
export function normalizePhoto(photo,city=''){
 if(!photo||!/^\d+$/.test(String(photo.id??''))||!isFlat(photo))return null;
 if(photo.autoImgProcessingStatus&&String(photo.autoImgProcessingStatus).toUpperCase()!=='FINISHED')return null;
 if(photo.visibility&&String(photo.visibility).toLowerCase()!=='public')return null;
 if(photo.status&&!/^(active|public|finished)$/i.test(String(photo.status)))return null;
 const date=String(photo.shotDate??'');
 // Use capture date only, never upload date or filenames.
 const year=/^(\d{4})-\d{2}-\d{2}/.exec(date)?.[1];
 if(!year||Number(year)<2000||Number(year)>new Date().getFullYear())return null;
 const images=[photo.imageProcUrl,photo.fileurlProc,photo.imageLthUrl,photo.fileurlLTh,photo.imageThUrl,photo.fileurlTh,photo.fileurl,photo.fileUrl].map(imageUrl).filter(Boolean);
 if(!images.length)return null;
 const lat=photo.lat==null?NaN:Number(photo.lat),lng=photo.lng==null?NaN:Number(photo.lng);
 const coords=Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180?lat.toFixed(5)+', '+lng.toFixed(5):'';
 return {photoId:String(photo.id),year,images:[...new Set(images)],caption:[city?'Район: '+city:'',coords?'Координаты: '+coords:'',KARTA_CREDIT].filter(Boolean).join(' · '),source:API+photo.id};
}
export function makeStreetLevel(photo,image){
 return {id:KARTA_ID,mode:'year',media:'photo',provider:'kartaview',photoId:photo.photoId,title:'Случайная улица KartaView',answer:photo.year,image,caption:photo.caption,source:photo.source,hint:'',duration:45,points:100,penalty:5};
}
async function request(url,fetcher,signal){
 const timeout=AbortSignal.timeout(5000);
 const response=await fetcher(url,{signal:signal&&typeof AbortSignal.any==='function'?AbortSignal.any([signal,timeout]):timeout,credentials:'omit'});
 if(response.status===429)throw Object.assign(Error('Лимит KartaView исчерпан. Попробуйте позже.'),{rateLimit:true});
 if(!response.ok)throw Error('KartaView: HTTP '+response.status);
 const json=await response.json();
 if(json.status?.httpCode>=400)throw Error('KartaView: '+json.status.httpCode);
 return json.result?.data;
}
export async function randomStreet({exclude=[],fetcher=globalThis.fetch,loadImage,random=Math.random,signal}={}){
 const alive=()=>{if(signal?.aborted)throw Error('KartaView не успел загрузить кадр.');};
 const excluded=new Set(exclude.map(String));
 let hadResponse=false;
 const locations=shuffle(LOCATIONS,random).slice(0,3);
 // A documented, densely covered location is a last-resort search, not a synthetic photo.
 if(!locations.some(l=>l[0]==='Джакарта'))locations.push(LOCATIONS.find(l=>l[0]==='Джакарта'));
 for(const [city,[lat,lng]] of locations){
  alive();
  let list;
  try{
   const url=new URL(API);
   url.search=new URLSearchParams({lat:String(lat),lng:String(lng),zoomLevel:'15',join:'sequence',orderBy:'id',orderDirection:city==='Джакарта'?'desc':random()<.5?'asc':'desc'});
   list=await request(url.href,fetcher,signal);hadResponse=true;
  }catch(e){if(e.rateLimit)throw e;continue;}
  if(!Array.isArray(list))continue;
  const candidates=shuffle(list.filter(p=>p&&/^\d+$/.test(String(p.id??''))&&!excluded.has(String(p.id))&&isFlat(p)),random).slice(0,3);
  for(const candidate of candidates){
   alive();
   let photo=normalizePhoto(candidate,city);
   if(!photo){
    try{
     const detail=await request(API+candidate.id,fetcher,signal);
     photo=normalizePhoto(Array.isArray(detail)?detail[0]:detail,city);
    }catch(e){if(e.rateLimit)throw e;}
   }
   if(!photo)continue;
   for(const image of photo.images.slice(0,4)){
    alive();
    try{if(loadImage)await loadImage(image);alive();return makeStreetLevel(photo,image);}catch{}
   }
  }
 }
 throw Error(hadResponse?'Не найден доступный уличный кадр с датой. Попробуйте ещё раз.':'KartaView не отвечает или браузер блокирует запрос. Попробуйте позже.');
}
