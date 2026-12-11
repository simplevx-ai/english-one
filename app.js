// 하루 영어 한 문장 — 하루에 새 문장 하나, 듣기·따라 말하기·퀴즈. 기록은 이 폰(localStorage)에만 저장.
const APP_VERSION = '1.0.0';
const KEY = 'eng1-state';
const N = SENTENCES.length;
const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function dayStr(d = new Date()) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function load() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { s = {}; }
  return Object.assign({ seen: [], lastDay: '', cur: -1, done: {}, stars: [], wrong: {}, voice: '', rate: 0.9 }, s);
}
let S = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

// 날이 바뀌면 새 문장 하나를 연다(빠진 날은 쌓이지 않음)
function ensureToday() {
  const t = dayStr();
  if (S.lastDay !== t) { S.seen.push(S.seen.length % N); S.lastDay = t; S.cur = S.seen.length - 1; save(); }
  if (S.cur < 0 || S.cur >= S.seen.length) S.cur = S.seen.length - 1;
}
function oneMore() { S.seen.push(S.seen.length % N); S.cur = S.seen.length - 1; save(); render(); }
const learned = () => [...new Set(S.seen)];

function streak() {
  let n = 0; const d = new Date();
  if (!S.done[dayStr(d)]) d.setDate(d.getDate() - 1); // 오늘 아직이면 어제부터 셈
  while (S.done[dayStr(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ── 소리 ──
let voices = [];
function loadVoices() { voices = (window.speechSynthesis ? speechSynthesis.getVoices() : []).filter((v) => /^en[-_]/i.test(v.lang)); }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = () => { loadVoices(); if (tab === 'set') render(); }; }
function chooseVoice() {
  if (!voices.length) return null;
  return voices.find((v) => v.name === S.voice) || voices.find((v) => /en[-_]US/i.test(v.lang) && /google/i.test(v.name)) || voices.find((v) => /en[-_]US/i.test(v.lang)) || voices[0];
}
function speak(text, rate, times = 1) {
  if (!window.speechSynthesis) { toast('이 브라우저는 소리 읽기를 지원하지 않아요'); return; }
  speechSynthesis.cancel();
  const v = chooseVoice();
  for (let i = 0; i < times; i++) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = v ? v.lang : 'en-US'; if (v) u.voice = v; u.rate = rate || S.rate;
    speechSynthesis.speak(u);
  }
}

// ── 따라 말하기(크롬) ──
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const norm = (t) => String(t).toLowerCase().replace(/[’‘]/g, "'").replace(/,(?=\d)/g, '').replace(/[^a-z0-9' ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
function scoreSpeech(target, said) {
  const want = norm(target), got = norm(said).slice();
  const hit = want.map((w) => { const k = got.indexOf(w); if (k >= 0) { got.splice(k, 1); return true; } return false; });
  return { hit, pct: Math.round((hit.filter(Boolean).length / want.length) * 100) };
}
function listen(target, out) {
  if (!SR) { out.innerHTML = '<div class="note">이 브라우저는 따라 말하기를 지원하지 않아요. 폰 <b>크롬</b>에서 열어 주세요.</div>'; return; }
  const rec = new SR();
  rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 3;
  out.innerHTML = '<div class="listening">🎤 듣고 있어요… 문장을 소리 내어 읽어 주세요</div>';
  let got = false;
  rec.onresult = (e) => {
    got = true;
    const alts = Array.from(e.results[0]).map((a) => a.transcript);
    let best = null;
    alts.forEach((a) => { const r = scoreSpeech(target, a); if (!best || r.pct > best.pct) best = Object.assign(r, { said: a }); });
    const words = target.split(/\s+/);
    const marks = words.map((w, i) => `<span class="${best.hit[i] ? 'ok' : 'miss'}">${esc(w)}</span>`).join(' ');
    const msg = best.pct >= 90 ? '🎉 아주 좋아요!' : best.pct >= 60 ? '👍 거의 맞았어요. 빨간 단어만 다시!' : '🙂 한 번 더 해 볼까요? 천천히 듣고 따라 해 보세요.';
    out.innerHTML = `<div class="said"><div class="score">${best.pct}점</div><div>${msg}</div><div class="marks">${marks}</div><div class="muted">들린 말: “${esc(best.said)}”</div></div>`;
  };
  rec.onerror = (e) => { got = true; out.innerHTML = `<div class="note">${e.error === 'not-allowed' ? '마이크 사용을 허용해 주세요 (주소창 왼쪽 자물쇠 → 마이크).' : e.error === 'no-speech' ? '소리가 들리지 않았어요. 다시 눌러 말해 주세요.' : '듣지 못했어요 (' + esc(e.error) + '). 인터넷 연결을 확인해 주세요.'}</div>`; };
  rec.onend = () => { if (!got) out.innerHTML = '<div class="note">소리가 들리지 않았어요. 다시 눌러 말해 주세요.</div>'; };
  try { rec.start(); } catch (e) { out.innerHTML = '<div class="note">마이크를 열지 못했어요.</div>'; }
}

let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200); }

// ── 화면 ──
let tab = 'today';
const view = () => $('#view');

function renderToday() {
  ensureToday();
  const idx = S.seen[S.cur];
  const [en, ko, when, cat, words] = SENTENCES[idx];
  const t = dayStr();
  const isLatest = S.cur === S.seen.length - 1;
  const star = S.stars.includes(idx);
  const wl = String(words || '').split('·').map((w) => w.trim()).filter(Boolean).map((w) => { const [a, ...b] = w.split('='); return `<li><b>${esc(a)}</b> ${esc(b.join('='))}</li>`; }).join('');
  view().innerHTML = `
    <div class="stats"><span>🔥 연속 <b>${streak()}</b>일</span><span>📚 배운 문장 <b>${learned().length}</b>개</span></div>
    <div class="card sentence">
      <div class="row between"><span class="badge c-${cat}">${esc(CATS[cat])}</span>
        <span class="muted small">${S.cur + 1}번째 문장${isLatest && S.lastDay === t ? ' · 오늘' : ''}</span></div>
      <div class="en">${esc(en)}</div>
      <div class="ko">${esc(ko)}</div>
      <div class="when">💡 ${esc(when)}</div>
      <div class="btns3">
        <button class="btn primary" data-act="say">🔊 듣기</button>
        <button class="btn" data-act="slow">🐢 천천히</button>
        <button class="btn" data-act="three">🔁 3번</button>
      </div>
      <button class="btn mic block" data-act="mic">🎤 따라 말하기</button>
      <div id="micOut"></div>
      ${wl ? `<div class="words"><div class="wt">단어</div><ul>${wl}</ul></div>` : ''}
      <div class="row between nav">
        <button class="btn ghost" data-act="prev" ${S.cur <= 0 ? 'disabled' : ''}>◀ 이전</button>
        <button class="btn ghost star ${star ? 'on' : ''}" data-act="star">${star ? '⭐ 즐겨찾기됨' : '☆ 즐겨찾기'}</button>
        <button class="btn ghost" data-act="next" ${isLatest ? 'disabled' : ''}>다음 ▶</button>
      </div>
    </div>
    ${S.done[t]
      ? `<div class="card done">✅ 오늘 공부 완료! 내일 새 문장이 열려요.<button class="btn block" data-act="more" style="margin-top:10px">➕ 한 문장 더 배우기</button></div>`
      : `<button class="btn big orange block" data-act="finish">✅ 오늘 공부 완료</button>
         <div class="muted small center">듣기 → 따라 말하기 → 퀴즈까지 하면 더 오래 기억나요</div>`}
  `;
  const act = (a) => {
    if (a === 'say') speak(en);
    else if (a === 'slow') speak(en, 0.6);
    else if (a === 'three') speak(en, null, 3);
    else if (a === 'mic') { if (window.speechSynthesis) speechSynthesis.cancel(); listen(en, $('#micOut')); }
    else if (a === 'prev') { S.cur--; save(); render(); }
    else if (a === 'next') { S.cur++; save(); render(); }
    else if (a === 'star') { S.stars = star ? S.stars.filter((x) => x !== idx) : S.stars.concat(idx); save(); render(); }
    else if (a === 'finish') { S.done[t] = true; save(); toast('🔥 연속 ' + streak() + '일째! 잘하셨어요'); render(); }
    else if (a === 'more') { oneMore(); toast('새 문장을 열었어요'); }
  };
  view().querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => act(b.dataset.act)));
}

