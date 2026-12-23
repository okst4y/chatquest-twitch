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
  const s=initialState();next(s,'y1');begin(s,100000);
  assert.equal(guess(s,'x','1969',100001).kind,'accepted');
  assert.equal(guess(s,'X','1970',100002).kind,'repeat');
  assert.equal(guess(s,'y','1974',100003).kind,'accepted');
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
  const s=initialState();next(s,'y1');begin(s,100000);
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
