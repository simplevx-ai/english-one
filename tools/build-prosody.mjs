// 강세·억양 자료 만들기: prosody-src.txt + CMU 발음 사전 → prosody.js
// 사용: node tools/build-prosody.mjs <cmudict.dict 경로>   (사전: github.com/cmusphinx/cmudict)
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dictPath = process.argv[2];
if (!dictPath) { console.error('사전 경로를 넣어 주세요'); process.exit(1); }
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(root, 'data.js'), 'utf8'), ctx);
const SENT = ctx.window.SENTENCES;
const lines = fs.readFileSync(path.join(root, 'prosody-src.txt'), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
if (lines.length !== SENT.length) throw new Error(`줄 수 다름: ${lines.length} vs ${SENT.length}`);
const CMU = new Map();
for (const l of fs.readFileSync(dictPath, 'utf8').split('\n')) {
  const m = l.match(/^(\S+?)(\(\d+\))?\s+(.+?)(\s+#.*)?$/); if (!m || m[2]) continue;
  CMU.set(m[1], m[3].split(' ').filter((p) => /\d$/.test(p)).map((p) => +p.slice(-1)));
}
// 사전과 다르게 쓰는 것(미국 영어 문장 강세 기준)
const OVER = { tv: [0, 1], '30': [1, 0], '150,000': [1, 1, 0, 1, 0, 1, 0], refund: [1, 0], discount: [1, 0], nearby: [0, 1], hour: [1], hours: [1], 'wi-fi': [1, 0], "who's": [1], "i'll": [1], "i'd": [1], "i'm": [1], "it's": [1], "let's": [1], "what's": [1], "don't": [1], "can't": [1], "i've": [1] };
const key = (w) => w.toLowerCase().replace(/[’]/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
const guess = (w) => Math.max(1, (w.replace(/e$/, '').match(/[aeiouy]+/g) || []).length);
const out = []; const review = new Map(); const missing = new Set();
lines.forEach((line, i) => {
  const [body, tone] = line.split('|');
  if (!/^[FR]$/.test(tone)) throw new Error(`${i}: 억양 표시 없음`);
  const toks = body.split(' ');
  const plain = toks.map((t) => t.replace(/^[*!]/, '').replace(/\^$/, '')).join(' ');
  if (plain !== SENT[i][0]) throw new Error(`${i}: 문장 다름\n  ${plain}\n  ${SENT[i][0]}`);
  const w = toks.map((t) => {
    const lv = t[0] === '!' ? 2 : t[0] === '*' ? 1 : 0;
    const rise = t.endsWith('^');
    const word = t.replace(/^[*!]/, '').replace(/\^$/, '');
    const k = key(word);
    let st = OVER[k] || CMU.get(k);
    if (!st) { missing.add(k); st = Array(guess(k)).fill(0); st[0] = 1; }
    const syl = st.length;
    const prim = Math.max(0, st.indexOf(1));
    if (lv && syl > 1) review.set(k, st.map((d) => (d === 1 ? '●' : '○')).join(''));
    return [word, lv, syl, prim, rise ? 1 : 0];
  });
  if (!w.some((x) => x[1] === 2)) throw new Error(`${i}: 가장 강한 단어(!) 없음`);
  out.push({ t: tone, w });
});
const js = '// 자동 생성: tools/build-prosody.mjs (원본 prosody-src.txt + CMU 발음 사전)\n'
  + '// t: F=끝 내림, R=끝 올림 / w: [단어, 세기 0약·1강·2가장 강, 음절 수, 강세 음절 위치(0부터), 중간 올림]\n'
  + 'window.PROSODY = ' + JSON.stringify(out) + ';\n';
fs.writeFileSync(path.join(root, 'prosody.js'), js);
console.log('문장', out.length, '/ 강세 단어 여러 음절:', [...review].map(([k, v]) => k + ' ' + v).join(', '));
if (missing.size) console.log('사전에 없음(추정):', [...missing].join(', '));