// ── 퀴즈 ──
const STOP = new Set(['the', 'you', 'your', 'can', 'could', 'this', 'that', 'for', 'and', 'are', 'have', 'please', 'there', 'here', "i'm", "i'll", "i'd", 'me', 'my', 'is', 'it', 'a', 'an', 'to', 'of', 'in', 'on', 'at', 'do', 'be', 'we', 'us', 'i']);
const clean = (w) => w.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '');
const keyWords = (en) => en.split(/\s+/).map(clean).filter((w) => w.length >= 3 && !STOP.has(w.toLowerCase()) && !/^\d/.test(w));
let Q = null;

function makeQuestion(idx) {
  const [en, ko] = SENTENCES[idx];
  const others = shuffle([...Array(N).keys()].filter((i) => i !== idx));
  const types = ['ko', 'en', 'blank'];
  if (window.speechSynthesis) types.push('listen');
  let type = pick(types);
  const kw = keyWords(en);
  if (type === 'blank' && !kw.length) type = 'ko';
  if (type === 'blank') {
    const ans = pick(kw);
    const pool = shuffle([...new Set(others.flatMap((i) => keyWords(SENTENCES[i][0])))].filter((w) => w.toLowerCase() !== ans.toLowerCase())).slice(0, 3);
    const shown = en.replace(new RegExp('\\b' + ans.replace(/[.*+?^${}()|[\]\\']/g, '\\$&') + '\\b'), '_____');
    return { idx, type, ask: shown, sub: ko, answer: ans, opts: shuffle([ans, ...pool]) };
  }
  const three = others.slice(0, 3);
  if (type === 'ko') return { idx, type, ask: en, answer: ko, opts: shuffle([ko, ...three.map((i) => SENTENCES[i][1])]) };
  return { idx, type, ask: type === 'en' ? ko : '', answer: en, opts: shuffle([en, ...three.map((i) => SENTENCES[i][0])]) };
}

function startQuiz(mode) {
  let pool = mode === 'wrong' ? Object.keys(S.wrong).filter((k) => S.wrong[k] > 0).map(Number) : learned();
  if (!pool.length) { toast(mode === 'wrong' ? '틀린 문장이 없어요 👍' : '먼저 오늘 문장을 배워 주세요'); return; }
  const list = shuffle(pool);
  while (list.length < 5 && mode !== 'wrong') list.push(pick(pool));
  Q = { mode, list: list.slice(0, 5), i: 0, right: 0, answered: false, cur: null };
  Q.cur = makeQuestion(Q.list[0]);
  renderQuiz();
}

function renderQuiz() {
  if (!Q) {
    const wrongN = Object.values(S.wrong).filter((v) => v > 0).length;
    view().innerHTML = `
      <div class="card"><h2>🧩 퀴즈</h2>
        <p class="muted">지금까지 배운 문장에서 5문제를 냅니다. 뜻 고르기 · 영어 고르기 · 빈칸 채우기 · 듣고 고르기가 섞여 나와요.</p>
        <button class="btn primary big block" data-q="all">퀴즈 시작 (배운 문장 ${learned().length}개)</button>
        <button class="btn block" data-q="wrong" style="margin-top:10px" ${wrongN ? '' : 'disabled'}>❌ 틀린 문장만 다시 (${wrongN}개)</button>
      </div>`;
    view().querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => startQuiz(b.dataset.q)));
    return;
  }
  if (Q.i >= Q.list.length) {
    const n = Q.list.length;
    view().innerHTML = `
      <div class="card center"><h2>퀴즈 끝!</h2>
        <div class="bigscore">${Q.right} / ${n}</div>
        <p>${Q.right === n ? '🎉 모두 맞았어요!' : Q.right >= n / 2 ? '👍 잘했어요. 틀린 문장은 따로 모아 두었어요.' : '🙂 틀린 문장은 따로 모아 두었어요. 다시 해 봐요!'}</p>
        <button class="btn primary block" data-q="again">한 번 더</button>
        <button class="btn block" data-q="home" style="margin-top:10px">퀴즈 처음으로</button>
      </div>`;
    view().querySelector('[data-q=again]').onclick = () => startQuiz(Q.mode);
    view().querySelector('[data-q=home]').onclick = () => { Q = null; renderQuiz(); };
    return;
  }
  const q = Q.cur;
  const title = { ko: '이 문장의 뜻은?', en: '영어로 맞는 문장은?', blank: '빈칸에 들어갈 단어는?', listen: '들리는 문장을 고르세요' }[q.type];
  view().innerHTML = `
    <div class="card">
      <div class="row between"><b>${Q.i + 1} / ${Q.list.length}</b><span class="muted small">맞힌 문제 ${Q.right}</span></div>
      <div class="qtitle">${title}</div>
      ${q.type === 'listen' ? `<button class="btn primary big block" id="play">🔊 다시 듣기</button>` : `<div class="qask ${q.type === 'en' ? 'ko' : 'en'}">${esc(q.ask)}</div>`}
      ${q.type === 'blank' ? `<div class="muted">뜻: ${esc(q.sub)}</div>` : ''}
      <div class="opts">${q.opts.map((o, i) => `<button class="opt ${q.type === 'ko' ? 'kofont' : ''}" data-i="${i}">${esc(o)}</button>`).join('')}</div>
      <div id="qres"></div>
    </div>`;
  if (q.type === 'listen') { $('#play').onclick = () => speak(SENTENCES[q.idx][0]); setTimeout(() => speak(SENTENCES[q.idx][0]), 250); }
  view().querySelectorAll('.opt').forEach((b) => (b.onclick = () => answer(b)));
}

function answer(btn) {
  if (Q.answered) return;
  Q.answered = true;
  const q = Q.cur;
  const ok = q.opts[+btn.dataset.i] === q.answer;
  view().querySelectorAll('.opt').forEach((b) => { b.disabled = true; if (q.opts[+b.dataset.i] === q.answer) b.classList.add('right'); });
  if (!ok) btn.classList.add('wrong');
  if (ok) { Q.right++; if (S.wrong[q.idx]) S.wrong[q.idx]--; } else S.wrong[q.idx] = (S.wrong[q.idx] || 0) + 1;
  save();
  const [en, ko] = SENTENCES[q.idx];
  $('#qres').innerHTML = `<div class="qfeed ${ok ? 'good' : 'bad'}">${ok ? '⭕ 정답!' : '❌ 아쉬워요'}</div>
    <div class="answerbox"><div class="en small-en">${esc(en)}</div><div>${esc(ko)}</div></div>
    <div class="row gap"><button class="btn" id="hear">🔊 듣기</button><button class="btn primary grow" id="nextq">${Q.i + 1 < Q.list.length ? '다음 문제 ▶' : '결과 보기'}</button></div>`;
  $('#hear').onclick = () => speak(en);
  $('#nextq').onclick = () => { Q.i++; Q.answered = false; if (Q.i < Q.list.length) Q.cur = makeQuestion(Q.list[Q.i]); renderQuiz(); };
}

// ── 문장 목록 ──
let listFilter = 'all', listSearch = '';
function renderList() {
  const order = learned().reverse();
  let items = order;
  if (listFilter === 'star') items = items.filter((i) => S.stars.includes(i));
  if (listFilter === 'wrong') items = items.filter((i) => S.wrong[i] > 0);
  const q = listSearch.trim().toLowerCase();
  if (q) items = items.filter((i) => (SENTENCES[i][0] + ' ' + SENTENCES[i][1]).toLowerCase().includes(q));
  view().innerHTML = `
    <div class="card">
      <div class="seg">${[['all', '전체'], ['star', '⭐ 즐겨찾기'], ['wrong', '❌ 틀린 것']].map(([k, l]) => `<button class="${listFilter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
      <input id="srch" class="input" placeholder="영어나 한글로 찾기" value="${esc(listSearch)}">
    </div>
    ${items.length ? items.map((i) => { const [en, ko, , cat] = SENTENCES[i]; return `
      <div class="item"><div class="grow"><div class="en small-en">${esc(en)}</div><div class="muted">${esc(ko)} <span class="badge c-${cat} tiny">${esc(CATS[cat])}</span></div></div>
        <button class="icon" data-say="${i}" aria-label="듣기">🔊</button>
        <button class="icon" data-star="${i}" aria-label="즐겨찾기">${S.stars.includes(i) ? '⭐' : '☆'}</button></div>`; }).join('')
      : '<div class="card muted center">아직 해당하는 문장이 없어요</div>'}
    <div class="muted small center">전체 문장 ${N}개 중 ${learned().length}개를 배웠어요</div>`;
  view().querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { listFilter = b.dataset.f; renderList(); }));
  const s = $('#srch');
  s.oninput = () => { listSearch = s.value; const pos = s.selectionStart; renderList(); const n = $('#srch'); n.focus(); n.setSelectionRange(pos, pos); };
  view().querySelectorAll('[data-say]').forEach((b) => (b.onclick = () => speak(SENTENCES[+b.dataset.say][0])));
  view().querySelectorAll('[data-star]').forEach((b) => (b.onclick = () => { const i = +b.dataset.star; S.stars = S.stars.includes(i) ? S.stars.filter((x) => x !== i) : S.stars.concat(i); save(); renderList(); }));
}

// ── 설정 ──
function renderSet() {
  const cur = chooseVoice();
  const days = Object.keys(S.done).length;
  view().innerHTML = `
    <div class="card"><h2>🔊 목소리</h2>
      ${voices.length ? `<select id="voice" class="input">${voices.map((v) => `<option ${cur && v.name === cur.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>`
        : '<div class="muted">이 기기에서 영어 목소리 목록을 찾지 못했어요. 기본 목소리로 읽어 줍니다. (폰 설정 → 텍스트 음성 변환에서 영어 음성을 받으면 더 자연스러워요)</div>'}
      <label class="lbl">빠르기 <b id="rv">${S.rate.toFixed(1)}</b></label>
      <input id="rate" type="range" min="0.5" max="1.2" step="0.1" value="${S.rate}">
      <button class="btn block" id="test">🔊 들어 보기</button>
      <div class="muted small" style="margin-top:8px">🎤 따라 말하기: ${SR ? '이 브라우저에서 됩니다' : '이 브라우저는 안 돼요 (폰 크롬에서 됩니다)'}</div>
    </div>
    <div class="card"><h2>📈 내 기록</h2>
      <div class="kv"><span>배운 문장</span><b>${learned().length}개 / ${N}개</b></div>
      <div class="kv"><span>공부한 날</span><b>${days}일</b></div>
      <div class="kv"><span>연속 공부</span><b>${streak()}일</b></div>
      <div class="kv"><span>틀린 문장</span><b>${Object.values(S.wrong).filter((v) => v > 0).length}개</b></div>
      <button class="btn danger block" id="reset" style="margin-top:10px">기록 모두 지우기</button>
    </div>
    <div class="card"><h2>앱 정보</h2>
      <div class="muted">하루 영어 한 문장 v${APP_VERSION}<br>현장·전화·식당·여행에서 바로 쓰는 문장 ${N}개<br>기록은 이 폰에만 저장됩니다.<br>폰 홈 화면에 추가: 크롬 ⋮ → '홈 화면에 추가' 또는 '앱 설치'</div>
      ${updButton(APP_VERSION)}
    </div>`;
  const vs = $('#voice'); if (vs) vs.onchange = () => { S.voice = vs.value; save(); speak('Nice to meet you.'); };
  const r = $('#rate'); r.oninput = () => { S.rate = +r.value; $('#rv').textContent = S.rate.toFixed(1); save(); };
  $('#test').onclick = () => speak("I'll be there in 30 minutes.");
  $('#reset').onclick = () => { if (confirm('배운 문장·연속 기록·즐겨찾기·틀린 문장을 모두 지울까요? 되돌릴 수 없어요.')) { localStorage.removeItem(KEY); S = load(); Q = null; ensureToday(); toast('기록을 지웠어요'); render(); } };
}

function render() {
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  if (window.speechSynthesis && tab !== 'quiz') speechSynthesis.cancel();
  ({ today: renderToday, quiz: renderQuiz, list: renderList, set: renderSet })[tab]();
  window.scrollTo(0, 0);
}
document.querySelectorAll('.tabbar button').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(); }));
// 앱을 켜 둔 채 날짜가 바뀌면 돌아왔을 때 새 문장
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.lastDay !== dayStr() && tab === 'today') render(); });
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
