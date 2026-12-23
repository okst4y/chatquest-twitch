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
