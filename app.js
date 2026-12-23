import {MODES,DEFAULT_LEVELS,norm,letter,getLevel,initialState,createRound,begin,seconds,pause,endRound,next,guess,validateLevel,newId,streetViewImageUrl,normalizeAutomation,idleHint,positionMask,autoStartRound,randomRound,pickUnseen} from './engine.js?v=1.4.1';
import {KARTA_ID,KARTA_CREDIT,KARTA_LICENSE,randomStreet} from './kartaview.js';
import {randomCommons} from './commons-street.js?v=1.4.0';
import {createTwitchReader,normalizeChannel} from './twitch.js';
import {widgetLink,parseWidget,widgetStorageKey,widgetState} from './widget-config.js?v=1.4.1';
import {WORD_BANK} from './word-bank.js?v=1.4.0';
const $=s=>document.querySelector(s), root=$('#app'),modal=$('#modal');
const overlay=location.pathname.endsWith('/widget.html')||new URLSearchParams(location.search).has('overlay');
const widget=overlay?parseWidget(location.href):null;
const KEY=overlay?widgetStorageKey(widget):'chatquest-state-v1', MAPKEY='chatquest-map-key';
const read=()=>{let saved=null;try{saved=JSON.parse(localStorage.getItem(KEY));}catch{}
 if(overlay)return widgetState(widget,saved);
 if(saved?.version===1&&saved.levels?.length&&getLevel(saved))return normalizeAutomation(saved);
 const state=initialState();randomRound(state,'letters');return state;
};
let s=read(),view='game',filter='all',connection='offline',connectMessage='',mapPromise=null,mapLoadedKey='',panoRound='',panoReady=false,toastTimer,autoTimer;
let streetLoading=false,streetError='',streetAutoAttempt='',recentStreet=[];
const isKarta=l=>l?.provider==='kartaview';
const isArchive=l=>l?.provider==='commons';
const failedPhotos=new Set();
const needsFrame=l=>l?.mode==='year';
const canPlay=()=>connection==='connected'&&!streetLoading&&(!needsFrame(getLevel(s))||panoReady);
let showGameAfterConnect=false,chatUpdateTimer=null;
let editorImage='',editorDraft=null,storageWarning=false;
let livePhotoCount=0;
const icons={letters:'Аа',year:'◉',semantic:'≈',game:'▷',levels:'▤',settings:'⚙',obs:'▣',trophy:'♜',chat:'▱',users:'♟'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(label,action,cls='',disabled=false,extra='')=>'<button type="button" class="btn '+cls+'" data-action="'+action+'" '+(disabled?'disabled ':'')+extra+'>'+label+'</button>';
const modeIcon=m=>'<span class="mode-mark '+MODES[m].color+'">'+icons[m]+'</span>';
const formatTime=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const sortedScores=()=>[...s.scores].sort((a,b)=>b.points-a.points||b.wins-a.wins||a.name.localeCompare(b.name));
const getMapKey=()=>{if(overlay)return '';try{return localStorage.getItem(MAPKEY)||''}catch{return ''}};
const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(overlay?{...s,messages:[]}:s));storageWarning=false;}catch{if(!storageWarning){storageWarning=true;toast('Хранилище переполнено. Экспортируйте уровни, чтобы не потерять данные.');}}};
function toast(message){const t=$('#toast');t.textContent=message;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3500)}
function update(){persist();if(view==='game'||overlay)render();else{updateStatus();ensureHiddenFrame();}}
function updateStatus(){const el=$('#connect-status');if(el)el.innerHTML=statusHTML();}
function statusHTML(){return '<span class="dot '+(connection==='connected'?'green':['connecting','reconnecting'].includes(connection)?'amber':'')+'"></span> '+(connection==='connected'?'Twitch: '+esc(s.channel):connection==='connecting'?'Подключение…':connection==='reconnecting'?'Переподключение…':'Чат не подключён')}
function brand(){return '<div class="brand"><div class="brand-mark">CQ</div><div class="brand-text"><strong>ЧатКвест</strong><small>Студия викторин</small></div></div>'}
function sidebar(){return '<aside class="sidebar">'+brand()+'<div class="nav-label">Студия</div><nav class="nav">'+[['game','Игровой экран'],['levels','Редактор уровней'],['settings','Настройки']].map(([id,name])=>'<button class="'+(view===id?'active':'')+'" data-action="view" data-id="'+id+'" title="'+name+'"><span class="nav-icon">'+icons[id]+'</span><span class="nav-text">'+name+'</span>'+(id==='levels'?'<span class="nav-count">'+s.levels.filter(l=>!l.generated).length+'</span>':'')+'</button>').join('')+'</nav><div class="nav-label">Игровые режимы</div><nav class="nav modes-nav">'+Object.entries(MODES).map(([m,v])=>'<button data-action="mode" data-id="'+m+'" class="'+(view==='game'&&getLevel(s).mode===m?'active':'')+'"><span class="mode-dot '+v.color+'"></span><span class="nav-text">'+v.title+'</span></button>').join('')+'</nav><div class="side-bottom">'+button('▣ <span>Экран для OBS</span>','overlay','ghost full')+'<p class="sidebar-note">ЧатКвест · v1.4.1</p></div></aside>'}
function topbar(){const names={game:'Игровая студия',levels:'Редактор уровней',settings:'Настройки'};return '<header class="topbar"><div><div class="eyebrow">ЧатКвест / Студия</div><h1>'+names[view]+'</h1></div><div class="top-actions"><div class="status" id="connect-status">'+statusHTML()+'</div>'+button('▣ OBS','overlay','ghost')+button(connection==='connected'?'Twitch подключён':'Подключить Twitch','twitch','primary',connection==='connected')+'</div></header>'}
function stats(){return '<section class="stats">'+[[icons.users,'Участники',s.round.players.length],[icons.chat,'Попытки в раунде',s.round.attempts],[icons.trophy,'Пройдено раундов',s.completed]].map(([i,k,v])=>'<div class="stat"><div class="stat-symbol">'+i+'</div><div><div class="stat-caption">'+k+'</div><div class="stat-num">'+v+'</div></div></div>').join('')+'</section>'}
function stage(){
 const l=getLevel(s),r=s.round,m=MODES[l.mode],finished=r.status==='finished',status={ready:'Ожидание запуска',active:'Игра идёт',paused:'Пауза',finished:'Раунд завершён'}[r.status];
 let content='', note='';
 const clueMask=()=>'<div class="clue-mask" aria-label="Подсказка">'+positionMask(l,r).map(c=>c===' '?'<span class="clue-space"></span>':'<span class="clue-char '+(c==='_'?'clue-hidden':'')+'">'+esc(c==='_'?'—':c.toUpperCase())+'</span>').join('')+'</div>';
 if(l.mode==='letters'){
  const word=[...l.answer].map(c=>c===' '?'<span class="tile space"></span>':!letter(c)?'<span class="tile open">'+esc(c)+'</span>':'<span class="tile '+(finished?'open win':r.revealed.includes(norm(c))?'open':'hidden')+'">'+(finished||r.revealed.includes(norm(c))?esc(c.toUpperCase()):'')+'</span>').join('');
  content='<div class="game-category">Категория: '+esc(l.title)+'</div><h2 class="game-title">Угадайте слово</h2><div class="word">'+word+'</div><div class="game-meta">'+[...l.answer].filter(letter).length+' букв · +'+l.letterPoints+' за букву · +'+l.points+' за слово</div>';
  if(r.wrong.length)content+='<div class="wrong-letters">Неверные буквы: '+r.wrong.map(c=>'<span class="wrong-char">'+esc(c.toUpperCase())+'</span>').join('')+'</div>';
  note='Напишите одну букву или слово целиком в чат';
 }else if(l.mode==='year'){
  const isPano=l.media==='pano',karta=isKarta(l),archive=isArchive(l);
  const media='<div class="photo-frame panorama-frame" id="pano-slot"><div class="pano-message">Загрузка '+(karta?'кадра KartaView':isPano?'кадра Google Street View':'фотографии')+'…</div></div>';
  content='<div class="game-category">'+(karta?'KartaView':isPano?'Google Street View':archive?'Уличный кадр':'Фотография')+'</div><h2 class="game-title">'+(finished?'Правильный год':'В каком году сделан снимок?')+'</h2>'+media+(karta?'<div class="photo-credit karta-credit">'+KARTA_CREDIT+' · <a href="'+KARTA_LICENSE+'" target="_blank" rel="noopener">Лицензия</a></div>':archive?'<div class="photo-credit karta-credit">'+esc(l.credit)+(l.license?' · <a href="'+esc(l.license)+'" target="_blank" rel="noopener">Лицензия</a>':'')+'</div>':'');
  if(finished){content+='<div class="big-answer">'+esc(l.answer)+'</div>'+(l.caption?'<div class="photo-credit">'+esc(l.caption)+(l.source?' · <a target="_blank" rel="noopener" href="'+esc(l.source)+'">Источник</a>':'')+'</div>':'');if(r.yearGuesses.length){content+='<div class="results-list">'+r.yearGuesses.slice(0,5).map((g,i)=>'<div class="year-result"><span>'+(i+1)+'. '+esc(g.name)+'</span><span>'+g.year+' · ±'+g.error+' г.</span><b>+'+g.points+' оч.</b></div>').join('')+'</div>'}}
  else content+=(r.revealedPositions?.length?clueMask():'')+'<div class="game-meta">'+r.yearGuesses.length+' ответов принято · '+l.points+' за точное попадание</div>';
  note='Напишите год из четырёх цифр в чат. Один ответ на человека.';
 }else{
  content='<div class="game-category">Ассоциации</div><h2 class="game-title">'+(finished?'Загаданное слово':'Найдите скрытое слово')+'</h2>';
  if(finished)content+='<div class="big-answer">'+esc(l.answer.toUpperCase())+'</div>';
  if(!finished&&r.revealedPositions?.length)content+=clueMask();
  if(!r.guesses.length&&!finished&&!r.revealedPositions?.length)content+='<div class="question-mark">?</div><div class="game-meta">Предложите слово, чтобы узнать его близость</div>';
  if(r.guesses.length)content+='<div class="sem-display">'+[...r.guesses].sort((a,b)=>b.value-a.value).slice(0,6).map(g=>'<div class="sem-row"><strong>'+esc(g.word)+'</strong><div class="sem-bar"><i style="width:'+g.value+'%"></i></div><span>'+g.value+'%</span></div>').join('')+'</div>';
  note='Пишите ассоциации в чат. Чем выше процент, тем ближе ответ.';
 }
 const time=l.duration?formatTime(seconds(s)):'∞';
 const timer=l.duration?'<div class="timer-line"><span data-timer-bar style="width:'+Math.min(100,seconds(s)/l.duration*100)+'%"></span></div>':'';
 return '<div class="game-stage '+l.mode+'"><div class="game-top"><span class="pill mode">'+icons[l.mode]+' &nbsp;'+m.title+'</span><span class="time"><small>ВРЕМЯ</small><span data-timer>'+time+'</span></span></div><div class="game-content">'+content+(r.hint&&l.hint?'<div class="hint-box">✦ '+esc(l.hint)+'</div>':'')+(!finished&&(r.autoHintCount||r.commandHintCount)?'<div class="auto-hint-note">✦ '+[r.autoHintCount?'Автоподсказка · '+r.autoHintCount:'',r.commandHintCount?'Подсказка из чата · '+r.commandHintCount:''].filter(Boolean).join(' · ')+'</div>':'')+(finished?'<div class="win-box">'+(r.winner?'★ '+esc(r.winner)+' — победитель':r.reason==='timeout'?'Время вышло':r.reason==='no-answer'?'Никто не угадал':'Раунд завершён')+'</div>':'')+'</div><div class="instructions">'+(finished?(s.settings.autoNext?'Следующий раунд готовится':'Раунд завершён'):r.status==='paused'?(r.connectionPaused?'Восстанавливаем чат Twitch…':'Пауза'):r.status==='ready'?(connection==='connected'?(streetLoading?'Ищем новый кадр…':'Ожидание запуска'):'Подключаем чат Twitch…'):esc(note)+' · !подсказка (раз в 10 сек.)')+'</div>'+timer+'</div>';
}
function controls(){
 const l=getLevel(s),r=s.round,modeLevels=s.levels.filter(x=>x.mode===l.mode),problem=!canPlay();
 let main=r.status==='ready'?button('▶ Начать раунд','start','primary',problem):r.status==='active'?button('Ⅱ Пауза','pause','primary',streetLoading):r.status==='paused'?button('▶ Продолжить','pause','primary',problem):button('▶ Следующий раунд','next','primary',streetLoading);
 return '<div class="control-panel">'+(connection!=='connected'?'<div class="notice chat-notice">'+esc(connectMessage||'Подключите публичный чат Twitch. Игра начнётся автоматически.')+' '+button('Настроить канал','twitch','ghost small')+'</div>':'')+'<div class="label-row"><strong>Управление раундом</strong><span class="pill '+r.status+'">'+({ready:'Готов к запуску',active:'Игра идёт',paused:'Пауза',finished:'Завершён'}[r.status])+'</span></div><div class="control-row">'+main+button('✦ Подсказка','hint','ghost',streetLoading||r.hint||!l.hint||r.status==='finished')+button('Показать ответ','reveal','ghost',streetLoading||(needsFrame(l)&&!panoReady)||r.status==='finished')+button('↻','restart','ghost icon',streetLoading,'title="Перезапустить" aria-label="Перезапустить раунд"')+'</div><div class="round-selector"><label for="round-select">Задание</label><select id="round-select" aria-label="Выбрать задание">'+modeLevels.map((x,i)=>'<option value="'+esc(x.id)+'" '+(x.id===l.id?'selected':'')+'> '+(i+1)+'. '+esc(x.title)+(x.media==='pano'?' · Панорама':'')+'</option>').join('')+'</select>'+button('Пропустить','next','ghost small',streetLoading)+'</div>'+(l.mode==='year'?'<div class="control-row">'+button('◉ Другой уличный кадр','archiveStreet','primary',streetLoading)+button(streetLoading?'Ищем уличный кадр…':'Новый случайный кадр','randomStreet','ghost',streetLoading)+'</div>'+(streetError?'<div class="status-note" role="alert">'+esc(streetError)+'</div>':''):'')+'</div>';
}
function modeCards(){return '<div class="card mode-switcher"><h3>Игровые режимы</h3><div class="mode-cards">'+Object.entries(MODES).map(([id,m])=>'<button class="mode-card '+(getLevel(s).mode===id?'selected':'')+'" data-action="mode" data-id="'+id+'">'+modeIcon(id)+(getLevel(s).mode===id?'<span class="selected-indicator">✓</span>':'')+'<strong>'+m.title+'</strong><small>'+m.desc+'</small></button>').join('')+'</div></div>'}
function chatCard(){
 const msgs=s.messages.slice(0,40).reverse();
 return '<section class="card chat-card"><header class="card-header chat-head"><h2>Чат Twitch</h2><span class="subtle">'+(s.channel?'#'+esc(s.channel):'Не подключён')+'</span><span class="dot '+(connection==='connected'?'green':'')+'"></span></header><div class="chat-list" id="chat-list">'+(msgs.length?msgs.map(m=>'<div class="chat-message"><div class="avatar">'+esc(m.name.charAt(0).toUpperCase())+'</div><div><div class="message-meta"><strong>'+esc(m.name)+'</strong><time>'+new Date(m.time).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})+'</time></div><div class="message-text">'+esc(m.text)+'</div>'+(m.label?'<div class="message-result '+esc(m.kind)+'">'+esc(m.label)+(m.points?' · +'+m.points:'')+'</div>':'')+'</div></div>').join(''):'<div class="empty chat-empty"><span class="chat-icon">▱</span><strong>Пока нет сообщений</strong><span>'+(connection==='connected'?'Сообщения зрителей появятся здесь.':'Подключите канал в настройках.')+'</span></div>')+'</div><div class="chat-form-wrap read-only-chat">Ответы поступают только из Twitch'+(connection==='connected'?' · чат подключён':'')+'</div></section>';
}
function leaderboard(){const list=sortedScores();return '<section class="card"><header class="card-header"><h2>Таблица лидеров</h2>'+button('Сброс','resetScores','ghost small',!list.length)+'</header><div class="score-list">'+(list.length?list.slice(0,20).map((p,i)=>'<div class="score-row"><span class="score-rank">'+(i+1)+'</span><div class="avatar">'+esc(p.name[0].toUpperCase())+'</div><span class="score-name">'+esc(p.name)+'</span><span class="score-points">'+p.points+'</span></div>').join(''):'<div class="empty">Очки появятся после правильных ответов.</div>')+'</div></section>'}
function gamePage(){return stats()+'<div class="workspace"><div class="left-column"><section class="card game-card"><header class="card-header"><h2>Предпросмотр трансляции</h2><span class="subtle">Раунд '+(s.completed+1)+'</span></header>'+stage()+controls()+'</section>'+modeCards()+'</div><div class="right-column">'+chatCard()+leaderboard()+'</div></div>'}
function levelsPage(){const levels=s.levels.filter(l=>!l.generated&&(filter==='all'||l.mode===filter));return '<div class="page-head"><div><h2>Ваши задания</h2><p class="eyebrow">Добавляйте, редактируйте и импортируйте уровни.</p></div><div class="top-actions">'+button('Импорт','import','ghost')+button('Экспорт','export','ghost')+button('+ Новый уровень','newLevel','primary')+'</div></div><div class="tabs">'+[['all','Все режимы'],...Object.entries(MODES).map(([id,m])=>[id,m.title])].map(([id,n])=>'<button data-action="filter" data-id="'+id+'" class="tab '+(filter===id?'active':'')+'">'+n+'</button>').join('')+'</div><div class="editor-list">'+(levels.length?levels.map(l=>'<div class="level-row">'+modeIcon(l.mode)+'<div class="level-info"><strong>'+esc(l.title)+(l.media==='pano'?' · Панорама Google':'')+'</strong><small>'+MODES[l.mode].title+' · Ответ: '+esc(l.answer)+' · '+l.points+' оч. '+(l.duration?' · '+l.duration+' сек.':'')+'</small></div><div class="level-actions">'+button('Играть','playLevel','primary small',false,'data-id="'+esc(l.id)+'"')+(isKarta(l)?'':button('Изменить','editLevel','ghost small',false,'data-id="'+esc(l.id)+'"'))+button('Удалить','deleteLevel','danger small',false,'data-id="'+esc(l.id)+'"')+'</div></div>').join(''):'<div class="card empty">Нет уровней этого режима.</div>')+'</div>'}
function settingsPage(){return '<div class="settings-grid"><section class="card settings-card" id="twitch-card"><h2>Подключение Twitch</h2><p>Введите название канала. Студия подключится к публичному чату в режиме чтения и начнёт игру автоматически.</p><form id="connect-form" class="field"><label for="channel-input">Канал Twitch</label><input id="channel-input" name="channel" placeholder="название_канала" value="'+esc(s.channel)+'" required autocomplete="off" maxlength="150"><small>Канал или ссылка на twitch.tv. Без учётной записи, токена и отправки сообщений.</small><button class="btn primary" type="submit">'+(connection==='connected'?'Подключиться к каналу':connection==='connecting'?'Подключить заново':'Подключить и играть')+'</button>'+button('Отключить','disconnect','ghost',connection==='offline')+'</form><div class="status-note" id="connect-detail">'+esc(connectMessage||'Введите название канала и нажмите «Подключить и играть».')+'</div></section><section class="card settings-card"><h2>Уличные кадры</h2><p>В Хронотроне 29 датированных уличных фотографий Wikimedia Commons. При автоматической смене раундов также запрашиваются новые кадры KartaView и Wikimedia без ключа; при сбое остаётся архив.</p><p><a href="https://kartaview.org/terms" target="_blank" rel="noopener">Условия KartaView</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">Лицензия CC BY-SA 4.0</a></p><h2>Google Street View (опционально)</h2><p>Подключите собственный ключ Google Maps: в игре показывается неподвижный кадр архивной панорамы без вращения, перемещения и зума.</p><form id="map-form" class="field"><label>API-ключ Google Maps</label><input name="mapKey" type="password" value="'+esc(getMapKey())+'" placeholder="AIza…"><small>Включите Street View Static API для кадров и Maps JavaScript API для проверки даты в Google Cloud, настройте биллинг и ограничьте ключ доменом этой студии. Ключ хранится только в этом браузере и используется Google.</small><button class="btn primary" type="submit">Сохранить ключ</button></form><a target="_blank" rel="noopener" href="https://developers.google.com/maps/documentation/streetview/get-api-key">Настройка ключа Google</a><div class="notice">Google разрешает встраивание в веб-приложения, но для трансляции Street View нужно проверить условия и получить требуемое разрешение Google. Не скачивайте скриншоты. <a target="_blank" rel="noopener" href="https://about.google/brand-resource-center/products-and-services/geo-guidelines/">Правила использования</a>.</div><label class="check-row"><input type="checkbox" id="streetview-permission" '+(s.settings.streetviewPermission?'checked':'')+'> У меня есть право на показ Street View в трансляции</label></section><section class="card settings-card"><h2>Правила игры</h2><label class="check-row"><input type="checkbox" id="randomWords" '+(s.settings.randomWords?'checked':'')+'> Случайные слова из базы ('+WORD_BANK.length+' слов)</label><label class="check-row"><input type="checkbox" id="livePhotos" '+(s.settings.livePhotos?'checked':'')+'> Автоматически искать новые уличные кадры</label><label class="check-row"><input type="checkbox" id="sound" '+(s.settings.sound?'checked':'')+'> Звук победы</label><label class="check-row"><input type="checkbox" id="autoStart" '+(s.settings.autoStart?'checked':'')+'> Автоматический запуск готового раунда</label><label class="check-row"><input type="checkbox" id="autoHints" '+(s.settings.autoHints?'checked':'')+'> Открывать подсказки, если нет прогресса</label><div class="field"><label for="hintInterval">Автоподсказка через (сек.)</label><input id="hintInterval" type="number" min="5" max="120" value="'+s.settings.hintInterval+'"><small>Буква в слове, цифра года или буква скрытого слова. За подсказки очки не начисляются.</small></div><label class="check-row"><input type="checkbox" id="autoNext" '+(s.settings.autoNext?'checked':'')+'> Автоматически начать следующий раунд</label><div class="field"><label for="delay">Пауза перед следующим раундом (сек.)</label><input id="delay" type="number" min="2" max="60" value="'+s.settings.delay+'"></div>'+button('Сохранить правила','saveRules','primary')+'</section>'+obsPanel()+'</div>'}
function obsPanel(){
 const mode=s.settings.obsMode||'current',result=widgetLink(s,location.href,mode);
 const options=[['current','Текущий режим'],['mixed','Все режимы вперемешку'],...Object.entries(MODES).map(([m,v])=>[m,v.title])];
 return '<section class="card settings-card" id="obs-card"><h2>Экран для OBS</h2><p>Автономный виджет сам читает чат Twitch и запускает раунды. Студию можно закрыть: ни сервер синхронизации, ни токен не нужны.</p><div class="field"><label for="obs-mode">Режим трансляции</label><select id="obs-mode">'+options.map(([id,n])=>'<option value="'+id+'" '+(id===mode?'selected':'')+'>'+n+'</option>').join('')+'</select></div><div class="obs-link-panel">'+(result?'<div class="field"><label for="obs-link">Ссылка для OBS</label><input id="obs-link" readonly value="'+esc(result.url)+'"><small>Канал, режим и правила записаны в ссылке. При изменении настроек скопируйте её заново. 1920 × 1080.</small></div><div class="obs-link-actions">'+button('Скопировать ссылку','copyObs','primary')+button('Открыть предпросмотр','previewObs','ghost')+'</div><div role="status" id="obs-link-status" class="status-note obs-ready">Ссылка готова · #'+esc(s.channel)+'</div>':'<div role="status" class="status-note">Сначала укажите канал Twitch выше.</div>')+(result?.skipped?'<div class="notice">Не вошли в ссылку '+result.skipped+' пользовательских заданий: Google-панорамы, загруженные файлы или превышен лимит длины. Для виджета добавляйте HTTPS-фото. </div>':'')+'</div><p>В OBS идёт отдельная игровая сессия; действия в студии не управляют ею в реальном времени. Используйте предпросмотр для проверки и новую ссылку — для изменения режима. Не показывайте URL, если в нём свои ответы.</p></section>';
}
function generateObs(){view='settings';render();$('#obs-card')?.scrollIntoView({block:'start'});}
async function copyObs(){
 const result=widgetLink(s,location.href);if(!result){generateObs();return;}
 try{await navigator.clipboard.writeText(result.url);toast('Ссылка OBS скопирована');}
 catch{const input=$('#obs-link');if(input){input.focus();input.select();toast('Скопируйте выделенную ссылку (Ctrl+C).');}}
}
function previewObs(){const result=widgetLink(s,location.href);if(!result){generateObs();return;}const url=new URL(result.url);url.searchParams.set('preview','1');const win=window.open(url.href,'chatquest-obs-preview','popup,width=1280,height=720');if(!win)toast('Разрешите всплывающие окна или откройте ссылку вручную.');}
function render(){
 const oldSlot=$('#pano-slot'),oldRound=panoRound;
 const reuseStreetFrame=oldSlot&&oldRound===s.round.id&&(!overlay||getLevel(s).media!=='pano'||s.settings.streetviewPermission);
 if(!reuseStreetFrame)panoReady=false;
 if(overlay){document.body.classList.add('overlay-mode');document.title='ЧатКвест — Трансляция OBS';
 const status=!widget.channel?'В ссылке нет канала Twitch. Откройте настройки сайта и скопируйте новую ссылку для OBS.':connection==='connected'?'Twitch: #'+s.channel:connectMessage||'Открываем чат Twitch…';
 root.innerHTML='<main class="overlay-wrapper"><div class="overlay-brand">'+brand()+'<div class="status">'+statusHTML()+' · Раунд '+(s.completed+1)+'</div></div>'+(widget.channel?stage():'<div class="game-stage"><div class="game-content"><h2>Нужна новая ссылка OBS</h2><p>Откройте сайт → Экран для OBS → Скопировать ссылку.</p></div></div>')+'<div class="score-strip">'+(connection!=='connected'||!widget.channel?'<div class="strip-item">'+esc(status)+'</div>':streetLoading?'<div class="strip-item">Ищем новый уличный кадр…</div>':streetError&&s.round.status!=='active'?'<div class="strip-item">'+esc(streetError)+'</div>':sortedScores().length?sortedScores().slice(0,3).map((p,i)=>'<div class="strip-item">'+(i+1)+'. <strong>'+esc(p.name)+'</strong><b>'+p.points+' оч.</b></div>').join(''):'<div class="strip-item">Напишите ответ в чат Twitch</div>')+'</div></main>'}
 else root.innerHTML='<div class="shell">'+sidebar()+'<main class="main">'+topbar()+(view==='game'?gamePage():view==='levels'?levelsPage():settingsPage())+'</main></div>';
 if(!overlay&&view!=='game'&&needsFrame(getLevel(s)))root.insertAdjacentHTML('beforeend','<div hidden id="background-frame"><div id="pano-slot" class="photo-frame panorama-frame"></div></div>');
 const list=$('#chat-list');if(list)list.scrollTop=list.scrollHeight;
 const slot=$('#pano-slot');
 if(slot&&reuseStreetFrame){slot.replaceWith(oldSlot);}
 else if(slot){panoRound=s.round.id;getLevel(s).media==='pano'?initPano(slot):initPhotoFrame(slot);}
 else{panoRound='';panoReady=false;}
}
function ensureHiddenFrame(){
 if(view==='game'||overlay)return;
 const l=getLevel(s);if(!needsFrame(l)){$('#background-frame')?.remove();panoReady=false;panoRound='';return;}
 if(panoRound===s.round.id&&$('#pano-slot'))return;
 $('#background-frame')?.remove();root.insertAdjacentHTML('beforeend','<div hidden id="background-frame"><div id="pano-slot" class="photo-frame panorama-frame"></div></div>');
 panoReady=false;panoRound=s.round.id;l.media==='pano'?initPano($('#pano-slot')):initPhotoFrame($('#pano-slot'));
}
function setPanoStatus(text){const slot=$('#pano-slot');if(slot){slot.innerHTML='<div class="pano-message">'+esc(text)+'</div>';}panoReady=false;const start=root.querySelector('[data-action=start]');if(start)start.disabled=true;const resume=root.querySelector('[data-action=pause]');if(resume&&s.round.status==='paused')resume.disabled=true;}

