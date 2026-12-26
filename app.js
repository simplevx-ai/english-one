// 하루 영어 한 문장 — 하루에 새 문장 하나, 듣기·따라 말하기·퀴즈. 기록은 이 폰(localStorage)에만 저장.
const APP_VERSION = '1.1.3';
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
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 저장 공간이 꽉 차도 화면은 계속 동작 */ } };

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
// 숫자를 영어 낱말로 (30 → thirty) — 읽기·채점 모두 영어로
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function numWords(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + numWords(n % 100) : '');
  for (const [v, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) if (n >= v) return numWords(Math.floor(n / v)) + ' ' + w + (n % v ? ' ' + numWords(n % v) : '');
  return String(n);
}
const spellNums = (t) => String(t).replace(/\d[\d,]*/g, (m) => { const n = +m.replace(/,/g, ''); return Number.isFinite(n) && n < 1e12 ? numWords(n) : m; });
// 영어 목소리가 늦게 잡히는 폰(안드로이드)이 있어 잠깐 기다린다. 기다리지 않으면 한국어 목소리로 읽힌다.
let voiceWarned = false;
function waitVoices(ms = 1500) {
  if (voices.length || !window.speechSynthesis) return Promise.resolve();
  return new Promise((res) => {
    const t0 = Date.now();
    const tick = () => { loadVoices(); if (voices.length || Date.now() - t0 > ms) res(); else setTimeout(tick, 100); };
    tick();
  });
}
let sayNo = 0;
async function speak(text, rate, times = 1, onWord) {
  if (!window.speechSynthesis) { toast('이 브라우저는 소리 읽기를 지원하지 않아요'); return; }
  const no = ++sayNo;
  speechSynthesis.cancel();
  await waitVoices();
  if (no !== sayNo) return; // 기다리는 사이 다시 누르거나 화면을 옮김
  if (!voices.length && !voiceWarned) { voiceWarned = true; toast('영어 목소리가 없어요. 폰 설정 → 텍스트 음성 변환에서 영어를 설치해 주세요'); }
  text = spellNums(text);
  const v = chooseVoice();
  const starts = []; text.replace(/\S+/g, (m, at) => { starts.push(at); return m; });
  for (let i = 0; i < times; i++) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = v ? v.lang.replace('_', '-') : 'en-US'; if (v) u.voice = v; u.rate = rate || S.rate;
    if (onWord) {
      u.onboundary = (e) => { if (e.name && e.name !== 'word') return; let k = 0; starts.forEach((st, j) => { if (st <= e.charIndex) k = j; }); onWord(k); };
      u.onend = () => { if (i === times - 1) onWord(-1); };
    }
    speechSynthesis.speak(u);
  }
}

