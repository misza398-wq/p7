(function(){
  "use strict";

  const STORAGE_KEY = 'hiszpanski_progress_v5';
  const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'Custom'];
  const REVIEW_INTERVALS_DAYS = [1, 3, 7, 14, 30];

  // ---------- BAZA SŁÓWEK ----------
  function buildVocabularyDB() {
    const db = { A1: [], A2: [], B1: [], B2: [], C1: [], Custom: [] };
    for (let lvl of ['A1','A2','B1','B2','C1']) {
      const words = window[`vocabulary${lvl}`] || [];
      const phrases = window[`phrases${lvl}`] || [];
      db[lvl] = [...words, ...phrases];
    }
    return db;
  }
  const VOCAB_DB = buildVocabularyDB();

  // ---------- POSTĘP ----------
  let progress = {
    items: {},
    sessionHistory: [],
    dailyStats: {},
    dailyLearnedKeys: {},
    currentLevel: 'A1',
    sessionCount: 0,
    dontKnowQueue: [],
    hintWords: [],
    dailyGoal: 10,
    achievements: {},
    reminder: { enabled: false, time: '18:00' },
    favorites: [],
    savedTests: [],
    masteredCount: 0,
    lastTestMasteredCount: 0,
    voiceEsIndex: null,
    voicePlIndex: null,
    failedWordsQueue: [],
    usedInTestKeys: [],
    totalLessonTime: 0,
    totalReviewTime: 0,
    totalListenTime: 0,
    wordsLearnedCount: 0,
    progressHistory: [],
    longestStreak: 0
  };

  window.AppProgress = progress;

  const setupScreen = document.getElementById('setupScreen');
  const mainApp = document.getElementById('mainApp');
  const goalBtns = document.querySelectorAll('.goal-btn');
  const saveGoalBtn = document.getElementById('saveGoalBtn');
  const themeToggle = document.getElementById('themeToggle');

  let selectedGoal = null;
  let availableVoices = [];
  let sessionStartTime = null;
  let listenStartTime = null;

  // ---------- INICJALIZACJA ----------
  function initTheme() {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark') document.body.classList.add('dark');
    themeToggle.textContent = document.body.classList.contains('dark') ? '☀️' : '🌙';
  }
  themeToggle.addEventListener('click', () => {
    document.body.classList.toggle('dark');
    const isDark = document.body.classList.contains('dark');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    themeToggle.textContent = isDark ? '☀️' : '🌙';
  });

  function loadProgress() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        progress = { ...progress, ...parsed };
        progress.dontKnowQueue = progress.dontKnowQueue || [];
        progress.hintWords = progress.hintWords || [];
        progress.achievements = progress.achievements || {};
        progress.reminder = progress.reminder || { enabled: false, time: '18:00' };
        progress.favorites = progress.favorites || [];
        progress.savedTests = progress.savedTests || [];
        progress.masteredCount = progress.masteredCount || 0;
        progress.lastTestMasteredCount = progress.lastTestMasteredCount || 0;
        progress.voiceEsIndex = progress.voiceEsIndex ?? null;
        progress.voicePlIndex = progress.voicePlIndex ?? null;
        progress.failedWordsQueue = progress.failedWordsQueue || [];
        progress.dailyLearnedKeys = progress.dailyLearnedKeys || {};
        progress.usedInTestKeys = progress.usedInTestKeys || [];
        progress.totalLessonTime = progress.totalLessonTime || 0;
        progress.totalReviewTime = progress.totalReviewTime || 0;
        progress.totalListenTime = progress.totalListenTime || 0;
        progress.wordsLearnedCount = progress.wordsLearnedCount || 0;
        progress.progressHistory = progress.progressHistory || [];
        progress.longestStreak = progress.longestStreak || 0;
      } catch(e) {}
    }
    if (progress.dailyGoal) { showMainApp(); } else { showSetupScreen(); }
  }

  function saveProgress() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    window.AppProgress = progress;
  }

  function showSetupScreen() { setupScreen.style.display = 'block'; mainApp.style.display = 'none'; setupScreen.classList.add('active'); }
  function showMainApp() { setupScreen.style.display = 'none'; mainApp.style.display = 'block'; buildLessons(); showScreen('learn'); updateDailyProgressBar(); checkAchievements(); }

  goalBtns.forEach(btn => btn.addEventListener('click', () => {
    goalBtns.forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    selectedGoal = parseInt(btn.dataset.goal);
    saveGoalBtn.disabled = false;
    saveGoalBtn.classList.add('enabled');
  }));
  saveGoalBtn.addEventListener('click', () => { if (selectedGoal) { progress.dailyGoal = selectedGoal; saveProgress(); showMainApp(); } });
  document.getElementById('changeGoalBtn').addEventListener('click', () => { progress.dailyGoal = null; saveProgress(); showSetupScreen(); });

  // ---------- POMOCNICZE ----------
  function getTodayStr() { return new Date().toISOString().slice(0,10); }
  function getWordKey(level, es) { return `${level}::${es}`; }
  function getItemKey(w) { return getWordKey(w.level || activeLesson?.level, w.es); }
  function updateDailyProgressBar() {
    const today = getTodayStr();
    document.getElementById('progressUnderstand').textContent = `${progress.dailyStats[today]?.rozumiem || 0}/${progress.dailyGoal}`;
    document.getElementById('progressSpeak').textContent = `${progress.dailyStats[today]?.umiem || 0}/${progress.dailyGoal}`;
  }
  function shuffleArray(arr) { for (let i=arr.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]]; } return arr; }
  function getMasteredWordsCount() { return Object.values(progress.items).filter(i=>i.learnedES&&i.learnedPL).length; }

  function startTiming(type) { sessionStartTime = Date.now(); if (type==='listen') listenStartTime = Date.now(); }
  function stopTiming(type) {
    if (!sessionStartTime) return;
    const elapsed = Math.round((Date.now()-sessionStartTime)/1000);
    if (type==='lesson') progress.totalLessonTime += elapsed;
    else if (type==='review') progress.totalReviewTime += elapsed;
    sessionStartTime = null;
  }
  function stopListenTiming() {
    if (!listenStartTime) return;
    progress.totalListenTime += Math.round((Date.now()-listenStartTime)/1000);
    listenStartTime = null;
  }
  function formatTime(seconds) {
    if (seconds<60) return `${seconds}s`;
    const mins=Math.floor(seconds/60), secs=seconds%60;
    if (mins<60) return `${mins}min ${secs}s`;
    return `${Math.floor(mins/60)}h ${mins%60}min`;
  }

  function updateProgressHistory() {
    const today = getTodayStr();
    const totalLearned = getMasteredWordsCount();
    const existing = progress.progressHistory.find(entry => entry.date === today);
    if (existing) { existing.totalLearned = totalLearned; }
    else { progress.progressHistory.push({ date: today, totalLearned }); }
  }

  // ---------- BUDOWANIE LEKCJI ----------
  let allLessons = [];
  function buildLessons() {
    allLessons = [];
    const MAX = progress.dailyGoal || 10;
    for (let level of ['A1','A2','B1','B2','C1']) {
      const words = VOCAB_DB[level] || [];
      const categories = {};
      words.forEach(w => { const cat = w.category || 'Inne'; if (!categories[cat]) categories[cat] = []; categories[cat].push({...w, level}); });
      for (let [cat, catWords] of Object.entries(categories)) {
        let part = 0;
        for (let i=0; i<catWords.length; i+=MAX) {
          allLessons.push({ id:`${level}_${cat}_${part}`, level, category:cat, words:catWords.slice(i,i+MAX), part });
          part++;
        }
      }
    }
  }

  function populateLessonSelect() {
    const sel = document.getElementById('listenLessonSelect');
    if (!sel) return;
    sel.innerHTML = allLessons.map(l => {
      return `<option value="${l.id}">${l.category} (${l.level}) ${l.part ? 'cz.'+(l.part+1) : ''} – ${l.words.length} słówek</option>`;
    }).join('');
  }

  function getLessonProficiency(lesson) {
    if (!lesson.words.length) return 0;
    let mastered = 0;
    for (let w of lesson.words) { const key = getItemKey(w); const item = progress.items[key]; if (item && item.learnedES && item.learnedPL) mastered++; }
    return Math.round((mastered / lesson.words.length) * 100);
  }

  function getLessonBgColor(percent) {
    if (percent >= 90) return '#22c55e40';
    else if (percent >= 70) return '#eab30840';
    else if (percent >= 50) return '#f9731640';
    else if (percent > 0) return '#ef444440';
    else return 'transparent';
  }

  function showLessonList() {
    const learnScreen = document.getElementById('learnScreen');
    learnScreen.innerHTML = `<div class="lessons-view"><h3>📚 Wybierz lekcję</h3><div class="lessons-list">` +
      allLessons.map(l => {
        const percent = getLessonProficiency(l);
        const bgColor = getLessonBgColor(percent);
        return `<div class="lesson-card" data-id="${l.id}" style="background-color:${bgColor};"><div><div class="lesson-title">${l.category} (${l.level}) ${l.part ? `cz.${l.part+1}` : ''}</div><div class="lesson-meta">${l.words.length} słówek • ${percent}% opanowano</div></div><span>→</span></div>`;
      }).join('') + `</div></div>`;
    document.querySelectorAll('.lesson-card').forEach(card => { card.addEventListener('click', () => startLesson(card.dataset.id)); });
  }

  // ---------- STANY LEKCJI ----------
  let activeLesson=null, lessonCards=[], lessonCardIndex=0, lessonMode='idle';
  let testAnswers1=[], testRevealed1=false, hintRoundCards1=[], hintRoundAnswers1=[], hintRoundIndex1=0;
  let testAnswers2=[], testRevealed2=false, hintRoundCards2=[], hintRoundAnswers2=[], hintRoundIndex2=0;
  let isReviewSession=false, reviewType='', isSentenceMode=false;

  function startLesson(id) { const lesson=allLessons.find(l=>l.id===id); if(!lesson)return; setActiveLesson(lesson.words,lesson.category,lesson.level,false); }
  function setActiveLesson(words,category,level,isReview=false) {
    if(!words||!words.length){alert('Brak słówek');return;}
    activeLesson={words,category,level,id:Date.now().toString()};
    lessonCards=[...words]; lessonCardIndex=0; isReviewSession=isReview;
    isSentenceMode=(category.startsWith('Zdania'));
    startTiming(isReview?'review':'lesson');
    document.querySelectorAll('.header, .sub, .daily-progress, .nav').forEach(el => el.style.display = 'none');
    document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
    document.getElementById('learnScreen').classList.add('active');
    if (isReview) startRound1();
    else startReviewMode();
  }
  function startCustomReview(words,title) { setActiveLesson(words,title,'Review',true); reviewType=title.includes('nie umiem')?'failed':'scheduled'; }
  function startSentenceLesson(sentences,title) { isSentenceMode=true; setActiveLesson(sentences,title,'Sentences',false); }

  function startReviewMode() { lessonMode='review'; lessonCardIndex=0; renderSessionHTML('review'); if(lessonCards.length) showReviewCard(0); }

  // ---------- SESJA HTML ----------
  function renderSessionHTML(mode='') {
    const learnScreen=document.getElementById('learnScreen');
    learnScreen.innerHTML=`
      <div class="lesson-session">
        <div class="session-header">
          <button class="back-lesson-btn" id="backToLessonsBtn">← Wróć do menu</button>
          <div class="progress-counter" id="lessonProgress"></div>
        </div>
        <div id="lessonOptions" style="text-align:center;"></div>
        <div class="card-wrapper" id="cardWrapper">
          <div class="flashcard-new" id="flashcardNew" style="position:relative;">
            <button class="fav-star" id="favStarBtn" style="position:absolute;top:12px;right:12px;background:none;border:none;font-size:2rem;cursor:pointer;z-index:10;color:#fbbf24;">☆</button>
            <div class="word-question-new" id="wordQuestionNew"></div>
            <div class="answer-reveal" id="answerReveal"></div>
            <div id="checkContainer"></div>
          </div>
        </div>
        <div class="gesture-hint-new" id="gestureHintNew"></div>
        <div style="display:flex;justify-content:center;gap:12px;margin-top:12px;">
          <button class="prev-word-btn" id="prevWordBtn" style="padding:10px 20px;border-radius:30px;background:var(--card-bg);border:1px solid var(--glass-border);color:var(--text-primary);font-weight:bold;">⬅️ Poprzednie</button>
          ${(!isReviewSession && lessonMode==='review') ? `<button class="knew-before-btn" id="knewBeforeBtn" style="padding:10px 20px;border-radius:30px;background:#3b82f6;color:white;border:none;font-weight:bold;">📘 Znałem wcześniej</button>` : ''}
        </div>
      </div>`;
    document.getElementById('backToLessonsBtn').addEventListener('click',()=>{
      stopTiming(isReviewSession?'review':'lesson');
      activeLesson=null; lessonMode='idle';
      document.querySelectorAll('.header, .sub, .daily-progress, .nav').forEach(el => el.style.display = '');
      showScreen('learn');
    });
    const favBtn=document.getElementById('favStarBtn');
    if(favBtn){ favBtn.addEventListener('click',function(e){ e.stopPropagation(); const key=this.dataset.key; if(!key)return; const idx=progress.favorites.indexOf(key); if(idx===-1){ progress.favorites.push(key); this.textContent='★'; }else{ progress.favorites.splice(idx,1); this.textContent='☆'; } saveProgress(); }); }
    document.getElementById('prevWordBtn').addEventListener('click',()=>{
      if(lessonCardIndex>0){
        if(lessonMode==='test1') recordAnswerRound1('cofnij');
        else if(lessonMode==='test2') recordAnswerRound2('cofnij');
        else if(lessonMode==='review'){ lessonCardIndex--; showReviewCard(lessonCardIndex); }
      }
    });
    if(!isReviewSession && lessonMode==='review'){
      document.getElementById('knewBeforeBtn').addEventListener('click',()=>{
        recordAnswerRound1('knewBefore');
      });
    }
  }

  function updateFavStar(key){ const b=document.getElementById('favStarBtn'); if(!b)return; b.dataset.key=key; b.textContent=progress.favorites.includes(key)?'★':'☆'; }

  // ---------- SHOW REVIEW CARD ----------
  function showReviewCard(idx) {
    if (!lessonCards.length || idx >= lessonCards.length) {
      const listHTML = lessonCards.map(w => `<div class="review-list-item"><strong>${w.es}</strong> – ${w.pl}</div>`).join('');
      const cardWrapper = document.getElementById('cardWrapper');
      if (!cardWrapper) return;
      cardWrapper.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:16px;">
          <div style="max-height:50vh; overflow-y:auto; padding:16px; background:var(--card-bg); border-radius:28px;">
            <h3 style="text-align:center; margin-bottom:16px;">📖 ${isSentenceMode ? 'Zdania' : 'Słowa'} do zapamiętania</h3>
            ${listHTML}
          </div>
          <button class="start-test-btn" id="startRound1FromListBtn" style="align-self:center; margin-top:4px;">📝 Sprawdź się – rozumiem</button>
        </div>`;
      document.getElementById('lessonProgress').textContent = `${lessonCards.length}/${lessonCards.length}`;
      document.getElementById('checkContainer').innerHTML = '';
      document.getElementById('gestureHintNew').innerHTML = '';
      document.getElementById('lessonOptions').innerHTML = '';
      setTimeout(() => {
        const newBtn = document.getElementById('startRound1FromListBtn');
        if (newBtn) { newBtn.addEventListener('click', startRound1); newBtn.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      }, 50);
      const star = document.getElementById('favStarBtn');
      if (star) star.style.display = 'none';
      return;
    }
    const w = lessonCards[idx];
    const key = isSentenceMode ? getWordKey('Sentences', w.es) : getItemKey(w);
    updateFavStar(key);
    document.getElementById('wordQuestionNew').textContent = w.es;
    document.getElementById('answerReveal').textContent = w.pl || '';
    document.getElementById('lessonProgress').textContent = `${idx+1}/${lessonCards.length}`;
    document.getElementById('gestureHintNew').innerHTML = '<div class="gesture-item-new"><span>→</span> Następne</div>';
    document.getElementById('lessonOptions').innerHTML = '';
    speakText(w.es, 'es');

    const card = document.getElementById('flashcardNew');
    card.classList.remove('swipe-left','swipe-right','swipe-up','swipe-down');
    card.style.transform = '';
    function next() {
      let transitionHandled = false;
      card.classList.add('swipe-right');
      const onTransitionEnd = (e) => {
        if (e.target !== card || transitionHandled) return;
        transitionHandled = true;
        card.removeEventListener('transitionend', onTransitionEnd);
        lessonCardIndex++;
        showReviewCard(lessonCardIndex);
      };
      card.addEventListener('transitionend', onTransitionEnd);
      setTimeout(() => { if (!transitionHandled) { transitionHandled=true; card.removeEventListener('transitionend',onTransitionEnd); lessonCardIndex++; showReviewCard(lessonCardIndex); } }, 300);
    }
    card.ontouchstart = e => { card.dataset.sx = e.touches[0].clientX; card.dataset.sy = e.touches[0].clientY; };
    card.ontouchend = e => { const dx = e.changedTouches[0].clientX - parseInt(card.dataset.sx||0); if (Math.abs(dx)>50) next(); };
    card.onclick = next;
  }

  // ---------- RUNDY TESTOWE ----------
  function startRound1() {
    lessonMode = 'test1'; lessonCardIndex = 0; testAnswers1 = new Array(lessonCards.length).fill(null); testRevealed1 = false;
    hintRoundCards1 = []; hintRoundAnswers1 = []; hintRoundIndex1 = 0;
    renderSessionHTML('test1');
    document.getElementById('lessonProgress').textContent = `1/${lessonCards.length}`;
    const w = lessonCards[0];
    const key = isSentenceMode ? getWordKey('Sentences', w.es) : getItemKey(w);
    updateFavStar(key);
    document.getElementById('wordQuestionNew').textContent = w.es;
    document.getElementById('checkContainer').innerHTML = '<button class="check-btn" id="checkAnswerBtn">🔍 Sprawdź</button>';
    document.getElementById('gestureHintNew').innerHTML = `<div class="gesture-item-new" id="gestKnow1"><span>⬅️</span> Rozumiem</div><div class="gesture-item-new" id="gestHint1"><span>⬆️</span> Kojarzę</div><div class="gesture-item-new" id="gestBack1"><span>⬇️</span> Cofnij</div><div class="gesture-item-new" id="gestDont1"><span>➡️</span> Nie umiem</div>`;
    document.getElementById('gestKnow1').addEventListener('click',()=>recordAnswerRound1('know'));
    document.getElementById('gestDont1').addEventListener('click',()=>recordAnswerRound1('dontKnow'));
    document.getElementById('gestHint1').addEventListener('click',()=>recordAnswerRound1('hint'));
    document.getElementById('gestBack1').addEventListener('click',()=>recordAnswerRound1('cofnij'));
    document.getElementById('checkAnswerBtn').addEventListener('click',()=>{ document.getElementById('answerReveal').textContent = lessonCards[lessonCardIndex].pl; testRevealed1 = true; });
    setupGesturesRound1();
  }

  function setupGesturesRound1() {
    const card = document.getElementById('flashcardNew');
    card.classList.remove('swipe-left','swipe-right','swipe-up','swipe-down');
    card.style.transform = '';
    const wrapper = document.getElementById('cardWrapper');
    wrapper.ontouchmove = e => e.preventDefault();
    card.ontouchstart = e => { card.dataset.sx = e.touches[0].clientX; card.dataset.sy = e.touches[0].clientY; };
    card.ontouchend = e => {
      const dx = e.changedTouches[0].clientX - parseInt(card.dataset.sx||0);
      const dy = e.changedTouches[0].clientY - parseInt(card.dataset.sy||0);
      if (Math.abs(dx) < 40 && Math.abs(dy) < 40) return;
      if (Math.abs(dx) > Math.abs(dy)) recordAnswerRound1(dx > 0 ? 'dontKnow' : 'know');
      else recordAnswerRound1(dy > 0 ? 'cofnij' : 'hint');
    };
  }

  function recordAnswerRound1(type) {
    if (type==='cofnij'&&lessonCardIndex>0){ lessonCardIndex--; refreshCardRound1(); return; }
    if (type==='cofnij') return;
    const card=document.getElementById('flashcardNew');
    if (type==='knewBefore'){ card.classList.add('bg-knew-before'); setTimeout(()=>card.classList.remove('bg-knew-before'),400); }
    else { card.classList.add(type==='know'?'bg-correct':type==='dontKnow'?'bg-wrong':'bg-hint'); setTimeout(()=>card.classList.remove('bg-correct','bg-wrong','bg-hint'),400); }
    card.classList.add((type==='know'||type==='knewBefore')?'swipe-left':type==='dontKnow'?'swipe-right':'swipe-up');
    testAnswers1[lessonCardIndex] = type;
    let transitionHandled = false;
    const onTransitionEnd = (e) => { if(e.target!==card||transitionHandled)return; transitionHandled=true; card.removeEventListener('transitionend',onTransitionEnd); lessonCardIndex++; if(lessonCardIndex>=lessonCards.length){ finishRound1(); }else{ refreshCardRound1(); } };
    card.addEventListener('transitionend', onTransitionEnd);
    setTimeout(() => { if(!transitionHandled){ transitionHandled=true; card.removeEventListener('transitionend',onTransitionEnd); lessonCardIndex++; if(lessonCardIndex>=lessonCards.length) finishRound1(); else refreshCardRound1(); } }, 400);
  }

  function refreshCardRound1() {
    const card = document.getElementById('flashcardNew');
    card.classList.remove('swipe-left','swipe-right','swipe-up','swipe-down','bg-correct','bg-wrong','bg-hint','bg-knew-before');
    card.style.transform = ''; card.style.opacity = '1';
    const w = lessonCards[lessonCardIndex];
    const key = isSentenceMode ? getWordKey('Sentences', w.es) : getItemKey(w);
    updateFavStar(key);
    document.getElementById('wordQuestionNew').textContent = w.es;
    document.getElementById('answerReveal').textContent = '';
    document.getElementById('checkContainer').innerHTML = '<button class="check-btn" id="checkAnswerBtn">🔍 Sprawdź</button>';
    document.getElementById('checkAnswerBtn').addEventListener('click', () => {
      document.getElementById('answerReveal').textContent = lessonCards[lessonCardIndex].pl;
      testRevealed1 = true;
    });
    document.getElementById('lessonProgress').textContent = `${lessonCardIndex + 1}/${lessonCards.length}`;
    testRevealed1 = false;
    setupGesturesRound1();
  }

  function finishRound1() {
    hintRoundCards1 = [];
    lessonCards.forEach((w, i) => { if (testAnswers1[i] === 'hint') hintRoundCards1.push(w); });
    if (hintRoundCards1.length) startHintRound1(); else startRound2();
  }

  function startHintRound1() {
    lessonMode = 'hint1';
    hintRoundAnswers1 = new Array(hintRoundCards1.length).fill(null);
    hintRoundIndex1 = 0;
    renderSessionHTML('hint1');
    document.getElementById('lessonProgress').textContent = `Powtórka rozumienia 1/${hintRoundCards1.length}`;
    const w = hintRoundCards1[0];
    const key = isSentenceMode ? getWordKey('Sentences', w.es) : getItemKey(w);
    updateFavStar(key);
    document.getElementById('wordQuestionNew').textContent = w.es;
    document.getElementById('gestureHintNew').innerHTML = `
      <div class="gesture-item-new" id="gestKnow1h"><span>⬅️</span> Rozumiem</div>
      <div class="gesture-item-new" id="gestDont1h"><span>➡️</span> Nie umiem</div>`;
    document.getElementById('gestKnow1h').addEventListener('click', () => recordHintAnswer1('know'));
    document.getElementById('gestDont1h').addEventListener('click', () => recordHintAnswer1('dontKnow'));
    showHintCard1(0);
  }

  function showHintCard1(idx) {
    if (idx >= hintRoundCards1.length) { startRound2(); return; }
    hintRoundIndex1 = idx;
    const w = hintRoundCards1[idx];
    const key = isSentenceMode ? getWordKey('Sentences', w.es) : getItemKey(w);
    updateFavStar(key);
    const card = document.getElementById('flashcardNew');
    card.classList.remove('swipe-left','swipe-right','bg-correct','bg-wrong');
    card.style.transform = ''; card.style.opacity = '1';
    document.getElementById('wordQuestionNew').textContent = w.es;
    document.getElementById('answerReveal').textContent = '';
    document.getElementById('checkContainer').innerHTML = '<button class="check-btn" id="checkAnswerBtn">🔍 Sprawdź</button>';
    document.getElementById('checkAnswerBtn').addEventListener('click', () => {
      document.getElementById('answerReveal').textContent = w.pl;
    });
    document.getElementById('lessonProgress').textContent = `${idx + 1}/${hintRoundCards1.length}`;
    setupHintGestures1();
  }

  function setupHintGestures1() {
    const card = document.getElementById('flashcardNew');
    card.classList.remove('swipe-left','swipe-right');
    document.getElementById('cardWrapper').ontouchmove = e => e.preventDefault();
    card.ontouchstart = e => { card.dataset.sx = e.touches[0].clientX; };
    card.ontouchend = e => {
      const dx = e.changedTouches[0].clientX - parseInt(card.dataset.sx || 0);
      if (Math.abs(dx) < 40) return;
      recordHintAnswer1(dx > 0 ? 'dontKnow' : 'know');
    };
  }

  function recordHintAnswer1(type) {
    const card = document.getElementById('flashcardNew');
    card.classList.add(type === 'know' ? 'bg-correct' : 'bg-wrong');
    card.classList.add(type === 'know' ? 'swipe-left' : 'swipe-right');
    hintRoundAnswers1[hintRoundIndex1] = type;
    let transitionHandled = false;
    const onTransitionEnd = (e) => {
      if (e.target !== card || transitionHandled) return;
      transitionHandled = true;
      card.removeEventListener('transitionend', onTransitionEnd);
      hintRoundIndex1++;
      showHintCard1(hintRoundIndex1);
    };
    card.addEventListener('transitionend', onTransitionEnd);
    setTimeout(() => {
      if (!transitionHandled) {
        transitionHandled = true;
        card.removeEventListener('transitionend', onTransitionEnd);
        hintRoundIndex1++;
        showHintCard1(hintRoundIndex1);
      }
    }, 400);
  }

  function startRound2() {
    lessonMode = 'test2';
    lessonCardIndex = 0;
    testAnswers2 = new Array(lessonCards.length).fill(null);
    testRevealed2 = false;
    hintRoundCards2 = []; hintRoundAnswers2 = []; hintRoundIndex2 = 0;
    renderSessionHTML('test2');
    document.getElementById('lessonProgress').textContent = `1/${lessonCards.length}`;
    const w = lessonCards[0];
    const key = isSentenceMode ? getWordKey('Sentences', w.es) : getItemKey(w);
    updateFavStar(key);
    document.getElementById('wordQuestionNew').textContent = w.pl;
    document.getElementById('checkContainer').innerHTML = '<button class="check-btn" id="checkAnswerBtn">🔍 Sprawdź</button>';
    document.getElementById('gestureHintNew').innerHTML = `
      <div class="gesture-item-new" id="gestKnow2"><span>⬅️</span> Umiem</div>
      <div class="gesture-item-new" id="gestHint2"><span>⬆️</span> Kojarzę</div>
      <div class="gesture-item-new" id="gestBack2"><span>⬇️</span> Cofnij</div>
      <div class="gesture-item-new" id="gestDont2"><span>➡️</span> Nie umiem</div>`;
    document.getElementById('gestKnow2').addEventListener('click', () => recordAnswerRound2('know'));
    document.getElementById('gestDont2').addEventListener('click', () => recordAnswerRound2('dontKnow'));
    document.getElementById('gestHint2').addEventListener('click', () => recordAnswerRound2('hint'));
    document.getElementById('gestBack2').addEventListener('click', () => recordAnswerRound2('cofnij'));
    document.getElementById('checkAnswerBtn').addEventListener('click', () => {
      document.getElementById('answerReveal').textContent = lessonCards[lessonCardIndex].es;
      testRevealed2 = true;
    });
    setupGesturesRound2();
  }

  function setupGesturesRound2() {
    const card = document.getElementById('flashcardNew');
    card.classList.remove('swipe-left','swipe-right','swipe-up','swipe-down');
    card.style.transform = '';
    const wrapper = document.getElementById('cardWrapper');
    wrapper.ontouchmove = e => e.preventDefault();
    card.ontouchstart = e => { card.dataset.sx = e.touches[0].clientX; card.dataset.sy = e.touches[0].clientY; };
    card.ontouchend = e => {
      const dx = e.changedTouches[0].clientX - parseInt(card.dataset.sx || 0);
      const dy = e.changedTouches[0].clientY - parseInt(card.dataset.sy || 0);
      if (Math.abs(dx) < 40 && Math.abs(dy) < 40) return;
      if (Math.abs(dx) > Math.abs(dy)) recordAnswerRound2(dx > 0 ? 'dontKnow' : 'know');
      else recordAnswerRound2(dy > 0 ? 'cofnij' : 'hint');
    };
  }

  function recordAnswerRound2(type) {
    if(type==='cofnij'&&lessonCardIndex>0){ lessonCardIndex--; refreshCardRound2(); return; }
    if(type==='cofnij') return;
    const card=document.getElementById('flashcardNew');
    if(type==='knewBefore'){ card.classList.add('bg-knew-before'); setTimeout(()=>card.classList.remove('bg-knew-before'),400); }
    else { card.classList.add(type==='know'?'bg-correct':type==='dontKnow'?'bg-wrong':'bg-hint'); setTimeout(()=>card.classList.remove('bg-correct','bg-wrong','bg-hint'),400); }
    card.classList.add((type==='know'||type==='knewBefore')?'swipe-left':type==='dontKnow'?'swipe-right':'swipe-up');
    testAnswers2[lessonCardIndex]=type;
    let transitionHandled=false;
    const onTransitionEnd=(e)=>{ if(e.target!==card||transitionHandled)return; transitionHandled=true; card.removeEventListener('transitionend',onTransitionEnd); lessonCardIndex++; if(lessonCardIndex>=lessonCards.length){ finishRound2(); }else{ refreshCardRound2(); } };
    card.addEventListener('transitionend',onTransitionEnd);
    setTimeout(()=>{ if(!transitionHandled){ transitionHandled=true; card.removeEventListener('transitionend',onTransitionEnd); lessonCardIndex++; if(lessonCardIndex>=lessonCards.length) finishRound2(); else refreshCardRound2(); } },400);
  }

  function refreshCardRound2() {
    const card = document.getElementById('flashcardNew');
    card.classList.remove('swipe-left','swipe-right','swipe-up','swipe-down','bg-correct','bg-wrong','bg-hint','bg-knew-before');
    card.style.transform = ''; card.style.opacity = '1';
    const w = lessonCards[lessonCardIndex];
    const key = isSentenceMode ? getWordKey('Sentences', w.es) : getItemKey(w);
    updateFavStar(key);
    document.getElementById('wordQuestionNew').textContent = w.pl;
    document.getElementById('answerReveal').textContent = '';
    document.getElementById('checkContainer').innerHTML = '<button class="check-btn" id="checkAnswerBtn">🔍 Sprawdź</button>';
    document.getElementById('checkAnswerBtn').addEventListener('click', () => {
      document.getElementById('answerReveal').textContent = lessonCards[lessonCardIndex].es;
      testRevealed2 = true;
    });
    document.getElementById('lessonProgress').textContent = `${lessonCardIndex + 1}/${lessonCards.length}`;
    testRevealed2 = false;
    setupGesturesRound2();
  }

  function finishRound2() {
    hintRoundCards2 = [];
    lessonCards.forEach((w, i) => { if (testAnswers2[i] === 'hint') hintRoundCards2.push(w); });
    if (hintRoundCards2.length) startHintRound2(); else showLessonSummary();
  }

  function startHintRound2() {
    lessonMode = 'hint2';
    hintRoundAnswers2 = new Array(hintRoundCards2.length).fill(null);
    hintRoundIndex2 = 0;
    renderSessionHTML('hint2');
    document.getElementById('lessonProgress').textContent = `Powtórka mówienia 1/${hintRoundCards2.length}`;
    const w = hintRoundCards2[0];
    const key = isSentenceMode ? getWordKey('Sentences', w.es) : getItemKey(w);
    updateFavStar(key);
    document.getElementById('wordQuestionNew').textContent = w.pl;
    document.getElementById('gestureHintNew').innerHTML = `
      <div class="gesture-item-new" id="gestKnow2h"><span>⬅️</span> Umiem</div>
      <div class="gesture-item-new" id="gestDont2h"><span>➡️</span> Nie umiem</div>`;
    document.getElementById('gestKnow2h').addEventListener('click', () => recordHintAnswer2('know'));
    document.getElementById('gestDont2h').addEventListener('click', () => recordHintAnswer2('dontKnow'));
    showHintCard2(0);
  }

  function showHintCard2(idx) {
    if (idx >= hintRoundCards2.length) { showLessonSummary(); return; }
    hintRoundIndex2 = idx;
    const w = hintRoundCards2[idx];
    const key = isSentenceMode ? getWordKey('Sentences', w.es) : getItemKey(w);
    updateFavStar(key);
    const card = document.getElementById('flashcardNew');
    card.classList.remove('swipe-left','swipe-right','bg-correct','bg-wrong');
    card.style.transform = ''; card.style.opacity = '1';
    document.getElementById('wordQuestionNew').textContent = w.pl;
    document.getElementById('answerReveal').textContent = '';
    document.getElementById('checkContainer').innerHTML = '<button class="check-btn" id="checkAnswerBtn">🔍 Sprawdź</button>';
    document.getElementById('checkAnswerBtn').addEventListener('click', () => {
      document.getElementById('answerReveal').textContent = w.es;
    });
    document.getElementById('lessonProgress').textContent = `${idx + 1}/${hintRoundCards2.length}`;
    setupHintGestures2();
  }

  function setupHintGestures2() {
    const card = document.getElementById('flashcardNew');
    card.classList.remove('swipe-left','swipe-right');
    document.getElementById('cardWrapper').ontouchmove = e => e.preventDefault();
    card.ontouchstart = e => { card.dataset.sx = e.touches[0].clientX; };
    card.ontouchend = e => {
      const dx = e.changedTouches[0].clientX - parseInt(card.dataset.sx || 0);
      if (Math.abs(dx) < 40) return;
      recordHintAnswer2(dx > 0 ? 'dontKnow' : 'know');
    };
  }

  function recordHintAnswer2(type) {
    const card = document.getElementById('flashcardNew');
    card.classList.add(type === 'know' ? 'bg-correct' : 'bg-wrong');
    card.classList.add(type === 'know' ? 'swipe-left' : 'swipe-right');
    hintRoundAnswers2[hintRoundIndex2] = type;
    let transitionHandled = false;
    const onTransitionEnd = (e) => {
      if (e.target !== card || transitionHandled) return;
      transitionHandled = true;
      card.removeEventListener('transitionend', onTransitionEnd);
      hintRoundIndex2++;
      showHintCard2(hintRoundIndex2);
    };
    card.addEventListener('transitionend', onTransitionEnd);
    setTimeout(() => {
      if (!transitionHandled) {
        transitionHandled = true;
        card.removeEventListener('transitionend', onTransitionEnd);
        hintRoundIndex2++;
        showHintCard2(hintRoundIndex2);
      }
    }, 400);
  }

  // ---------- PODSUMOWANIE LEKCJI ----------
  function reviewSummaryTable() {
    const rows = [];
    lessonCards.forEach((w, i) => {
      const ans1 = testAnswers1[i], ans2 = testAnswers2[i];
      const key = getItemKey(w);
      const it = progress.items[key];
      let days = '';
      if (ans1 === 'know' || ans2 === 'know') {
        const maxLvl = Math.max(it?.esLevel || 0, it?.plLevel || 0);
        days = maxLvl > 0 ? REVIEW_INTERVALS_DAYS[maxLvl - 1] + ' dni' : '1 dzień';
      } else if (ans1 === 'dontKnow' || ans2 === 'dontKnow') {
        days = '1 dzień';
      } else return;
      rows.push(`<tr><td>${w.es}</td><td>${w.pl}</td><td>${days}</td></tr>`);
    });
    if (!rows.length) return '';
    return `<div style="margin-top:16px;max-height:200px;overflow:auto;background:var(--card-bg);border-radius:20px;padding:12px;">
      <strong>📅 Terminy powtórek</strong>
      <table style="width:100%;border-collapse:collapse;margin-top:8px;">
        <tr style="border-bottom:1px solid var(--glass-border);"><th style="text-align:left;">ES</th><th style="text-align:left;">PL</th><th>Za</th></tr>
        ${rows.join('')}
      </table></div>`;
  }

  function showLessonSummary() {
    stopTiming(isReviewSession ? 'review' : 'lesson');
    const rozumiemTotal = testAnswers1.filter(a => a === 'know' || a === 'knewBefore').length + hintRoundAnswers1.filter(a => a === 'know').length;
    const umiemTotal = testAnswers2.filter(a => a === 'know' || a === 'knewBefore').length + hintRoundAnswers2.filter(a => a === 'know').length;
    const totalWords = lessonCards.length, maxScore = totalWords * 2, totalScore = rozumiemTotal + umiemTotal;
    const percentage = Math.round((totalScore / maxScore) * 100);

    let summaryBgColor;
    if (percentage >= 90) summaryBgColor = '#22c55e40';
    else if (percentage >= 70) summaryBgColor = '#eab30840';
    else if (percentage >= 50) summaryBgColor = '#f9731640';
    else summaryBgColor = '#ef444440';

    const dontKnowWords = [], now = new Date(), today = getTodayStr();
    let newlyLearned = 0;

    if (!isSentenceMode && activeLesson?.level !== 'Dialogues' && activeLesson?.level !== 'Stories') {
      if (!progress.dailyLearnedKeys[today]) progress.dailyLearnedKeys[today] = [];
      lessonCards.forEach((w, i) => {
        const key = getItemKey(w);
        if (!progress.items[key]) {
          progress.items[key] = { es: w.es, pl: w.pl, level: w.level || activeLesson.level, esLevel: 0, plLevel: 0, nextReviewEs: null, nextReviewPl: null };
        }
        const it = progress.items[key];
        const ans1 = testAnswers1[i];
        if (ans1 === 'know' || ans1 === 'knewBefore') {
          it.esLevel = Math.min((it.esLevel || 0) + 1, 5);
          it.nextReviewEs = new Date(now.getTime() + REVIEW_INTERVALS_DAYS[it.esLevel - 1] * 86400000).toISOString();
          it.learnedES = true;
          if (!progress.dailyLearnedKeys[today].includes(key + '|es')) progress.dailyLearnedKeys[today].push(key + '|es');
          if (ans1 !== 'knewBefore') newlyLearned++;
        } else if (ans1 === 'dontKnow') {
          it.esLevel = 0; it.nextReviewEs = null; it.learnedES = false;
          if (!progress.failedWordsQueue.includes(key)) progress.failedWordsQueue.push(key);
          dontKnowWords.push(w);
        }
        const ans2 = testAnswers2[i];
        if (ans2 === 'know' || ans2 === 'knewBefore') {
          it.plLevel = Math.min((it.plLevel || 0) + 1, 5);
          it.nextReviewPl = new Date(now.getTime() + REVIEW_INTERVALS_DAYS[it.plLevel - 1] * 86400000).toISOString();
          it.learnedPL = true;
          if (!progress.dailyLearnedKeys[today].includes(key + '|pl')) progress.dailyLearnedKeys[today].push(key + '|pl');
          if (ans2 !== 'knewBefore') newlyLearned++;
        } else if (ans2 === 'dontKnow') {
          it.plLevel = 0; it.nextReviewPl = null; it.learnedPL = false;
          if (!progress.failedWordsQueue.includes(key)) progress.failedWordsQueue.push(key);
          if (!dontKnowWords.some(dw => dw.es === w.es)) dontKnowWords.push(w);
        }
      });
      hintRoundCards1.forEach((w, i) => {
        const key = getItemKey(w); const it = progress.items[key]; if (!it) return;
        if (hintRoundAnswers1[i] === 'know') {
          it.esLevel = Math.min((it.esLevel || 0) + 1, 5);
          it.nextReviewEs = new Date(now.getTime() + REVIEW_INTERVALS_DAYS[it.esLevel - 1] * 86400000).toISOString();
          it.learnedES = true;
          if (!progress.dailyLearnedKeys[today].includes(key + '|es')) progress.dailyLearnedKeys[today].push(key + '|es');
          newlyLearned++;
        } else { it.esLevel = 0; it.nextReviewEs = null; it.learnedES = false; if (!progress.failedWordsQueue.includes(key)) progress.failedWordsQueue.push(key); }
      });
      hintRoundCards2.forEach((w, i) => {
        const key = getItemKey(w); const it = progress.items[key]; if (!it) return;
        if (hintRoundAnswers2[i] === 'know') {
          it.plLevel = Math.min((it.plLevel || 0) + 1, 5);
          it.nextReviewPl = new Date(now.getTime() + REVIEW_INTERVALS_DAYS[it.plLevel - 1] * 86400000).toISOString();
          it.learnedPL = true;
          if (!progress.dailyLearnedKeys[today].includes(key + '|pl')) progress.dailyLearnedKeys[today].push(key + '|pl');
          newlyLearned++;
        } else { it.plLevel = 0; it.nextReviewPl = null; it.learnedPL = false; if (!progress.failedWordsQueue.includes(key)) progress.failedWordsQueue.push(key); }
      });
    }

    if (reviewType === 'scheduled') {
      lessonCards.forEach((w, i) => {
        const key = getItemKey(w); const it = progress.items[key]; if (!it) return;
        if (testAnswers1[i] !== 'dontKnow' && testAnswers2[i] !== 'dontKnow') { it.nextReviewEs = null; it.nextReviewPl = null; }
      });
      hintRoundCards1.forEach((w, i) => { const key = getItemKey(w); const it = progress.items[key]; if (!it) return; if (hintRoundAnswers1[i] !== 'dontKnow') it.nextReviewEs = null; });
      hintRoundCards2.forEach((w, i) => { const key = getItemKey(w); const it = progress.items[key]; if (!it) return; if (hintRoundAnswers2[i] !== 'dontKnow') it.nextReviewPl = null; });
    }

    if (reviewType === 'failed') {
      const keysToKeep = new Set();
      lessonCards.forEach((w, i) => { if (testAnswers1[i] === 'dontKnow' || testAnswers2[i] === 'dontKnow') keysToKeep.add(getItemKey(w)); });
      hintRoundCards1.forEach((w, i) => { if (hintRoundAnswers1[i] === 'dontKnow') keysToKeep.add(getItemKey(w)); });
      hintRoundCards2.forEach((w, i) => { if (hintRoundAnswers2[i] === 'dontKnow') keysToKeep.add(getItemKey(w)); });
      progress.failedWordsQueue = progress.failedWordsQueue.filter(k => keysToKeep.has(k));
    }

    progress.wordsLearnedCount += newlyLearned;
    if (!progress.dailyStats[today]) progress.dailyStats[today] = { rozumiem: 0, umiem: 0 };
    const uniqueRozToday = new Set(progress.dailyLearnedKeys[today]?.filter(k => k.endsWith('|es')).map(k => k.replace('|es','')) || []);
    const uniqueUmiToday = new Set(progress.dailyLearnedKeys[today]?.filter(k => k.endsWith('|pl')).map(k => k.replace('|pl','')) || []);
    progress.dailyStats[today].rozumiem = uniqueRozToday.size;
    progress.dailyStats[today].umiem = uniqueUmiToday.size;
    if (!progress.sessionHistory.includes(today)) progress.sessionHistory.push(today);
    updateProgressHistory();
    saveProgress();

    const screen = document.getElementById('learnScreen');
    screen.innerHTML = `
      <div style="text-align:center;padding:20px 0;background:${summaryBgColor};border-radius:28px;">
        <h3>📊 Podsumowanie lekcji</h3>
        <p>${activeLesson.category} (${activeLesson.level})</p>
        <div style="display:flex;gap:20px;justify-content:center;margin:20px 0;">
          <div class="summary-card"><div class="summary-value">${rozumiemTotal}</div><div class="summary-label">Rozumiem 👂</div></div>
          <div class="summary-card"><div class="summary-value">${umiemTotal}</div><div class="summary-label">Umiem 🗣️</div></div>
        </div>
        <p style="font-size:1.1rem;font-weight:600;">Wynik: ${percentage}% (${totalScore}/${maxScore})</p>
        ${dontKnowWords.length ? `<div style="margin:16px;text-align:left;max-height:200px;overflow:auto;background:var(--card-bg);padding:12px;border-radius:20px;"><strong>Do powtórki:</strong><ul>${dontKnowWords.map(w => `<li>${w.es} – ${w.pl}</li>`).join('')}</ul></div>` : ''}
        ${reviewSummaryTable()}
        <div style="margin-top:20px;">
          ${isReviewSession ? '<button class="back-to-lessons-btn" id="backToReviewsBtn">← Wróć do powtórek</button>' : '<button class="back-to-lessons-btn" id="backToLessonsAfterSummary">← Wróć do nauki</button>'}
        </div>
      </div>`;
    if (isReviewSession) document.getElementById('backToReviewsBtn').addEventListener('click', () => showScreen('review'));
    else document.getElementById('backToLessonsAfterSummary').addEventListener('click', () => { activeLesson = null; lessonMode = 'idle'; showScreen('learn'); });
    updateDailyProgressBar();
  }

  // ========== POWTÓRKI ==========
  function renderReviewTab() {
    const todayStr = getTodayStr();
    const failedWords = progress.failedWordsQueue.map(key => progress.items[key]).filter(i => i);
    const dueWords = Object.values(progress.items).filter(item => {
      if (!item) return false;
      const esDue = item.nextReviewEs && item.nextReviewEs.slice(0,10) <= todayStr;
      const plDue = item.nextReviewPl && item.nextReviewPl.slice(0,10) <= todayStr;
      return (esDue || plDue);
    });

    const screen = document.getElementById('reviewScreen');
    if (!screen) return;
    screen.innerHTML = `
      <h3 style="margin-bottom:20px;">🔄 Powtórki</h3>
      <div class="glass" style="padding:20px; margin-bottom:16px;">
        <h4>❌ Nie umiem (do natychmiastowej powtórki)</h4>
        <p style="margin:8px 0;">Liczba słów: <strong>${failedWords.length}</strong></p>
        <button class="glass-btn primary start-review-btn" data-type="failed" ${failedWords.length === 0 ? 'disabled' : ''}>Rozpocznij powtórkę</button>
      </div>
      <div class="glass" style="padding:20px;">
        <h4>📅 Zaplanowane powtórki (spaced repetition)</h4>
        <p style="margin:8px 0;">Liczba słów do przejrzenia: <strong>${dueWords.length}</strong></p>
        <button class="glass-btn primary start-review-btn" data-type="scheduled" ${dueWords.length === 0 ? 'disabled' : ''}>Rozpocznij powtórkę</button>
      </div>
    `;

    screen.querySelectorAll('.start-review-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const type = e.target.dataset.type;
        if (type === 'failed' && failedWords.length > 0) {
          startCustomReview(failedWords, 'Powtórka: nie umiem');
        } else if (type === 'scheduled' && dueWords.length > 0) {
          setActiveLesson(dueWords, 'Powtórka zaplanowana', 'Review', true);
          reviewType = 'scheduled';
        }
      });
    });
  }

  // ---------- USTAWIENIA GŁOSU ----------
  function populateVoiceLists() {
    const esSelect = document.getElementById('voiceEsSelect');
    const plSelect = document.getElementById('voicePlSelect');
    if (!esSelect || !plSelect) return;
    const voices = speechSynthesis.getVoices();
    availableVoices = voices;
    const esVoices = voices.filter(v => v.lang.includes('es'));
    const plVoices = voices.filter(v => v.lang.includes('pl'));
    esSelect.innerHTML = esVoices.map((v,i) => `<option value="${i}">${v.name} (${v.lang})</option>`).join('');
    plSelect.innerHTML = plVoices.map((v,i) => `<option value="${i}">${v.name} (${v.lang})</option>`).join('');
    if (progress.voiceEsIndex !== null && esSelect.options[progress.voiceEsIndex]) esSelect.value = progress.voiceEsIndex;
    if (progress.voicePlIndex !== null && plSelect.options[progress.voicePlIndex]) plSelect.value = progress.voicePlIndex;
  }

  document.getElementById('saveVoiceSettingsBtn')?.addEventListener('click', () => {
    progress.voiceEsIndex = parseInt(document.getElementById('voiceEsSelect').value);
    progress.voicePlIndex = parseInt(document.getElementById('voicePlSelect').value);
    saveProgress();
    alert('Ustawienia głosu zapisane!');
  });

  speechSynthesis.onvoiceschanged = () => { if (document.getElementById('voiceEsSelect')) populateVoiceLists(); };
  setTimeout(() => { if (document.getElementById('voiceEsSelect')) populateVoiceLists(); }, 200);
  window.addEventListener('load', () => { if (document.getElementById('voiceEsSelect')) populateVoiceLists(); });

  function speakText(text, lang = 'es', rate = 1) {
    const voices = speechSynthesis.getVoices();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate;
    if (lang === 'es') {
      const esVoices = voices.filter(v => v.lang.includes('es'));
      if (progress.voiceEsIndex !== null && esVoices[progress.voiceEsIndex]) u.voice = esVoices[progress.voiceEsIndex];
      else if (esVoices.length) u.voice = esVoices[0];
      u.lang = 'es-ES';
    } else if (lang === 'pl') {
      const plVoices = voices.filter(v => v.lang.includes('pl'));
      if (progress.voicePlIndex !== null && plVoices[progress.voicePlIndex]) u.voice = plVoices[progress.voicePlIndex];
      else if (plVoices.length) u.voice = plVoices[0];
      u.lang = 'pl-PL';
    }
    return new Promise(resolve => { u.onend = resolve; u.onerror = resolve; speechSynthesis.speak(u); });
  }

  // ---------- ULUBIONE ----------
  function renderFavorites() {
    const cont = document.getElementById('favoritesList');
    const items = progress.favorites.map(k => progress.items[k]).filter(i => i);
    cont.innerHTML = items.length ? items.map(i => `<div class="favorite-item"><span>${i.es} – ${i.pl}</span><button class="remove-favorite" data-key="${getWordKey(i.level, i.es)}">✕</button></div>`).join('')
      : '<p class="message">Brak ulubionych.</p>';
    document.querySelectorAll('.remove-favorite').forEach(b => b.addEventListener('click', (e) => {
      progress.favorites = progress.favorites.filter(k => k !== e.target.dataset.key); saveProgress(); renderFavorites();
    }));
  }

  // ---------- DODAWANIE SŁÓWEK ----------
  document.getElementById('saveNewWordBtn')?.addEventListener('click', () => {
    const es = document.getElementById('newWordEs').value.trim();
    const pl = document.getElementById('newWordPl').value.trim();
    if (!es || !pl) return;
    if (!VOCAB_DB.Custom) VOCAB_DB.Custom = [];
    VOCAB_DB.Custom.push({ es, pl, category: 'Własne' });
    progress.items[getWordKey('Custom', es)] = { es, pl, level: 'Custom', esLevel: 0, plLevel: 0, nextReviewEs: null, nextReviewPl: null };
    document.getElementById('addWordMessage').textContent = '✅ Dodano!';
    document.getElementById('newWordEs').value = ''; document.getElementById('newWordPl').value = '';
    saveProgress();
  });

  // ---------- SŁUCHANIE ----------
  let listenQueue = [], listenIndex = 0, isListening = false, listenTimeout = null;

  function startListening() {
    if (isListening) return;
    const src = document.getElementById('listenSourceSelect').value;
    let words = [];
    if (src === 'favorites') words = progress.favorites.map(k => progress.items[k]).filter(i => i);
    else if (src === 'difficult') words = progress.failedWordsQueue.map(k => progress.items[k]).filter(i => i);
    else if (src === 'lesson') {
      const lessonId = document.getElementById('listenLessonSelect').value;
      const lesson = allLessons.find(l => l.id === lessonId);
      if (!lesson) { alert('Nie wybrano lekcji'); return; }
      words = lesson.words.map(w => ({ ...w, level: lesson.level }));
    } else {
      const lvl = document.getElementById('listenLevelSelect').value;
      const cat = document.getElementById('listenCategorySelect').value;
      const all = (VOCAB_DB[lvl] || []).map(w => ({ ...w, level: lvl }));
      words = cat === 'Wszystkie' ? all : all.filter(w => w.category === cat);
    }
    if (!words.length) { alert('Brak słówek'); return; }
    listenQueue = shuffleArray(words); listenIndex = 0; isListening = true;
    document.getElementById('startListenBtn').disabled = true;
    document.getElementById('stopListenBtn').disabled = false;
    startTiming('listen');
    playNextListenWord();
  }

  function stopListening() {
    isListening = false;
    if (listenTimeout) clearTimeout(listenTimeout);
    speechSynthesis.cancel();
    stopListenTiming();
    document.getElementById('startListenBtn').disabled = false;
    document.getElementById('stopListenBtn').disabled = true;
    document.getElementById('listenNowPlaying').innerHTML = `<div class="listen-current-es">—</div><div class="listen-current-pl">—</div><div class="listen-progress">Zatrzymano</div>`;
  }

  async function playNextListenWord() {
    if (!isListening || listenIndex >= listenQueue.length) { stopListening(); return; }
    const item = listenQueue[listenIndex];
    const rateSelect = document.getElementById('listenRateSelect');
    const rate = rateSelect ? parseFloat(rateSelect.value) : 1;
    document.getElementById('listenNowPlaying').innerHTML = `
      <div class="listen-current-es">${item.es}</div>
      <div class="listen-current-pl">${item.pl || ''}</div>
      <div class="listen-progress">${listenIndex + 1} / ${listenQueue.length} słów</div>
    `;
    await speakText(item.es, 'es', rate);
    if (!isListening) return;
    if (item.pl) { await new Promise(r => setTimeout(r, 500)); await speakText(item.pl, 'pl', rate); }
    listenIndex++;
    listenTimeout = setTimeout(() => playNextListenWord(), 800);
  }

  document.getElementById('listenSourceSelect')?.addEventListener('change', e => {
    const val = e.target.value;
    document.getElementById('listenCategoryPanel').style.display = val === 'category' ? 'block' : 'none';
    document.getElementById('listenLessonPanel').style.display = val === 'lesson' ? 'block' : 'none';
  });

  document.getElementById('startListenBtn')?.addEventListener('click', startListening);
  document.getElementById('stopListenBtn')?.addEventListener('click', stopListening);

  // ---------- TESTY 50-SŁÓWKOWE ----------
  function generateTestFromLastMastered(count) {
    const usedKeys = new Set(progress.usedInTestKeys || []);
    const available = Object.values(progress.items).filter(i => i.learnedES && i.learnedPL && !usedKeys.has(getWordKey(i.level, i.es)));
    if (available.length < count) { alert(`Potrzebujesz ${count} nowych opanowanych słówek. Masz tylko ${available.length}.`); return; }
    const selected = shuffleArray(available).slice(0, count);
    const test = {
      id: Date.now() + '-' + Math.random().toString(36).substr(2, 5),
      title: `Test #${progress.savedTests.length + 1}`,
      createdAt: new Date().toISOString(),
      words: selected.map(item => ({ es: item.es, pl: item.pl, level: item.level })),
      bestScore: null, lastScore: null, attempts: 0
    };
    progress.savedTests.push(test);
    selected.forEach(item => progress.usedInTestKeys.push(getWordKey(item.level, item.es)));
    saveProgress();
    renderTestsList();
    updateTestsInfo();
    alert(`🎉 Nowy test "${test.title}" utworzony!`);
  }

  function updateTestsInfo() {
    const usedKeys = new Set(progress.usedInTestKeys || []);
    const available = Object.values(progress.items).filter(i => i.learnedES && i.learnedPL && !usedKeys.has(getWordKey(i.level, i.es)));
    document.getElementById('masteredCount').textContent = getMasteredWordsCount();
    document.getElementById('nextTestCount').textContent = Math.max(0, 50 - available.length);
    document.getElementById('generateNewTestBtn').disabled = available.length < 50;
  }

  function renderTestsList() {
    const container = document.getElementById('testsList');
    if (progress.savedTests.length === 0) { container.innerHTML = '<p class="message">Brak testów. Opanuj 50 nowych słówek.</p>'; return; }
    const tests = [...progress.savedTests].reverse();
    container.innerHTML = tests.map(test => {
      const date = new Date(test.createdAt).toLocaleDateString('pl-PL');
      const score = test.bestScore !== null ? `${test.bestScore}/${test.words.length}` : '—';
      return `<div class="test-item" data-test-id="${test.id}">
        <div class="test-item-info"><div class="test-item-title">${test.title}</div><div class="test-item-date">${date} • ${test.words.length} słów</div></div>
        <div class="test-item-score">${score}</div>
        <div class="test-item-actions"><button class="delete-test-btn" data-delete-id="${test.id}">🗑️</button></div></div>`;
    }).join('');
    document.querySelectorAll('.test-item').forEach(el => el.addEventListener('click', e => { if (!e.target.classList.contains('delete-test-btn')) openTest(el.dataset.testId); }));
    document.querySelectorAll('.delete-test-btn').forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      if (confirm('Usunąć test?')) { progress.savedTests = progress.savedTests.filter(t => t.id !== btn.dataset.deleteId); saveProgress(); renderTestsList(); updateTestsInfo(); }
    }));
  }

  let currentTestId = null, currentTestAnswers = [];
  function openTest(id) {
    const test = progress.savedTests.find(t => t.id === id);
    if (!test) return;
    currentTestId = id;
    currentTestAnswers = new Array(test.words.length).fill(null);
    showScreen('testSolve');
    document.getElementById('testTitle').textContent = test.title;
    renderTestQuestion(0);
  }

  function renderTestQuestion(idx) {
    const test = progress.savedTests.find(t => t.id === currentTestId);
    if (idx >= test.words.length) { finishTest(); return; }
    const item = test.words[idx];
    const dir = Math.random() > 0.5 ? 'es-pl' : 'pl-es';
    const qText = dir === 'es-pl' ? item.es : item.pl;
    const correct = dir === 'es-pl' ? item.pl : item.es;
    const first = correct.charAt(0).toLowerCase();
    let pool = Object.values(progress.items).filter(i => (dir === 'es-pl' ? i.pl : i.es).charAt(0).toLowerCase() === first).map(i => dir === 'es-pl' ? i.pl : i.es).filter(a => a !== correct);
    while (pool.length < 3) {
      const rand = Object.values(progress.items)[Math.floor(Math.random() * Object.keys(progress.items).length)];
      const ans = dir === 'es-pl' ? rand.pl : rand.es;
      if (!pool.includes(ans) && ans !== correct) pool.push(ans);
    }
    const opts = shuffleArray([correct, ...shuffleArray(pool).slice(0, 3)]);
    const cont = document.getElementById('testSolveContainer');
    cont.innerHTML = `<div class="test-card"><div class="test-question">${qText}</div><div class="test-options">${opts.map((o, i) => `<div class="test-option" data-opt="${i}">${o}</div>`).join('')}</div><div style="text-align:center;margin-top:16px;">${idx + 1}/${test.words.length}</div></div>`;
    cont.querySelectorAll('.test-option').forEach(o => o.addEventListener('click', () => {
      cont.querySelectorAll('.test-option').forEach(oo => oo.classList.remove('selected'));
      o.classList.add('selected');
      currentTestAnswers[idx] = o.textContent;
    }));
    const btn = document.createElement('button');
    btn.className = 'test-submit';
    btn.textContent = idx === test.words.length - 1 ? 'Zakończ test' : 'Następne pytanie';
    btn.onclick = () => { if (currentTestAnswers[idx] === null) alert('Wybierz odpowiedź!'); else renderTestQuestion(idx + 1); };
    cont.appendChild(btn);
  }

  function finishTest() {
    const test = progress.savedTests.find(t => t.id === currentTestId);
    const correct = test.words.filter((w, i) => currentTestAnswers[i] === w.pl || currentTestAnswers[i] === w.es).length;
    test.attempts++; test.lastScore = correct;
    if (test.bestScore === null || correct > test.bestScore) test.bestScore = correct;
    saveProgress();
    const cont = document.getElementById('testSolveContainer');
    cont.innerHTML = `<div class="test-result glass"><h2>Wynik: ${correct}/${test.words.length}</h2><p>${(correct / test.words.length * 100).toFixed(0)}%</p><p>Najlepszy: ${test.bestScore}/${test.words.length}</p>
      <button class="test-submit" id="retakeTestBtn">Powtórz</button><button class="glass-btn" id="backToTestsFromResultBtn">Wróć</button></div>`;
    document.getElementById('retakeTestBtn').onclick = () => { currentTestAnswers = new Array(test.words.length).fill(null); renderTestQuestion(0); };
    document.getElementById('backToTestsFromResultBtn').onclick = () => showScreen('tests');
  }

  // ---------- STATYSTYKI ----------
  let weeklyChart = null;

  function updateStatsScreen() {
    const today = getTodayStr();
    const todayKeys = progress.dailyLearnedKeys[today] || [];
    const uniqueTodayLearned = new Set(todayKeys.map(k => k.replace('|es', '').replace('|pl', '')));
    document.getElementById('statLearnedToday').textContent = uniqueTodayLearned.size;
    document.getElementById('statKnownTotal').textContent = Object.values(progress.items).filter(i => i.learnedPL).length;
    document.getElementById('statHintTotal').textContent = Object.values(progress.items).filter(i => i.learnedES).length;
    const hintLabel = document.querySelector('#statsScreen .stat-card:nth-child(3) .stat-label');
    if (hintLabel) hintLabel.textContent = 'rozumiem łącznie';
    document.getElementById('statStreak').textContent = (() => {
      const s = [...progress.sessionHistory].sort().reverse(); let streak = 0;
      const now = new Date();
      for (let i = 0; i < s.length; i++) { if (s[i] === new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10)) streak++; else break; }
      return streak;
    })();
    document.getElementById('totalLessonTime').textContent = formatTime(progress.totalLessonTime || 0);
    document.getElementById('totalReviewTime').textContent = formatTime(progress.totalReviewTime || 0);
    document.getElementById('totalListenTime').textContent = formatTime(progress.totalListenTime || 0);
    document.getElementById('avgTimePerWord').textContent = progress.wordsLearnedCount ? formatTime(Math.round(progress.totalLessonTime / progress.wordsLearnedCount)) : '—';

    let total7 = 0, count7 = 0, total30 = 0, count30 = 0; const now = new Date();
    Object.entries(progress.dailyStats).forEach(([d, s]) => {
      const diff = Math.floor((now - new Date(d)) / 86400000);
      if (diff >= 0 && diff < 7) { total7 += (s.rozumiem || 0) + (s.umiem || 0); count7++; }
      if (diff >= 0 && diff < 30) { total30 += (s.rozumiem || 0) + (s.umiem || 0); count30++; }
    });
    document.getElementById('statAvg7').textContent = count7 ? Math.round(total7 / count7) : '—';
    document.getElementById('statAvg30').textContent = count30 ? Math.round(total30 / count30) : '—';

    let longest = 0, cur = 1; const sorted = [...progress.sessionHistory].sort();
    for (let i = 1; i < sorted.length; i++) {
      if ((new Date(sorted[i]) - new Date(sorted[i-1])) / 86400000 === 1) cur++;
      else { longest = Math.max(longest, cur); cur = 1; }
    }
    longest = Math.max(longest, cur); progress.longestStreak = longest;
    document.getElementById('statLongestStreak').textContent = longest;
    document.getElementById('statTotalSessions').textContent = progress.sessionHistory.length;

    renderCalendar(); updateSummaries(); renderWeeklyChart(); renderProgressChart();
  }

  function renderCalendar() {
    const g = document.getElementById('calendarGrid'), now = new Date(), y = now.getFullYear(), m = now.getMonth();
    const first = new Date(y, m, 1).getDay() || 7, days = new Date(y, m + 1, 0).getDate();
    let h = '';
    for (let i = 1; i < first; i++) h += '<div class="day-cell"></div>';
    for (let d = 1; d <= days; d++) {
      const s = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      h += `<div class="day-cell ${progress.sessionHistory.includes(s) ? 'studied' : ''}">${d}</div>`;
    }
    g.innerHTML = h;
  }

  function updateSummaries() {
    const now = new Date(), ws = new Date(now); ws.setDate(now.getDate() - (now.getDay() || 7) + 1);
    const ms = new Date(now.getFullYear(), now.getMonth(), 1); let w = 0, m = 0;
    Object.entries(progress.dailyStats).forEach(([d, s]) => { const date = new Date(d); if (date >= ws) w += (s.rozumiem || 0) + (s.umiem || 0); if (date >= ms) m += (s.rozumiem || 0) + (s.umiem || 0); });
    document.getElementById('weeklySummary').textContent = `${w} słów`;
    document.getElementById('monthlySummary').textContent = `${m} słów`;
  }

  function renderWeeklyChart() {
    const ctx = document.getElementById('weeklyChart')?.getContext('2d');
    if (!ctx) return;
    if (weeklyChart) weeklyChart.destroy();
    const labels = [], data = [], now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const s = d.toISOString().slice(0, 10);
      labels.push(s.slice(5));
      data.push((progress.dailyStats[s]?.rozumiem || 0) + (progress.dailyStats[s]?.umiem || 0));
    }
    weeklyChart = new Chart(ctx, {
      type: 'bar', data: { labels, datasets: [{ label: 'Poznane', data, backgroundColor: '#86efac' }] },
      options: { responsive: true, plugins: { legend: { display: false } } }
    });
  }

  function renderProgressChart() {
    const ctx = document.getElementById('progressChart')?.getContext('2d');
    if (!ctx) return;
    if (window.progressLineChart) window.progressLineChart.destroy();
    const data = progress.progressHistory || [];
    window.progressLineChart = new Chart(ctx, {
      type: 'line', data: { labels: data.map(e => e.date.slice(5)), datasets: [{ label: 'Słowa opanowane', data: data.map(e => e.totalLearned), borderColor: '#e11d48', backgroundColor: 'rgba(225,29,72,0.1)', fill: true, tension: 0.3, pointRadius: 2 }] },
      options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
    });
  }

  // ---------- OSIĄGNIĘCIA ----------
  const ACHIEVEMENTS = [
    { id: 'first50', name: 'Pierwsze 50', desc: 'Poznaj 50 słówek', icon: '🌱', goal: 50 },
    { id: 'first100', name: 'Setka', desc: 'Poznaj 100 słówek', icon: '🌿', goal: 100 },
    { id: 'first500', name: 'Poliglota', desc: 'Poznaj 500 słówek', icon: '🌳', goal: 500 },
    { id: 'streak7', name: 'Tydzień z hiszpańskim', desc: 'Ucz się 7 dni z rzędu', icon: '🔥', check: () => {
        const s = [...progress.sessionHistory].sort().reverse();
        let st = 0;
        const now = new Date();
        for (let i = 0; i < s.length; i++) {
          if (s[i] === new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10)) st++;
          else break;
        }
        return st >= 7;
      }
    }
  ];

  function checkAchievements() {
    const known = Object.values(progress.items).filter(i => (i.esLevel || 0) >= 3 && (i.plLevel || 0) >= 3).length;
    ACHIEVEMENTS.forEach(a => {
      if (progress.achievements[a.id]) return;
      let u = false;
      if (a.goal) u = known >= a.goal;
      else if (a.check) u = a.check();
      if (u) progress.achievements[a.id] = true;
    });
    saveProgress();
  }

  function renderAchievements() {
    const c = document.getElementById('achievementsList');
    c.innerHTML = ACHIEVEMENTS.map(a => {
      const u = progress.achievements[a.id];
      return `<div class="achievement-item ${u ? 'unlocked' : ''}">
        <div class="achievement-icon">${a.icon}</div>
        <div class="achievement-info"><div class="achievement-name">${a.name}</div><div class="achievement-desc">${a.desc}</div></div>
        <div>${u ? '✅' : '🔒'}</div>
      </div>`;
    }).join('');
  }

  // ---------- EKRANY ----------
  function showScreen(id) {
    if (id === 'learn') { activeLesson = null; lessonMode = 'idle'; isReviewSession = false; reviewType = ''; lessonCards = []; }
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const el = document.getElementById(id + 'Screen');
    if (el) el.classList.add('active');
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.screen === id));
    if (id === 'learn') renderLearnSelector();
    if (id === 'sentences') renderSentencesTab();
    if (id === 'dialogues') renderDialoguesTab();
    if (id === 'stories') renderStoriesTab();
    if (id === 'stats') updateStatsScreen();
    if (id === 'verbs' && window.renderVerbsList) window.renderVerbsList();
    if (id === 'favorites') renderFavorites();
    if (id === 'tests') { updateTestsInfo(); renderTestsList(); }
    if (id === 'achievements') renderAchievements();
    if (id === 'settings') { populateVoiceLists(); renderSettingsDailyGoal(); }
    if (id === 'review') renderReviewTab();
  }

  function renderLearnSelector() {
    const screen = document.getElementById('learnSelectorScreen');
    if (!screen) return;
    const mastered = getMasteredWordsCount();
    const btnSent = document.getElementById('btnSentences'), btnDia = document.getElementById('btnDialogues'), btnSto = document.getElementById('btnStories'), btnTes = document.getElementById('btnTests');
    if (btnSent) { if (mastered >= 20) { btnSent.disabled = false; btnSent.innerHTML = '📝 Zdania'; } else { btnSent.innerHTML = `📝 Zdania <span class="unlock-info">(od ${20 - mastered} słów)</span>`; } }
    if (btnDia) { if (mastered >= 100) { btnDia.disabled = false; btnDia.innerHTML = '💬 Dialogi'; } else { btnDia.innerHTML = `💬 Dialogi <span class="unlock-info">(od ${100 - mastered} słów)</span>`; } }
    if (btnSto) { if (mastered >= 500) { btnSto.disabled = false; btnSto.innerHTML = '📖 Opowiadania'; } else { btnSto.innerHTML = `📖 Opowiadania <span class="unlock-info">(od ${500 - mastered} słów)</span>`; } }
    if (btnTes) {
      const usedKeys = new Set(progress.usedInTestKeys || []);
      const avail = Object.values(progress.items).filter(i => i.learnedES && i.learnedPL && !usedKeys.has(getWordKey(i.level, i.es)));
      if (avail.length >= 50) { btnTes.disabled = false; btnTes.innerHTML = '📝 Testy'; } else { btnTes.innerHTML = `📝 Testy <span class="unlock-info">(od ${50 - avail.length} nowych słów)</span>`; }
    }
    document.querySelectorAll('.learn-option-btn').forEach(b => b.addEventListener('click', () => { if (b.disabled) return; const mode = b.dataset.mode; if (mode === 'words') { showLessonList(); showScreen('learn'); } else showScreen(mode); }));
    screen.classList.add('active');
  }

  function renderSentencesTab() {
    const screen = document.getElementById('sentencesScreen');
    if (!screen) return;
    const mastered = getMasteredWordsCount();
    if (mastered < 20) {
      screen.innerHTML = `<div class="glass" style="padding:20px;text-align:center"><h3>🔒 Tryb zdań</h3><p>Opanuj 20 słówek, aby odblokować pierwszą lekcję zdań.</p><p>Aktualnie opanowano: <strong>${mastered}</strong>/20</p></div>`;
      return;
    }
    const allSentences = window.zdaniaA1 || [];
    const setsCount = Math.min(Math.floor(mastered / 20), Math.floor(allSentences.length / 5));
    let html = '<h3>📝 Lekcje zdań</h3><div class="lessons-list">';
    for (let i = 0; i < setsCount; i++) {
      const chunk = allSentences.slice(i * 5, (i + 1) * 5);
      html += `<div class="lesson-card" data-sentence-idx="${i}">
        <div><div class="lesson-title">Zdania z puli ${i * 20 + 1}–${(i + 1) * 20} słówek</div>
        <div class="lesson-meta">${chunk.length} zdań</div></div><span>→</span></div>`;
    }
    html += '</div>';
    screen.innerHTML = html;
    document.querySelectorAll('[data-sentence-idx]').forEach(card => {
      card.addEventListener('click', () => {
        const idx = parseInt(card.dataset.sentenceIdx);
        const chunk = allSentences.slice(idx * 5, (idx + 1) * 5);
        startSentenceLesson(chunk, `Zdania ${idx + 1}`);
      });
    });
  }

  // ---------- USTAWIENIA – CEL DZIENNY ----------
  function renderSettingsDailyGoal() {
    const settingsScreen = document.getElementById('settingsScreen');
    const oldPanel = document.getElementById('dailyGoalSettingsPanel');
    if (oldPanel) oldPanel.remove();
    const panel = document.createElement('div');
    panel.id = 'dailyGoalSettingsPanel';
    panel.className = 'listen-source glass';
    panel.style.marginTop = '20px';
    panel.innerHTML = `
      <h4 style="margin-bottom:12px;">🎯 Wyznacz cel dzienny</h4>
      <p style="color:var(--text-secondary);margin-bottom:12px;">Ile nowych słówek dziennie?</p>
      <div class="goal-options" style="display:flex;gap:10px;justify-content:center;margin-bottom:16px;">
        ${[5,10,15,20,30].map(g => `<button class="goal-btn settings-goal-btn ${progress.dailyGoal === g ? 'selected' : ''}" data-goal="${g}" style="width:56px;height:56px;font-size:1.2rem;">${g}</button>`).join('')}
      </div>
      <button id="saveSettingsGoalBtn" class="glass-btn primary">Zapisz cel</button>`;
    settingsScreen.appendChild(panel);
    panel.querySelectorAll('.settings-goal-btn').forEach(btn => btn.addEventListener('click', () => { panel.querySelectorAll('.settings-goal-btn').forEach(b => b.classList.remove('selected')); btn.classList.add('selected'); }));
    document.getElementById('saveSettingsGoalBtn').addEventListener('click', () => { const s = panel.querySelector('.settings-goal-btn.selected'); if (s) { progress.dailyGoal = parseInt(s.dataset.goal); saveProgress(); updateDailyProgressBar(); alert('✅ Cel dzienny zapisany!'); } });
  }

  // ---------- PRZYPOMNIENIA ----------
  document.getElementById('reminderEnabled').checked = progress.reminder.enabled;
  document.getElementById('reminderTime').value = progress.reminder.time;
  document.getElementById('saveReminderBtn')?.addEventListener('click', () => { if (Notification.permission!=='granted') Notification.requestPermission().then(p=>{ if(p==='granted') saveReminder(); }); else saveReminder(); });
  function saveReminder(){ progress.reminder.enabled = document.getElementById('reminderEnabled').checked; progress.reminder.time = document.getElementById('reminderTime').value; saveProgress(); alert('Zapisano!'); }

  // ---------- NAWIGACJA ----------
  document.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => showScreen(b.dataset.screen)));
  document.getElementById('exportDataBtn')?.addEventListener('click', () => { const b=new Blob([JSON.stringify(progress,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=`hiszpanski_${getTodayStr()}.json`; a.click(); });
  document.getElementById('resetProgress')?.addEventListener('click', () => { if(confirm('Usunąć postęp?')){ localStorage.removeItem(STORAGE_KEY); location.reload(); } });
  document.getElementById('generateNewTestBtn')?.addEventListener('click', () => generateTestFromLastMastered(50));
  document.getElementById('backToTestsBtn')?.addEventListener('click', () => showScreen('tests'));

  // ---------- START ----------
  function init(){ initTheme(); loadProgress(); availableVoices = speechSynthesis.getVoices(); }
  init();
})();