function mapsAPI(){
 const key=getMapKey();if(!key)return Promise.reject(Error('Добавьте ключ Google Maps в настройках.'));
 if(window.google?.maps?.importLibrary&&key===mapLoadedKey)return window.google.maps.importLibrary('streetView');
 if(mapPromise&&key===mapLoadedKey)return mapPromise;
 if(mapLoadedKey&&key!==mapLoadedKey)return Promise.reject(Error('Ключ изменён. Перезагрузите страницу.'));
 mapLoadedKey=key;mapPromise=new Promise((res,rej)=>{const script=document.createElement('script');const cb='cqMapsReady';window[cb]=async()=>{try{res(await google.maps.importLibrary('streetView'))}catch(e){rej(e)}};window.gm_authFailure=()=>{setPanoStatus('Google отклонил API-ключ. Проверьте ограничения и биллинг.');rej(Error('Ошибка авторизации Google Maps.'))};script.onerror=()=>rej(Error('Не удалось загрузить Google Maps.'));script.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(key)+'&loading=async&callback='+cb+'&v=weekly';script.async=true;document.head.append(script);setTimeout(()=>rej(Error('Google Maps не ответил.')),20000)});return mapPromise;
}
async function initPano(slot){
 const l=getLevel(s),roundId=s.round.id;
 if(overlay&&!s.settings.streetviewPermission){setPanoStatus('Показ Google Street View в трансляции отключён. Проверьте разрешение в настройках.');return;}
 try{
 const lib=await mapsAPI();if(roundId!==s.round.id||!slot.isConnected)return;
 const result=await new lib.StreetViewService().getPanorama({pano:l.pano});if(roundId!==s.round.id||!slot.isConnected)return;
 const date=result.data.imageDate;if(date&&date.slice(0,4)!==String(l.answer))throw Error('Год панорамы в Google отличается от указанного в задании. Проверьте уровень.');
 // The round renders a single official Street View Static API image.
 // No interactive panorama widget or camera controls are created.
 const image=document.createElement('img');image.className='street-view-frame';image.alt='Кадр улицы для угадывания года';image.draggable=false;image.referrerPolicy='strict-origin-when-cross-origin';
 image.onload=()=>{if(roundId!==s.round.id||!slot.isConnected)return;panoReady=true;slot.replaceChildren(image);const start=root.querySelector('[data-action=start]');if(start)start.disabled=!canPlay();const resume=root.querySelector('[data-action=pause]');if(resume&&s.round.status==='paused')resume.disabled=!canPlay();const reveal=root.querySelector('[data-action=reveal]');if(reveal&&s.round.status!=='finished')reveal.disabled=false;};
 image.onerror=()=>{if(roundId===s.round.id&&slot.isConnected)setPanoStatus('Кадр недоступен. Проверьте Street View Static API, ключ, биллинг и ID панорамы.');};
 image.src=streetViewImageUrl(l,getMapKey());
 }catch(e){if(roundId===s.round.id&&slot.isConnected)setPanoStatus(e.message||'Кадр недоступен.');}
}
function preloadStreet(url){
 return new Promise((resolve,reject)=>{const im=new Image();const timer=setTimeout(()=>reject(Error('Кадр не ответил')),4000);im.onload=()=>{clearTimeout(timer);im.naturalWidth>=320?resolve():reject(Error('Слишком маленькое фото'));};im.onerror=()=>{clearTimeout(timer);reject(Error('Кадр недоступен'));};im.src=url;});
}
function initPhotoFrame(slot){
 const l=getLevel(s),id=s.round.id,image=document.createElement('img');image.className='street-view-frame';image.alt=isKarta(l)?'Уличный кадр KartaView':isArchive(l)?'Уличная фотография для угадывания года':'Фотография для задания';image.draggable=false;
 const urls=[...new Set([l.image,...(l.imageAlternatives||[])])];let i=0,timer;
 const current=()=>id===s.round.id&&slot.isConnected;
 const advance=()=>{clearTimeout(timer);if(!current())return;if(i<urls.length){image.src=urls[i++];timer=setTimeout(advance,4500);return;}
  if(isArchive(l)||overlay){failedPhotos.add(l.id);if(archiveStreet({confirmed:true,auto:true})){toast('Недоступный кадр пропущен');return;}if(overlay){streetError='Кадры не загрузились. Повторяем попытку через 10 секунд.';setTimeout(()=>{if(id===s.round.id){failedPhotos.clear();archiveStreet({confirmed:true,auto:true});}},10000);}}
  setPanoStatus(isKarta(l)?'Кадр KartaView недоступен. Выберите другой уличный кадр.':'Не удалось загрузить фото. Выберите другой уровень.');};
 image.onload=()=>{clearTimeout(timer);if(!current())return;panoReady=true;failedPhotos.delete(l.id);slot.replaceChildren(image);const start=root.querySelector('[data-action=start]');if(start)start.disabled=!canPlay();const resume=root.querySelector('[data-action=pause]');if(resume&&s.round.status==='paused')resume.disabled=!canPlay();const reveal=root.querySelector('[data-action=reveal]');if(reveal&&s.round.status!=='finished')reveal.disabled=streetLoading;};
 image.onerror=advance;advance();
}
function archiveStreet({confirmed=false,auto=false}={}){
 if(!confirmed&&['active','paused'].includes(s.round.status)&&!confirm('Сменить активный раунд? Незавершённые ответы будут сброшены.'))return false;
 const choices=s.levels.filter(l=>isArchive(l)&&!l.generated&&!failedPhotos.has(l.id)&&l.id!==s.round.levelId);
 if(!choices.length)return false;
 s.roundHistory??={};const history=s.roundHistory.year||[];const {level,history:used}=pickUnseen(choices,history);s.roundHistory.year=used;s.round=createRound(level);s.round.autoPending=auto;streetError='';panoReady=false;if(!auto)view='game';update();return true;
}
async function loadRandomStreet({auto=false,confirmed=false}={}){
 if(streetLoading)return;
 if(!confirmed&&['active','paused'].includes(s.round.status)&&!confirm('Сменить активный раунд? Незавершённые ответы будут сброшены.'))return;
 const initialRound=s.round.id;
 const controller=new AbortController();let budgetTimer;
 streetLoading=true;streetError='';if(!auto)view='game';const loadView=view;render();
 try{
  const prev=getLevel(s);
  const options={exclude:[prev?.photoId,...recentStreet].filter(Boolean),loadImage:preloadStreet,signal:controller.signal};
  const level=await Promise.race([Promise.any([randomStreet(options),randomCommons(options)]),new Promise((_,reject)=>{budgetTimer=setTimeout(()=>{controller.abort();reject(Error('Уличные сервисы не успели загрузить кадр.'));},12000);})]);
  if(s.round.id!==initialRound||(!auto&&view!==loadView))return;
  recentStreet=[level.photoId,...recentStreet].slice(0,30);
  const index=s.levels.findIndex(l=>l.id===level.id);
  if(index<0)s.levels.push(level);else s.levels[index]=level;
  s.round=createRound(level);s.round.autoPending=auto;
  toast('Уличный кадр загружен');
 }catch(e){if(s.round.id===initialRound){const error=e.message||'Не удалось загрузить снимок.';if(archiveStreet({confirmed:true,auto})){streetError='Открыт кадр из архива.';}else streetError=error;toast(streetError);}}
 finally{clearTimeout(budgetTimer);controller.abort();streetLoading=false;if(view==='game')update();else persist();}
}
function playSound(){if(!s.settings.sound||overlay)return;try{const a=new (window.AudioContext||window.webkitAudioContext)();[523,659,784].forEach((f,i)=>{const o=a.createOscillator(),g=a.createGain();o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.07,a.currentTime+i*.12);g.gain.exponentialRampToValueAtTime(.001,a.currentTime+i*.12+.25);o.connect(g);g.connect(a.destination);o.start(a.currentTime+i*.12);o.stop(a.currentTime+i*.12+.26)});setTimeout(()=>a.close(),1000)}catch{}}
function submitGuess(name,value){if(connection!=='connected'||!String(value).trim())return;
 autoStartRound(s,canPlay());const prev=s.round.status;const res=guess(s,name,value);s.messages.unshift({name:String(name||'Зритель').slice(0,40),text:String(value).slice(0,140),time:Date.now(),...res});s.messages=s.messages.slice(0,80);if(prev!=='finished'&&s.round.status==='finished'){playSound();clearTimeout(chatUpdateTimer);chatUpdateTimer=null;update();}else if(chatUpdateTimer===null){chatUpdateTimer=setTimeout(()=>{chatUpdateTimer=null;update();},150);}}