// ── 강세·억양 표시 ──
const PRO = window.PROSODY || [];
const toneKind = (idx) => {
  const p = PRO[idx], en = SENTENCES[idx][0];
  if (!p) return '';
  if (p.w.some((w) => w[4])) return '둘 중 고르거나 말이 이어질 때: 앞에서 한 번 올리고, 끝은 내려요.';
  if (p.t === 'R') return '예/아니오로 답하는 질문(부탁 포함)은 끝을 올려요.';
  if (/\?$/.test(en)) return 'What·Where·How 같은 의문사 질문은 끝을 내려요.';
  return '보통 말(평서문)·인사·부탁은 끝을 내려요.';
};
function proHTML(idx, cls = 'en') {
  const p = PRO[idx];
  if (!p) return `<div class="${cls}">${esc(SENTENCES[idx][0])}</div>`;
  const last = p.w.length - 1;
  const words = p.w.map(([w, lv, n, prim, rise], i) => {
    const dots = lv && n > 1 ? `<i class="dots">${Array.from({ length: n }, (_, k) => (k === prim ? '●' : '○')).join('')}</i>` : '';
    const after = rise ? '<b class="mid" title="여기서 올려요">↗</b>' : i === last ? `<b class="tone t${p.t}" title="${p.t === 'F' ? '끝을 내려요' : '끝을 올려요'}">${p.t === 'F' ? '↘' : '↗'}</b>` : '';
    return `<span class="pw l${lv}" data-wi="${i}" title="눌러서 듣기"><span class="wt">${esc(w)}${after}</span>${dots}</span>`;
  }).join(' ');
  return `<div class="${cls} pro">${words}</div>`;
}
function bindWords(scope) {
  scope.querySelectorAll('.pw').forEach((el) => (el.onclick = () => speak(el.querySelector('.wt').firstChild.textContent.replace(/[^A-Za-z0-9'’,-]/g, '').replace(/,$/, ''), 0.7)));
}
const lightWord = (k) => { document.querySelectorAll('.sentence .pw').forEach((el) => el.classList.toggle('now', +el.dataset.wi === k)); };

// 마이크는 하나만: 다시 누르거나 화면을 옮기면 앞 녹음을 멈추고, 앞 녹음의 늦은 결과는 버린다
let micNo = 0, micStop = null;
function micOff() { micNo++; const f = micStop; micStop = null; if (f) try { f(); } catch (e) { /* 이미 끝남 */ } return micNo; }
// ── 억양·강세 검사(내 목소리 녹음 → 폰 안에서 계산) ──
async function recordVoice(onLevel, stopBtn) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  if (!stopBtn.isConnected) { stream.getTracks().forEach((t) => t.stop()); throw new Error('화면을 옮김'); }
  const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC();
  if (ac.state === 'suspended') await ac.resume();
  const src = ac.createMediaStreamSource(stream), proc = ac.createScriptProcessor(2048, 1, 1), mute = ac.createGain();
  mute.gain.value = 0; src.connect(proc); proc.connect(mute); mute.connect(ac.destination);
  const chunks = []; let started = false, quiet = 0, total = 0, noise = null, done = false;
  return new Promise((resolve) => {
    const finish = () => {
      if (done) return; done = true;
      proc.onaudioprocess = null; stream.getTracks().forEach((t) => t.stop());
      const n = chunks.reduce((s, c) => s + c.length, 0), all = new Float32Array(n); let o = 0; chunks.forEach((c) => { all.set(c, o); o += c.length; });
      const sr = ac.sampleRate; ac.close(); resolve({ samples: all, sr, started });
    };
    stopBtn.onclick = finish;
    proc.onaudioprocess = (e) => {
      const x = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(x));
      const dt = x.length / ac.sampleRate; total += dt;
      let q = 0; for (let i = 0; i < x.length; i++) q += x[i] * x[i];
      const db = 10 * Math.log10(q / x.length + 1e-12);
      if (total < 0.3) noise = noise == null ? db : Math.min(noise, db);
      const thr = Math.max((noise == null ? -70 : noise) + 15, -55);
      if (total >= 0.3 && db > thr) { started = true; quiet = 0; } else if (started) quiet += dt;
      onLevel(Math.max(0, Math.min(1, (db + 70) / 55)), started);
      if ((started && quiet > 1.1) || total > 8) finish();
    };
  });
}
function graphSVG(r) {
  const W = 330, H = 130, top = 22, bot = 104, y = (st) => bot - ((Math.max(-8, Math.min(8, st)) + 8) / 16) * (bot - top), x = (p) => 8 + p * (W - 30);
  const lv = r.graph.level.map(([p, d]) => `<rect x="${x(p).toFixed(1)}" y="${(H - 4 - Math.max(0, Math.min(40, d)) * 0.5).toFixed(1)}" width="2.2" height="${(Math.max(0, Math.min(40, d)) * 0.5).toFixed(1)}" fill="#cbd5e1"/>`).join('');
  const bands = r.graph.want.map((w) => `<rect x="${(x(w.pos) - 9).toFixed(1)}" y="${top - 4}" width="18" height="${bot - top + 4}" rx="4" fill="${w.hit ? '#dcfce7' : '#ffedd5'}"/><text x="${x(w.pos).toFixed(1)}" y="12" font-size="10" text-anchor="middle" fill="${w.hit ? '#15803d' : '#c2410c'}" font-weight="${w.str === 2 ? 800 : 600}">${esc(w.word.replace(/[^A-Za-z0-9'’-]/g, '').slice(0, 8))}</text>`).join('');
  let path = '', pen = false;
  r.graph.pitch.forEach((pt) => { if (!pt) { pen = false; return; } path += (pen ? 'L' : 'M') + x(pt[0]).toFixed(1) + ',' + y(pt[1]).toFixed(1); pen = true; });
  const arrow = r.tone.want === 'F' ? `<path d="M${W - 18},${top + 6} L${W - 6},${bot - 10}" stroke="#94a3b8" stroke-width="2" marker-end="url(#ah)"/>` : `<path d="M${W - 18},${bot - 6} L${W - 6},${top + 10}" stroke="#94a3b8" stroke-width="2" marker-end="url(#ah)"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="pgraph" role="img" aria-label="내 목소리 높낮이 그래프"><defs><marker id="ah" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#94a3b8"/></marker></defs>${bands}${lv}<path d="${path}" fill="none" stroke="#1e3a8a" stroke-width="2.4" stroke-linejoin="round"/>${arrow}</svg>`;
}
async function checkProsody(idx, out) {
  const p = PRO[idx];
  if (!p || !window.ProsodyCheck) { out.innerHTML = '<div class="note">이 문장은 아직 검사할 수 없어요.</div>'; return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { out.innerHTML = '<div class="note">이 브라우저는 녹음을 지원하지 않아요. 폰 <b>크롬</b>에서 열어 주세요.</div>'; return; }
  if (window.speechSynthesis) { sayNo++; speechSynthesis.cancel(); }
  const no = micOff();
  out.innerHTML = `<div class="listening rec">🎙 녹음 중… 굵은 단어는 크고 길게, 끝은 ${p.t === 'F' ? '↘ 내리며' : '↗ 올리며'} 읽어 주세요<div class="lvl"><i></i></div><button class="btn small" id="recStop">■ 다 읽었어요</button></div>`;
  const bar = out.querySelector('.lvl i'), stopBtn = out.querySelector('#recStop'); micStop = () => stopBtn.click();
  let rec;
  try { rec = await recordVoice((v) => { bar.style.width = Math.round(v * 100) + '%'; }, stopBtn); }
  catch (e) { if (no !== micNo) return; out.innerHTML = `<div class="note">${/NotAllowed|Permission/i.test(e.name) ? '마이크 사용을 허용해 주세요 (주소창 왼쪽 자물쇠 → 마이크).' : '마이크를 열지 못했어요.'}</div>`; return; }
  if (no !== micNo) return;
  micStop = null;
  out.innerHTML = '<div class="listening">🔎 높낮이와 강세를 재는 중…</div>';
  await new Promise((r) => setTimeout(r, 30));
  const r = rec.started ? ProsodyCheck.analyze(rec.samples, rec.sr, p) : { ok: false, why: 'short' };
  if (!r.ok) { out.innerHTML = `<div class="note">${r.why === 'novoice' ? '목소리 높낮이를 잡지 못했어요. 조용한 곳에서 조금 더 크게 읽어 주세요.' : '소리가 너무 짧거나 작았어요. 버튼을 누르고 문장을 끝까지 읽어 주세요.'}</div>`; return; }
  const want = r.tone.want === 'F' ? '↘ 내림' : '↗ 올림';
  const got = r.tone.got === 'F' ? '↘ 내림' : r.tone.got === 'R' ? '↗ 올림' : '→ 거의 평평';
  const toneOk = r.tone.got === r.tone.want;
  const toneMsg = toneOk ? '좋아요!' : r.tone.got === 'flat' ? `끝을 더 분명히 ${r.tone.want === 'F' ? '내려' : '올려'} 보세요.` : `반대로 했어요. 끝을 ${r.tone.want === 'F' ? '내려' : '올려'} 보세요.`;
  const chips = r.words.filter((w) => w.lv > 0).map((w) => `<span class="chip ${w.hit ? 'ok' : 'miss'} ${w.lv === 2 ? 'main' : ''}">${w.hit ? '✓' : '✗'} ${esc(w.word.replace(/[^A-Za-z0-9'’-]/g, ''))}</span>`).join('');
  const tips = [];
  if (r.stress.flat) tips.push('강한 단어와 약한 단어 차이가 작아요. <b>굵은 단어</b>는 더 크고·길고·높게, 흐린 단어는 짧고 약하게 읽어 보세요.');
  else if (!r.stress.nucleusOk) tips.push('<u>밑줄 친 단어</u>를 문장에서 가장 세게 읽어 보세요.');
  if (r.stress.matched < r.stress.want && !r.stress.flat) tips.push('✗ 표시 단어에 힘을 더 주세요.');
  const msg = r.score >= 85 ? '🎉 원어민 리듬에 가까워요!' : r.score >= 60 ? '👍 좋아요. 아래만 고쳐 보세요.' : '🙂 듣기를 한 번 더 듣고 리듬을 따라 해 보세요.';
  out.innerHTML = `<div class="said prores">
    <div class="row between"><div class="score">${r.score}점</div><div>${msg}</div></div>
    <div class="pline"><b>억양</b> 해야 할 것 ${want} · 내 목소리 ${got} <span class="${toneOk ? 'okc' : 'missc'}">${toneOk ? '✓' : '✗'}</span> <span class="muted">${toneMsg}</span></div>
    <div class="pline"><b>강세</b> 강하게 읽을 곳 ${r.stress.want}곳 중 <b>${r.stress.matched}</b>곳 잡힘${r.stress.nucleusOk ? ' · 가장 강한 곳 ✓' : ''}</div>
    <div class="chips2">${chips}</div>
    ${tips.length ? `<div class="tips">${tips.map((t) => `<div>💡 ${t}</div>`).join('')}</div>` : ''}
    ${graphSVG(r)}
    <div class="muted small">파란 선 = 내 목소리 높낮이 · 칸 = 강하게 읽을 곳(초록 잡힘/주황 놓침) · 회색 막대 = 소리 크기<br>기계 판정이라 대략적이에요. 조용한 곳에서 폰을 입에서 한 뼘 떨어뜨려 주세요. 녹음은 폰 밖으로 보내지 않아요.</div>
  </div>`;
}

// ── 따라 말하기(크롬) ──
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
// 채점: 화면 단어 하나하나가 들린 말에 있는지. 숫자(30↔thirty)·줄임말(I'll↔I will)·Wi-Fi↔wifi·T.V.↔TV 를 같게 본다.
const CONTR = { "i'll": 'i will', "i'm": 'i am', "i'd": 'i would', "i've": 'i have', "it's": 'it is', "let's": 'let us', "what's": 'what is', "who's": 'who is', "don't": 'do not', "can't": 'can not', cannot: 'can not', "that's": 'that is', "you're": 'you are', "we're": 'we are', "won't": 'will not', "isn't": 'is not' };
const canon = (w) => w.toLowerCase().replace(/[’‘]/g, "'").replace(/[.\-]/g, '').replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
const expand = (w) => (CONTR[w] || w).split(' ');
function saidTokens(t) {
  return spellNums(String(t)).split(/\s+/).map(canon).filter(Boolean).flatMap(expand);
}
function scoreSpeech(target, said) {
  const got = saidTokens(said);
  const hit = target.split(/\s+/).map((w) => {
    const need = expand(canon(spellNums(w))).join(' ').split(' ').filter(Boolean);
    if (!need.length) return true;
    const pos = []; const used = new Set();
    for (const n of need) { const k = got.findIndex((g, i) => g === n && !used.has(i)); if (k < 0) return false; used.add(k); pos.push(k); }
    pos.sort((a, b) => b - a).forEach((k) => got.splice(k, 1));
    return true;
  });
  return { hit, pct: Math.round((hit.filter(Boolean).length / hit.length) * 100) };
}
function listen(target, out) {
  if (!SR) { out.innerHTML = '<div class="note">이 브라우저는 따라 말하기를 지원하지 않아요. 폰 <b>크롬</b>에서 열어 주세요.</div>'; return; }
  const no = micOff(), rec = new SR(); micStop = () => rec.abort();
  rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 3;
  out.innerHTML = '<div class="listening">🎤 듣고 있어요… 문장을 소리 내어 읽어 주세요</div>';
  let got = false;
  rec.onresult = (e) => {
    if (no !== micNo) return;
    got = true;
    const alts = Array.from(e.results[0]).map((a) => a.transcript);
    let best = null;
    alts.forEach((a) => { const r = scoreSpeech(target, a); if (!best || r.pct > best.pct) best = Object.assign(r, { said: a }); });
    const words = target.split(/\s+/);
    const marks = words.map((w, i) => `<span class="${best.hit[i] ? 'ok' : 'miss'}">${esc(w)}</span>`).join(' ');
    const msg = best.pct >= 90 ? '🎉 아주 좋아요!' : best.pct >= 60 ? '👍 거의 맞았어요. 빨간 단어만 다시!' : '🙂 한 번 더 해 볼까요? 천천히 듣고 따라 해 보세요.';
    out.innerHTML = `<div class="said"><div class="score">${best.pct}점</div><div>${msg}</div><div class="marks">${marks}</div><div class="muted">들린 말: “${esc(best.said)}”</div></div>`;
  };
  rec.onerror = (e) => { if (no !== micNo) return; got = true; out.innerHTML = `<div class="note">${e.error === 'not-allowed' ? '마이크 사용을 허용해 주세요 (주소창 왼쪽 자물쇠 → 마이크).' : e.error === 'no-speech' ? '소리가 들리지 않았어요. 다시 눌러 말해 주세요.' : e.error === 'audio-capture' ? '마이크를 찾지 못했어요.' : '듣지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'}</div>`; };
  rec.onend = () => { if (!got && no === micNo) out.innerHTML = '<div class="note">소리가 들리지 않았어요. 다시 눌러 말해 주세요.</div>'; };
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
      ${proHTML(idx)}
      <div class="ko">${esc(ko)}</div>
      ${PRO[idx] ? `<div class="legend"><span><b>굵게</b>=강하게</span><span><u>밑줄</u>=가장 강하게</span><span><span class="l0x">흐리게</span>=약하고 빠르게</span><span><span class="dotx">●○</span>=단어 안 강한 음절</span></div>
      <div class="tonehint">🎵 ${esc(toneKind(idx))} <span class="muted">단어를 누르면 그 단어만 들려요.</span></div>` : ''}
      <div class="when">💡 ${esc(when)}</div>
      <div class="btns3">
        <button class="btn primary" data-act="say">🔊 듣기</button>
        <button class="btn" data-act="slow">🐢 천천히</button>
        <button class="btn" data-act="three">🔁 3번</button>
      </div>
      <div class="btns2">
        <button class="btn mic" data-act="mic">🎤 따라 말하기<small>단어 맞나</small></button>
        <button class="btn mic pro" data-act="pro">🎵 억양·강세 검사<small>리듬 맞나</small></button>
      </div>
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
    if (a === 'say') speak(en, null, 1, lightWord);
    else if (a === 'slow') speak(en, 0.6, 1, lightWord);
    else if (a === 'three') speak(en, null, 3, lightWord);
    else if (a === 'mic') { if (window.speechSynthesis) { sayNo++; speechSynthesis.cancel(); } listen(en, $('#micOut')); }
    else if (a === 'pro') checkProsody(idx, $('#micOut'));
    else if (a === 'prev') { S.cur--; save(); render(); }
    else if (a === 'next') { S.cur++; save(); render(); }
    else if (a === 'star') { S.stars = star ? S.stars.filter((x) => x !== idx) : S.stars.concat(idx); save(); render(); }
    else if (a === 'finish') { S.done[t] = true; save(); toast('🔥 연속 ' + streak() + '일째! 잘하셨어요'); render(); }
    else if (a === 'more') { oneMore(); toast('새 문장을 열었어요'); }
  };
  view().querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => act(b.dataset.act)));
  bindWords(view());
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
  if (PRO[idx]) types.push('tone', 'stress');
  let type = pick(types);
  const kw = keyWords(en);
  if (type === 'blank' && !kw.length) type = 'ko';
  const pw = PRO[idx] ? PRO[idx].w : [];
  const cw = (w) => w.replace(/^[^A-Za-z0-9'’]+|[^A-Za-z0-9'’]+$/g, '');
  if (type === 'stress' && new Set(pw.map((w) => cw(w[0]).toLowerCase())).size < 3) type = 'tone';
  if (type === 'tone') {
    const r = '↗ 끝을 올려요', f = '↘ 끝을 내려요';
    return { idx, type, ask: en, answer: PRO[idx].t === 'R' ? r : f, opts: [r, f] };
  }
  if (type === 'stress') {
    const mains = pw.filter((w) => w[1] === 2);
    const ans = cw(mains[mains.length - 1][0]);
    const pool = shuffle([...new Set(pw.filter((w) => w[1] < 2).map((w) => cw(w[0])))].filter((w) => w && w.toLowerCase() !== ans.toLowerCase())).slice(0, 3);
    return { idx, type, ask: en, answer: ans, opts: shuffle([ans, ...pool]) };
  }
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
        <p class="muted">지금까지 배운 문장에서 5문제를 냅니다. 뜻 고르기 · 영어 고르기 · 빈칸 채우기 · 듣고 고르기 · 🎵 억양(끝 올림/내림) · 🎵 강세(가장 강한 단어)가 섞여 나와요.</p>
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
  const title = { ko: '이 문장의 뜻은?', en: '영어로 맞는 문장은?', blank: '빈칸에 들어갈 단어는?', listen: '들리는 문장을 고르세요', tone: '🎵 이 문장 끝은 올려 읽을까요, 내려 읽을까요?', stress: '🎵 이 문장에서 가장 강하게 읽는 단어는?' }[q.type];
  view().innerHTML = `
    <div class="card">
      <div class="row between"><b>${Q.i + 1} / ${Q.list.length}</b><span class="muted small">맞힌 문제 ${Q.right}</span></div>
      <div class="qtitle">${title}</div>
      ${q.type === 'listen' ? `<button class="btn primary big block" id="play">🔊 다시 듣기</button>` : `<div class="qask ${q.type === 'en' ? 'ko' : 'en'}">${esc(q.ask)}</div>`}
      ${q.type === 'tone' || q.type === 'stress' ? '<button class="btn small" id="play2">🔊 들어 보고 고르기</button>' : ''}
      ${q.type === 'blank' ? `<div class="muted">뜻: ${esc(q.sub)}</div>` : ''}
      <div class="opts">${q.opts.map((o, i) => `<button class="opt ${q.type === 'ko' ? 'kofont' : ''}" data-i="${i}">${esc(o)}</button>`).join('')}</div>
      <div id="qres"></div>
    </div>`;
  if (q.type === 'listen') { $('#play').onclick = () => speak(SENTENCES[q.idx][0]); setTimeout(() => speak(SENTENCES[q.idx][0]), 250); }
  if ($('#play2')) $('#play2').onclick = () => speak(SENTENCES[q.idx][0]);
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
    <div class="answerbox">${proHTML(q.idx, 'small-en')}<div>${esc(ko)}</div>${q.type === 'tone' ? `<div class="muted small">${esc(toneKind(q.idx))}</div>` : ''}</div>
    <div class="row gap"><button class="btn" id="hear">🔊 듣기</button><button class="btn primary grow" id="nextq">${Q.i + 1 < Q.list.length ? '다음 문제 ▶' : '결과 보기'}</button></div>`;
  $('#hear').onclick = () => speak(en);
  bindWords($('#qres'));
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
      ${window.updButton ? updButton(APP_VERSION) : ''}
    </div>`;
  const vs = $('#voice'); if (vs) vs.onchange = () => { S.voice = vs.value; save(); speak('Nice to meet you.'); };
  const r = $('#rate'); r.oninput = () => { S.rate = +r.value; $('#rv').textContent = S.rate.toFixed(1); save(); };
  $('#test').onclick = () => speak("I'll be there in 30 minutes.");
  $('#reset').onclick = () => { if (confirm('배운 문장·연속 기록·즐겨찾기·틀린 문장을 모두 지울까요? 되돌릴 수 없어요.')) { localStorage.removeItem(KEY); S = load(); Q = null; ensureToday(); toast('기록을 지웠어요'); render(); } };
}

function render() {
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  if (window.speechSynthesis && tab !== 'quiz') { sayNo++; speechSynthesis.cancel(); }
  micOff();
  ({ today: renderToday, quiz: renderQuiz, list: renderList, set: renderSet })[tab]();
  window.scrollTo(0, 0);
}
document.querySelectorAll('.tabbar button').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(); }));
// 앱을 켜 둔 채 날짜가 바뀌면 돌아왔을 때 새 문장
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.lastDay !== dayStr() && tab === 'today') render(); });
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
