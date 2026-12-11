// 가짜 목소리로 억양·강세 검사 시험: node tools/test-check.cjs
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.resolve(__dirname, '..');
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(root, 'prosody.js'), 'utf8'), ctx);
const P = ctx.window.PROSODY; const C = require(path.join(root, 'check.js'));
const SR = 48000;
function synth(pro, mode) { // mode: good | tone | flat
  const syl = C.expected(pro); const out = []; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  const push = (n, f) => { for (let i = 0; i < n; i++) out.push(f(i)); };
  push(SR * 0.4, () => rnd() * 0.002);
  const nucI = syl.map((s) => s.str).lastIndexOf(2);
  let phase = 0;
  syl.forEach((s, si) => {
    const strong = mode === 'flat' ? 0 : mode === 'swap' ? (s.str ? 0 : (si % 2 ? 1 : 0)) : s.str;
    const d = (strong === 2 ? 0.26 : strong === 1 ? 0.2 : 0.12) * SR;
    let st0 = strong === 2 ? 4 : strong === 1 ? 2 : 0, st1 = st0;
    const isTail = si >= nucI;
    const fall = (mode === 'tone' ? pro.t === 'R' : pro.t === 'F');
    if (mode !== 'flat' && isTail) {
      const k = (si - nucI) / Math.max(1, syl.length - 1 - nucI), k2 = (si + 1 - nucI) / Math.max(1, syl.length - nucI);
      if (fall) { st0 = 4 - 7 * k; st1 = 4 - 7 * k2; } else { st0 = -1 + 7 * k; st1 = -1 + 7 * k2; }
    }
    const amp = mode === 'flat' ? 0.3 : strong === 2 ? 0.6 : strong === 1 ? 0.45 : 0.18;
    push(d, (i) => {
      const x = i / d, st = st0 + (st1 - st0) * x, f = 120 * Math.pow(2, st / 12);
      phase += (2 * Math.PI * f) / SR;
      const env = Math.sin(Math.PI * x) ** 0.6;
      return amp * env * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase)) / 1.75 + rnd() * 0.003;
    });
    push(SR * 0.035, () => rnd() * 0.002);
  });
  push(SR * 0.5, () => rnd() * 0.002);
  return Float32Array.from(out);
}
const tally = { good: [], tone: [], flat: [], swap: [] }; let toneRight = 0, toneWrongCaught = 0;
P.forEach((pro, i) => {
  for (const m of ['good', 'tone', 'flat', 'swap']) {
    const r = C.analyze(synth(pro, m), SR, pro);
    if (!r.ok) { tally[m].push(0); continue; }
    tally[m].push(r.score);
    if (m === 'good' && r.tone.got === pro.t) toneRight++;
    if (m === 'tone' && r.tone.got !== pro.t) toneWrongCaught++;
  }
});
const avg = (a) => Math.round(a.reduce((s, v) => s + v, 0) / a.length);
console.log('문장', P.length, '| 바르게 읽음 평균', avg(tally.good), '점 (80점 이상', tally.good.filter((s) => s >= 80).length + '개)');
console.log('억양 바르게 판정', toneRight, '/', P.length, '| 억양 반대로 읽은 것 잡아냄', toneWrongCaught, '/', P.length, '| 반대 억양 평균', avg(tally.tone), '점');
console.log('강약 없이 밋밋하게 읽음 평균', avg(tally.flat), '점 | 엉뚱한 곳에 강세 평균', avg(tally.swap), '점');
const r = C.analyze(synth(P[1], 'good'), SR, P[1]); console.log('예) Nice to meet you →', JSON.stringify({ score: r.score, tone: r.tone, stress: r.stress, words: r.words.map((w) => w.word + (w.hit == null ? '' : w.hit ? '✓' : '✗')).join(' ') }));