function switchLevel(id){if(streetLoading)return false;if(!id&&isKarta(getLevel(s))){return archiveStreet();}streetError='';if(s.round.status==='active'||s.round.status==='paused'){if(!confirm('Сменить активный раунд? Незавершённые ответы будут сброшены.'))return false;}if(!next(s,id))return false;panoReady=false;view='game';update();return true}
function chooseMode(id){if(streetLoading)return;const l=s.levels.find(x=>x.mode===id&&isArchive(x))||s.levels.find(x=>x.mode===id&&x.media==='pano')||s.levels.find(x=>x.mode===id);if(!l){if(id==='year'){loadRandomStreet();return;}view='levels';filter=id;render();openEditor(null,id);return;}if(getLevel(s).mode===id){view='game';render();return;}if(['active','paused'].includes(s.round.status)&&!confirm('Сменить активный раунд? Незавершённые ответы будут сброшены.'))return;if(randomRound(s,id)){panoReady=false;view='game';update();}}
function openOverlay(){generateObs();}
function freezeForDisconnect(){
 if(s.round.status==='active'){pause(s);s.round.connectionPaused=true;}
}
function onTwitchStatus(status,message){
 connection=status;connectMessage=message;
 if(status!=='connected')freezeForDisconnect();
 if(status==='connected'&&showGameAfterConnect){showGameAfterConnect=false;view='game';toast('Twitch подключён — игра готова');}
 if(status==='offline'){s.settings.twitchEnabled=false;showGameAfterConnect=false;}
 const draft=view==='settings'&&$('#channel-input')?.value;persist();render();if(view==='settings'&&typeof draft==='string'&&$('#channel-input'))$('#channel-input').value=draft;if(status==='connected'&&autoStartRound(s,canPlay()))update();
}
const twitch=createTwitchReader({onStatus:onTwitchStatus,onMessage:m=>submitGuess(m.name,m.text)});
function disconnect(){
 s.settings.twitchEnabled=false;showGameAfterConnect=false;freezeForDisconnect();twitch?.stop();persist();
}
function connect(form){
 const channel=normalizeChannel(form.get('channel'));
 if(!channel){toast('Укажите название Twitch-канала (буквы, цифры, подчёркивания).');return;}
 if(channel!==s.channel){s.round=createRound(getLevel(s));s.messages=[];}
 else freezeForDisconnect();
 s.channel=channel;s.settings.twitchEnabled=true;showGameAfterConnect=true;persist();twitch.start(channel);
}
function field(label,name,value,extra='',help=''){return '<div class="field"><label for="e-'+name+'">'+label+'</label><input id="e-'+name+'" name="'+name+'" value="'+esc(value??'')+'" '+extra+'>'+(help?'<small>'+help+'</small>':'')+'</div>'}
function captureEditor(){const form=$('#level-form');if(!form)return;editorDraft={...editorDraft,...Object.fromEntries(new FormData(form)),image:editorImage||$('#e-image')?.value||editorDraft.image||''}}
function extractPano(input){
 let val=String(input??'').trim();if(/^[A-Za-z0-9_~-]{8,300}$/.test(val))return val;
 try{const u=new URL(val);if(!/(^|\.)google\.[a-z.]+$/.test(u.hostname)&&u.hostname!=='maps.google.com')return '';
 const searched=u.searchParams.get('pano')||u.searchParams.get('panoid');if(searched)return searched;
 let match=decodeURIComponent(u.href).match(/!1s([A-Za-z0-9_~-]{8,300})(?:!|$|[?&#])/);return match?.[1]||'';}catch{return ''}
}
function editorFields(){
 const l=editorDraft,mode=l.mode,media=l.media||'pano';let extra='';
 if(mode==='letters')extra=field('Стартовые открытые буквы','initial',l.initial,'maxlength="40" placeholder="Например: ае"')+field('Очки за открытую букву','letterPoints',l.letterPoints??10,'type="number" min="0" max="1000" required');
 if(mode==='year'){
 extra='<div class="field"><label for="e-media">Источник изображения</label><select name="media" id="e-media"><option value="pano" '+(media==='pano'?'selected':'')+'>Google Street View (неподвижный кадр)</option><option value="photo" '+(media==='photo'?'selected':'')+'>Собственное фото / изображение</option></select></div>';
 if(media==='pano')extra+='<div class="notice">В <a href="https://maps.google.com/" target="_blank" rel="noopener">Google Maps</a> откройте Street View, выберите «Другие даты», нужную архивную панораму, затем скопируйте полный URL из адресной строки (не сокращённую ссылку). Укажите год съёмки и ракурс неподвижного кадра. Нужен ключ из настроек.</div>'+field('ID панорамы / полный URL Google Maps','pano',l.pano,'required placeholder="ID или https://www.google.com/maps/…"')+'<div class="form-grid">'+field('Направление кадра, °','heading',l.heading??0,'type="number" min="0" max="359"')+field('Наклон, °','pitch',l.pitch??0,'type="number" min="-90" max="90"')+'</div>'+field('Угол обзора кадра, °','fov',l.fov??90,'type="number" min="10" max="120"','Чем меньше угол, тем крупнее детали. Меняется только в редакторе.')+button('Проверить дату через Google','verifyPano','ghost')+'<div class="status-note" id="pano-verify"></div>';
 else extra+=field('HTTPS-ссылка на фото','image',String(l.image||'').startsWith('data:')?'':l.image,'type="url" placeholder="https://…"')+'<div class="field"><label>Или загрузите своё фото</label><input id="photo-upload" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><small>Изображение будет уменьшено и сохранено в браузере.</small></div>'+(String(l.image||'').startsWith('data:')?'<img class="upload-preview" alt="Загруженное фото" src="'+esc(l.image)+'">':'');
 extra+=field('Описание после раскрытия года','caption',l.caption,'maxlength="400"')+field('Ссылка на источник (необязательно)','source',l.source,'type="url"')+field('Штраф за ошибку в 1 год','penalty',l.penalty??5,'type="number" min="0" max="10000" required');
 }
 if(mode==='semantic')extra='<div class="field"><label for="e-related">Список ассоциаций с близостью (0–99)</label><textarea id="e-related" name="related" rows="6" required placeholder="море:95&#10;вода:85">'+esc(l.related)+'</textarea><small>Одна строка — слово:число. Это авторский словарь, а не внешняя модель. Слова вне списка не оцениваются.</small></div>';
 return '<div class="field"><label for="e-mode">Игровой режим</label><select name="mode" id="e-mode">'+Object.entries(MODES).map(([m,v])=>'<option value="'+m+'" '+(m===mode?'selected':'')+'>'+v.title+'</option>').join('')+'</select></div>'+field('Название / категория','title',l.title,'maxlength="100" required placeholder="Например, путешествия"')+field(mode==='year'?'Точный год съёмки':'Загаданное слово','answer',l.answer,mode==='year'?'type="number" min="1800" max="'+new Date().getFullYear()+'" required':'maxlength="40" required')+field('Подсказка (необязательно)','hint',l.hint,'maxlength="300"')+'<div class="form-grid">'+field('Очки за точный ответ','points',l.points??100,'type="number" min="1" max="10000" required')+field('Время раунда, сек.','duration',l.duration??(mode==='year'?45:0),'type="number" min="'+(mode==='year'?10:0)+'" max="600" required',mode==='year'?'От 10 до 600 секунд':'0 — без ограничения')+'</div>'+extra;
}
function renderEditor(){modal.innerHTML='<form id="level-form"><div class="modal-head"><h2>'+(editorDraft.editing?'Изменить уровень':'Новый уровень')+'</h2>'+button('×','closeModal','ghost icon',false,'aria-label="Закрыть"')+'</div><div class="modal-body">'+editorFields()+'<div id="editor-errors" class="modal-errors" role="alert"></div></div><div class="modal-footer">'+button('Отмена','closeModal','ghost')+'<button type="submit" class="btn primary">Сохранить уровень</button></div></form>'}
function openEditor(level,mode){editorDraft=level?{...level,media:level.media||'photo',editing:true}:{id:newId(),mode:mode&&MODES[mode]?mode:'letters',title:'',answer:'',points:100,letterPoints:10,duration:mode==='year'?45:0,penalty:5,media:'pano',editing:false};editorImage=String(editorDraft.image||'').startsWith('data:')?editorDraft.image:'';renderEditor();if(!modal.open)modal.showModal();}
function saveEditor(){captureEditor();try{
 const raw={...editorDraft};if(raw.mode==='year'&&raw.media==='pano')raw.pano=extractPano(raw.pano);if(raw.mode==='year'&&raw.media==='photo'){raw.image=editorImage||raw.image;const previous=s.levels.find(l=>l.id===raw.id);if(isArchive(previous)&&raw.image!==previous.image){delete raw.provider;delete raw.credit;delete raw.license;delete raw.imageAlternatives;}}
 const level=validateLevel(raw),index=s.levels.findIndex(l=>l.id===level.id);
 if(index>=0&&s.round.levelId===level.id&&(s.round.status==='active'||s.round.status==='paused')&&!confirm('Изменение текущего уровня перезапустит раунд. Продолжить?'))return;
 const prev=structuredClone(s);if(index>=0)s.levels[index]=level;else s.levels.push(level);if(s.round.levelId===level.id)s.round=createRound(level);
 try{localStorage.setItem(KEY,JSON.stringify(s));}catch{ s=prev;throw Error('Не хватает места в браузере. Попробуйте фотографию меньшего размера.');}
 modal.close();view='levels';render();toast('Уровень сохранён');
 }catch(e){$('#editor-errors').textContent=e.message}}
async function verifyPano(){captureEditor();const output=$('#pano-verify'),id=extractPano(editorDraft.pano);if(!id){output.textContent='Не удалось извлечь ID. Вставьте полный URL панорамы или ID.';return;}output.textContent='Проверяем панораму…';try{const lib=await mapsAPI(),{data}=await new lib.StreetViewService().getPanorama({pano:id});if(!output.isConnected)return;if(data.imageDate){const y=data.imageDate.slice(0,4);$('#e-answer').value=y;$('#e-pano').value=id;output.textContent='Google сообщает дату: '+data.imageDate+'. Год подставлен.';}else{output.textContent='Google не указал дату. Введите её вручную по архиву.';$('#e-pano').value=id;}}catch(e){if(output.isConnected)output.textContent=e.message||'Не удалось проверить панораму.';}}
function uploadImage(file){
 if(!file?.type.startsWith('image/'))return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas'),ratio=Math.min(1,1000/Math.max(im.width,im.height));c.width=Math.round(im.width*ratio);c.height=Math.round(im.height*ratio);c.getContext('2d').drawImage(im,0,0,c.width,c.height);editorImage=c.toDataURL('image/jpeg',.78);captureEditor();editorDraft.image=editorImage;renderEditor();};im.onerror=()=>{$('#editor-errors').textContent='Не удалось открыть файл изображения.'};im.src=r.result};r.readAsDataURL(file);
}
function downloadLevels(){const data=JSON.stringify({version:1,levels:s.levels.filter(l=>!l.generated)},null,2),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='chatquest-levels.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast('Уровни экспортированы')}
async function importLevels(file){try{if(file.size>5000000)throw Error('Файл слишком большой');const raw=JSON.parse(await file.text()),arr=Array.isArray(raw)?raw:raw.levels;if(!Array.isArray(arr)||!arr.length||arr.length>200)throw Error('Файл должен содержать от 1 до 200 уровней');const levels=arr.map(x=>validateLevel({...x,id:newId()}));const prev=s.levels;s.levels=[...prev,...levels];try{localStorage.setItem(KEY,JSON.stringify(s))}catch{s.levels=prev;throw Error('Не хватает места в браузере.');}view='levels';render();toast('Добавлено уровней: '+levels.length);}catch(e){toast('Импорт не выполнен: '+e.message)}}
function dispatch(action,id){
 switch(action){
 case 'view':view=id;render();break;
 case 'twitch':view='settings';render();$('#twitch-card')?.scrollIntoView({block:'start'});break;
 case 'mode':chooseMode(id);break;
 case 'overlay':openOverlay();break;
 case 'createObs':generateObs();break;
 case 'copyObs':copyObs();break;
 case 'previewObs':previewObs();break;
 case 'regenerateObs':generateObs(true);break;
 case 'start':if(!canPlay()){toast('Подключите чат и дождитесь загрузки задания');break;}begin(s);update();break;
 case 'pause':if(streetLoading||(s.round.status==='paused'&&!canPlay())){toast('Подключите чат и дождитесь загрузки задания');break;}pause(s);s.round.connectionPaused=false;update();break;
 case 'hint':s.round.hint=true;s.round.lastProgressAt=Date.now();update();break;
 case 'reveal':if(confirm('Раскрыть ответ и завершить раунд?')){endRound(s,'revealed');playSound();update();}break;
 case 'restart':if(s.round.attempts&&!confirm('Перезапустить раунд? Уже начисленные очки сохранятся.'))break;s.round=createRound(getLevel(s));update();break;
 case 'next':switchLevel(undefined);break;
 case 'randomStreet':loadRandomStreet();break;
 case 'archiveStreet':if(!archiveStreet())toast('Нет другого доступного кадра. Попробуйте выбрать задание.');break;
 case 'resetScores':if(confirm('Сбросить все очки участников?')){s.scores=[];update();}break;
 case 'filter':filter=id;render();break;
 case 'newLevel':openEditor(null,filter==='all'?'letters':filter);break;
 case 'editLevel':openEditor(s.levels.find(l=>l.id===id));break;
 case 'playLevel':switchLevel(id);break;
 case 'deleteLevel':if(s.levels.length===1){toast('Должен остаться хотя бы один уровень.');break;}if(!confirm('Удалить этот уровень?'))break;s.levels=s.levels.filter(l=>l.id!==id);if(s.round.levelId===id)s.round=createRound(s.levels[0]);persist();render();toast('Уровень удалён');break;
 case 'closeModal':modal.close();break;
 case 'export':downloadLevels();break;
 case 'import':$('#import-file').click();break;
 case 'verifyPano':verifyPano();break;
 case 'disconnect':disconnect();break;
 case 'saveRules':s.settings.randomWords=$('#randomWords').checked;s.settings.livePhotos=$('#livePhotos').checked;s.settings.sound=$('#sound').checked;s.settings.autoStart=$('#autoStart').checked;s.settings.autoHints=$('#autoHints').checked;s.settings.hintInterval=Math.max(5,Math.min(120,Number($('#hintInterval').value)||15));s.settings.autoNext=$('#autoNext').checked;s.settings.delay=Math.max(2,Math.min(60,Number($('#delay').value)||5));persist();render();toast('Настройки сохранены');break;
 }}
if(!overlay){
 document.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(!b||b.disabled)return;dispatch(b.dataset.action,b.dataset.id)});
 document.addEventListener('submit',e=>{if(e.target.id==='level-form'){e.preventDefault();saveEditor();}
 else if(e.target.id==='connect-form'){e.preventDefault();connect(new FormData(e.target));}
 else if(e.target.id==='map-form'){e.preventDefault();try{localStorage.setItem(MAPKEY,String(new FormData(e.target).get('mapKey')).trim());toast('Ключ сохранён. Если ранее подключали Google, обновите страницу.');}catch{toast('Не удалось сохранить ключ.')}}});
 document.addEventListener('change',e=>{const id=e.target.id;if(id==='obs-mode'){s.settings.obsMode=e.target.value;persist();render();}else if(id==='round-select'){if(!switchLevel(e.target.value))render();}else if(id==='e-mode'){captureEditor();editorDraft.mode=e.target.value;editorDraft.duration=editorDraft.mode==='year'?45:0;editorDraft.answer='';renderEditor();}else if(id==='e-media'){captureEditor();editorDraft.media=e.target.value;renderEditor();}else if(id==='photo-upload'){uploadImage(e.target.files[0]);}else if(id==='import-file'){if(e.target.files[0])importLevels(e.target.files[0]);e.target.value=''}else if(id==='streetview-permission'){s.settings.streetviewPermission=e.target.checked;persist();}});
}

setInterval(()=>{
 const r=s.round,l=getLevel(s),now=Date.now();if(!l)return;
 if(connection==='connected'&&!streetLoading){
  if(autoStartRound(s,canPlay(),now)){update();}
  else if(r.status==='active'&&r.deadline&&now>=r.deadline){endRound(s,'timeout');playSound();update();}
  else if(r.status==='active'&&idleHint(s,now)){if(r.status==='finished')playSound();update();}
  else if(s.settings.autoNext&&r.status==='finished'&&r.finishedAt&&now-r.finishedAt>=s.settings.delay*1000){
   const modes=['letters','year','semantic'].filter(m=>m!==l.mode),mode=widget?.mode==='mixed'?modes[Math.floor(Math.random()*modes.length)]:l.mode;
   if(mode==='year'&&s.settings.livePhotos&&++livePhotoCount%3===0){loadRandomStreet({auto:true,confirmed:true});}
   else if(randomRound(s,mode)){s.round.autoPending=true;panoReady=false;streetError='';update();}
  }
 }
 const current=getLevel(s),t=root.querySelector('[data-timer]');if(t&&current.duration)t.textContent=formatTime(seconds(s));const bar=root.querySelector('[data-timer-bar]');if(bar&&current.duration)bar.style.width=Math.max(0,Math.min(100,seconds(s)/current.duration*100))+'%';
},300);
addEventListener('pagehide',()=>twitch.stop({silent:true}));
freezeForDisconnect();
if(s.settings.twitchEnabled&&normalizeChannel(s.channel))twitch.start(s.channel);else persist();
render();
