// 억양·강세 검사 — 녹음한 목소리에서 높낮이(음높이)와 세기·길이를 재서, 문장 표시(prosody.js)와 비교한다.
// 기계 판정이라 대략적이다. 인터넷으로 보내지 않고 폰 안에서만 계산한다.
(function (root) {
  const TARGET_SR = 16000;

  // 소리를 16kHz로 줄이기(평균)
  function downsample(x, sr) {
    const f = Math.max(1, Math.round(sr / TARGET_SR));
    if (f === 1) return { y: x, sr };
    const n = Math.floor(x.length / f), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < f; k++) s += x[i * f + k]; y[i] = s / f; }
    return { y, sr: sr / f };
  }

  // YIN 방식 음높이 찾기 (70~400Hz)
  function pitchAt(y, start, W, sr) {
    const minLag = Math.floor(sr / 400), maxLag = Math.ceil(sr / 70);
    if (start + W + maxLag > y.length) return null;
    const d = new Float32Array(maxLag + 1);
    for (let tau = 1; tau <= maxLag; tau++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const v = y[start + j] - y[start + j + tau]; s += v * v; }
      d[tau] = s;
    }
    let run = 0; const dn = new Float32Array(maxLag + 1); dn[0] = 1;
    for (let tau = 1; tau <= maxLag; tau++) { run += d[tau]; dn[tau] = run ? (d[tau] * tau) / run : 1; }
    let tau = -1;
    for (let t = minLag; t <= maxLag; t++) {
      if (dn[t] < 0.15) { while (t + 1 <= maxLag && dn[t + 1] < dn[t]) t++; tau = t; break; }
    }
    if (tau < 0) { // 뚜렷한 골이 없으면 가장 낮은 곳(믿을 만할 때만)
      let best = minLag; for (let t = minLag; t <= maxLag; t++) if (dn[t] < dn[best]) best = t;
      if (dn[best] > 0.3) return null; tau = best;
    }
    let t = tau;
    if (t > minLag && t < maxLag) { const a = dn[t - 1], b = dn[t], c = dn[t + 1], den = a - 2 * b + c; if (den) t += (a - c) / (2 * den); }
    return { f0: sr / t, ap: dn[tau] };
  }

  const median = (a) => { if (!a.length) return null; const s = a.slice().sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))) || 1; };
  const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; };

  // 1) 소리 → 10ms마다 세기(dB)·음높이(반음)
  function frames(samples, sr0) {
    const { y, sr } = downsample(samples, sr0);
    const hop = Math.round(sr * 0.01), W = Math.round(sr * 0.025), win = Math.round(sr * 0.04);
    const out = [];
    for (let s = 0; s + win <= y.length; s += hop) {
      let e = 0; for (let j = 0; j < win; j++) e += y[s + j] * y[s + j];
      const rms = Math.sqrt(e / win);
      out.push({ t: s / sr, db: 20 * Math.log10(rms + 1e-9), f0: null });
    }
    const floor = pct(out.map((f) => f.db), 0.15);
    const loud = Math.max(...out.map((f) => f.db));
    out.forEach((f, i) => {
      if (f.db > floor + 10 && f.db > loud - 35) { const p = pitchAt(y, i * hop, W, sr); if (p && p.ap < 0.3) f.f0 = p.f0; }
    });
    // 튀는 음높이(옥타브 실수) 정리: 앞뒤 5칸 가운데 값에서 크게 벗어나면 버림
    const f0s = out.map((f) => f.f0);
    out.forEach((f, i) => {
      if (f.f0 == null) return;
      const near = f0s.slice(Math.max(0, i - 5), i + 6).filter((v) => v != null);
      const m = median(near); if (m && Math.abs(12 * Math.log2(f.f0 / m)) > 5) f.f0 = null;
    });
    const ref = median(out.filter((f) => f.f0).map((f) => f.f0)) || 150;
    out.forEach((f) => { f.st = f.f0 ? 12 * Math.log2(f.f0 / ref) : null; });
    // 세기 매끄럽게(50ms)
    out.forEach((f, i) => { const w = out.slice(Math.max(0, i - 2), i + 3); f.sm = mean(w.map((x) => x.db)); });
    return { fr: out, floor, ref };
  }

  // 2) 문장 표시 → 음절마다 예상 위치(0~1)와 세기
  function expected(pro) {
    const syl = [];
    pro.w.forEach(([word, lv, n, prim, rise], wi) => {
      for (let s = 0; s < n; s++) {
        const str = s === prim ? lv : 0;
        syl.push({ wi, word, str, w: str === 2 ? 1.6 : str === 1 ? 1.3 : 0.75 });
      }
      if (/[,]$/.test(word) || rise) syl.push({ pause: true, w: 0.9 });
    });
    const tot = syl.reduce((s, x) => s + x.w, 0); let acc = 0;
    syl.forEach((x) => { x.pos = (acc + x.w / 2) / tot; acc += x.w; });
    return syl.filter((x) => !x.pause);
  }

  // 3) 비교
  function analyze(samples, sr, pro) {
    const { fr } = frames(samples, sr);
    const floor = pct(fr.map((f) => f.db), 0.15);
    const speech = fr.map((f) => f.sm > floor + 10);
    const a = speech.indexOf(true), b = speech.lastIndexOf(true);
    if (a < 0 || (b - a) < 40) return { ok: false, why: 'short' };
    const voiced = fr.slice(a, b + 1).filter((f) => f.st != null);
    if (voiced.length < 15) return { ok: false, why: 'novoice' };
    const T0 = fr[a].t, T1 = fr[b].t, dur = T1 - T0;
    const rel = (t) => (t - T0) / dur;

    // 음절 봉우리 찾기
    const peaks = [];
    for (let i = a + 1; i < b; i++) {
      const v = fr[i].sm;
      if (!(v >= fr[i - 1].sm && v > fr[i + 1].sm) || !speech[i]) continue;
      let L = v, R = v;
      for (let k = i - 1; k >= Math.max(a, i - 25) && fr[k].sm <= v; k--) L = Math.min(L, fr[k].sm);
      for (let k = i + 1; k <= Math.min(b, i + 25) && fr[k].sm <= v; k++) R = Math.min(R, fr[k].sm);
      if (v - Math.max(L, R) < 2) continue;
      const near = fr.slice(Math.max(a, i - 4), i + 5).filter((f) => f.st != null);
      if (!near.length) continue;
      let w = 0; for (let k = i; k >= a && fr[k].sm > v - 4; k--) w++; for (let k = i + 1; k <= b && fr[k].sm > v - 4; k++) w++;
      peaks.push({ i, t: fr[i].t, pos: rel(fr[i].t), db: v, st: median(near.map((f) => f.st)), dur: w });
    }
    // 90ms 안에 겹치면 센 것만
    peaks.sort((p, q) => q.db - p.db);
    const kept = [];
    peaks.forEach((p) => { if (!kept.some((k) => Math.abs(k.t - p.t) < 0.09)) kept.push(p); });
    kept.sort((p, q) => p.t - q.t);
    if (!kept.length) return { ok: false, why: 'novoice' };
    // 강세 세기 = 평균보다 얼마나 큰가(3dB) + 높은가(2반음) + 긴가(50ms). 고정 단위라 밋밋하게 읽으면 차이가 작게 나온다.
    const mDb = mean(kept.map((p) => p.db)), mSt = mean(kept.map((p) => p.st)), mDu = mean(kept.map((p) => p.dur));
    kept.forEach((p) => { p.prom = (p.db - mDb) / 3 + 0.8 * (p.st - mSt) / 2 + 0.6 * (p.dur - mDu) / 5; });

    // 강세 맞추기
    const syl = expected(pro);
    const want = syl.filter((s) => s.str > 0);
    const S = want.length;
    const top = kept.slice().sort((p, q) => q.prom - p.prom).slice(0, S);
    const used = new Set(); const tol = 0.12; // 실제 말은 빠르기가 들쭉날쭉해 조금 넉넉하게
    const order = want.slice().sort((x, y) => y.str - x.str);
    order.forEach((s) => {
      let best = null;
      top.forEach((p, k) => { if (used.has(k)) return; const d = Math.abs(p.pos - s.pos); if (d <= tol && (!best || d < best.d)) best = { k, d, p }; });
      if (best) { used.add(best.k); s.hit = best.p; }
    });
    const matched = want.filter((s) => s.hit).length;
    const nuc = want.filter((s) => s.str === 2).pop();
    const top2 = kept.slice().sort((p, q) => q.prom - p.prom).slice(0, 2);
    const nucleusOk = !!nuc && kept.some((p) => Math.abs(p.pos - nuc.pos) <= tol && top2.includes(p));
    const rest = kept.filter((p) => !top.includes(p));
    const contrast = rest.length ? mean(top.map((p) => p.prom)) - mean(rest.map((p) => p.prom)) : 2;

    // 억양: 중심 단어부터 끝까지 높낮이 변화
    const tn = nuc ? (nuc.hit ? nuc.hit.t : T0 + nuc.pos * dur) : T0 + 0.7 * dur;
    let tail = fr.slice(a, b + 1).filter((f) => f.st != null && f.t >= tn - 0.05);
    if (tail.length < 8) tail = voiced.slice(Math.floor(voiced.length * 0.65));
    const k = Math.max(3, Math.floor(tail.length * 0.25));
    const startLv = median(tail.slice(0, k).map((f) => f.st)), endLv = median(tail.slice(-k).map((f) => f.st));
    const delta = endLv - startLv;
    const got = delta <= -1.5 ? 'F' : delta >= 1.5 ? 'R' : 'flat';
    const toneOk = got === pro.t;

    const flat = contrast < 0.8;
    const score = Math.round((toneOk ? 40 : got === 'flat' ? 15 : 0) + (S ? (matched / S) * 50 : 50) * (flat ? 0.4 : 1) + (nucleusOk && !flat ? 10 : 0));
    const words = pro.w.map((w, wi) => {
      const s = want.find((x) => x.wi === wi);
      return { word: w[0], lv: w[1], hit: s ? !!s.hit : null };
    });
    return {
      ok: true, score, tone: { want: pro.t, got, delta: Math.round(delta * 10) / 10 }, stress: { want: S, matched, nucleusOk, flat },
      words, dur: Math.round(dur * 10) / 10,
      graph: {
        pitch: fr.slice(a, b + 1).map((f) => (f.st == null ? null : [rel(f.t), f.st])),
        level: fr.slice(a, b + 1).filter((_, i) => i % 2 === 0).map((f) => [rel(f.t), f.sm - floor]),
        want: want.map((s) => ({ pos: s.pos, word: s.word, str: s.str, hit: !!s.hit })),
        peaks: top.map((p) => ({ pos: p.pos, st: p.st })),
      },
    };
  }

  const api = { analyze, frames, expected };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ProsodyCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
