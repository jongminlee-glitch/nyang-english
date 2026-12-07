/* 냥이 영어회화 — 프론트엔드 (GitHub Pages)
 * 백엔드: Apps Script 웹 앱 (text/plain POST, 비밀번호 확인)
 */
(() => {
'use strict';

const API = 'https://script.google.com/macros/s/AKfycbynbhC9RDS5oTgbVjhnOQm69_8FocCBmzSaYEgHqUrf7Z8gomWt7EC_P_GaHY_ICBoavg/exec';
const VERSION = 'MVP 1.4';
const MAX_TURNS = 6, TWIST_TURN = 3, CONF_MIN = 0.7, REVIEW_BATCH = 8;

/* ---------- 작은 도우미 ---------- */
const $app = document.getElementById('app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const store = {
  get(k, d) { try { const v = localStorage.getItem('nyang_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('nyang_' + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem('nyang_' + k); } catch (e) {} }
};
function toast(msg, ms) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms || 2600);
}
const todayKST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

/* ---------- 고양이 (오리지널 SVG) ---------- */
function cat(size, opts) {
  opts = opts || {};
  const hat = document.body.classList.contains('xmas');
  const mood = opts.mood || 'happy';
  const eyes = mood === 'think'
    ? '<path d="M37 52 q5 -4 10 0" stroke="#2B2420" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M63 52 q5 -4 10 0" stroke="#2B2420" stroke-width="3" fill="none" stroke-linecap="round"/>'
    : '<ellipse cx="42" cy="53" rx="4.5" ry="5.5" fill="#2B2420"/><ellipse cx="68" cy="53" rx="4.5" ry="5.5" fill="#2B2420"/><circle cx="43.5" cy="51" r="1.5" fill="#fff"/><circle cx="69.5" cy="51" r="1.5" fill="#fff"/>';
  return `<svg width="${size}" height="${size}" viewBox="0 0 110 110" aria-hidden="true" style="flex:none">
    <path d="M18 40 L26 8 L46 28 Z" fill="#F0A060"/><path d="M92 40 L84 8 L64 28 Z" fill="#F0A060"/>
    <path d="M25 33 L29 17 L39 28 Z" fill="#F7C9A6"/><path d="M85 33 L81 17 L71 28 Z" fill="#F7C9A6"/>
    <ellipse cx="55" cy="60" rx="40" ry="35" fill="#F0A060"/>
    <path d="M40 30 q15 -8 30 0" stroke="#D9843F" stroke-width="5" fill="none" stroke-linecap="round"/>
    <ellipse cx="55" cy="72" rx="20" ry="14" fill="#FFF1E3"/>
    ${eyes}
    <path d="M51 64 L59 64 L55 69 Z" fill="#D9637A"/>
    <path d="M55 69 q-5 6 -10 2 M55 69 q5 6 10 2" stroke="#2B2420" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M20 62 L34 64 M20 70 L34 69 M90 62 L76 64 M90 70 L76 69" stroke="#2B2420" stroke-width="1.6" stroke-linecap="round"/>
    <ellipse cx="33" cy="67" rx="5" ry="3" fill="#F49A8C" opacity=".55"/><ellipse cx="77" cy="67" rx="5" ry="3" fill="#F49A8C" opacity=".55"/>
    ${hat ? '<path d="M30 30 Q55 -12 86 22 L80 30 Z" fill="#C0392B"/><rect x="26" y="26" width="58" height="9" rx="4.5" fill="#fff"/><circle cx="88" cy="20" r="6" fill="#fff"/>' : ''}
  </svg>`;
}
function coach(msg, mood) { return `<div class="coach">${cat(64, { mood })}<div class="bubble">${msg}</div></div>`; }

/* ---------- 설정 ---------- */
const prefs = Object.assign({ hints: true, voice: '', rate: 0.95, xmas: 'auto', confirmAlways: false }, store.get('prefs', {}));
function savePrefs() { store.set('prefs', prefs); applySkin(); }
function applySkin() {
  const dec = new Date().getMonth() === 11;
  const on = prefs.xmas === 'on' || (prefs.xmas === 'auto' && dec);
  document.body.classList.toggle('xmas', on);
  const snow = document.getElementById('snow');
  if (on && !snow.childElementCount) {
    for (let i = 0; i < 18; i++) {
      const f = document.createElement('i'); f.textContent = i % 3 ? '•' : '❄';
      f.style.left = Math.random() * 100 + 'vw'; f.style.fontSize = (8 + Math.random() * 12) + 'px';
      f.style.opacity = .5 + Math.random() * .5;
      f.style.animationDuration = (8 + Math.random() * 10) + 's'; f.style.animationDelay = (-Math.random() * 15) + 's';
      snow.appendChild(f);
    }
  }
}

/* ---------- 서버 ---------- */
let pw = store.get('pw', '');
async function api(action, body, timeoutMs) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), timeoutMs || 45000);
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action, pw }, body || {})), signal: ctl.signal });
    const j = await r.json();
    if (!j.ok) {
      if (j.error === 'auth') { store.del('pw'); pw = ''; go('login'); throw new Error('비밀번호가 맞지 않아요'); }
      const known = { bad_model_json: 'AI 응답 형식이 잠깐 꼬였어요', note_not_found: '그 표현을 찾지 못했어요', unknown_action: '앱을 새로고침해 주세요' };
      throw new Error(known[j.error] || '서버가 잠깐 바빠요. 다시 시도해 주세요');
    }
    return j.data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('응답이 너무 늦어요. 다시 시도해 주세요');
    throw e;
  } finally { clearTimeout(tm); }
}

/* ---------- 음성 ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const normLang = l => (l || '').replace('_', '-');
let voices = [];
function loadVoices() { voices = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)); }
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function pickVoice() {
  return voices.find(v => v.name === prefs.voice) || voices.find(v => normLang(v.lang) === 'en-US') || voices[0];
}
window._utt = null; window._rec = null;
let speaking = false;
let hushGen = 0;
function hush() { hushGen++; stopAudio(); try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {} }
/* ---------- 고품질 음성 (서버의 Google Chirp 3 HD) → 실패하면 폰 음성 ---------- */
const DEFAULT_VOICE = 'en-US-Chirp3-HD-Aoede';
const ttsCache = new Map();   // key -> Promise<base64|null>
window._audio = null;
const cloudOn = () => prefs.cloudVoice !== false && S.state && S.state.ttsOn;
function ttsKey(text, voice) { return (voice || DEFAULT_VOICE) + '|' + text; }
function prefetchTTS(text, voice) {
  if (!cloudOn() || !text) return null;
  const k = ttsKey(text, voice);
  if (!ttsCache.has(k)) ttsCache.set(k, api('tts', { text, voice: voice || DEFAULT_VOICE }, 20000).then(d => d && d.audio || null).catch(() => null));
  return ttsCache.get(k);
}
function putTTS(text, voice, b64) { if (b64) ttsCache.set(ttsKey(text, voice), Promise.resolve(b64)); }
let audioFin = null;
function stopAudio() { const a = window._audio; window._audio = null; try { a && a.pause(); } catch (e) {} const f = audioFin; audioFin = null; if (f) f(true); }
function playB64(b64, maxMs) {
  return new Promise(res => {
    stopAudio();
    const a = new Audio('data:audio/mpeg;base64,' + b64); window._audio = a;
    a.playbackRate = Math.min(1.1, Math.max(0.7, (Number(prefs.rate) || 0.95) / 0.95));
    let done = false, wd = 0;
    const fin = ok => { if (done) return; done = true; clearTimeout(wd); if (audioFin === fin) audioFin = null; if (window._audio === a) window._audio = null; speaking = false; res(ok); };
    audioFin = fin;
    a.onended = () => fin(true); a.onerror = () => fin(false);
    a.onloadedmetadata = () => { if (isFinite(a.duration)) { clearTimeout(wd); wd = setTimeout(() => { try { a.pause(); } catch (e) {} fin(true); }, a.duration / a.playbackRate * 1000 + 1500); } };
    wd = setTimeout(() => { try { a.pause(); } catch (e) {} fin(true); }, maxMs || 30000);
    speaking = true;
    a.play().catch(() => fin(false));
  });
}
async function speak(text, voice) {
  if (!text) return;
  if (listening) { toast('말하는 중에는 소리를 재생하지 않아요'); return; }
  const gen = hushGen;
  if (cloudOn()) {
    const b64 = await Promise.race([prefetchTTS(text, voice), sleep(5000).then(() => null)]);
    if (gen !== hushGen || listening) return;   // 기다리는 사이 끊었거나 말하기 시작함
    if (b64 && await playB64(b64, 4000 + text.length * 120)) return;
    if (gen !== hushGen || listening) return;
  }
  return speakDevice(text);
}
function speakDevice(text) {
  return new Promise(res => {
    if (!('speechSynthesis' in window) || !text) return res();
    stopAudio(); speechSynthesis.cancel(); speaking = true;
    setTimeout(() => {
      const u = new SpeechSynthesisUtterance(text); window._utt = u;
      const v = pickVoice(); if (v) { u.voice = v; u.lang = normLang(v.lang); } else u.lang = 'en-US';
      u.rate = Number(prefs.rate) || 0.95;
      const done = () => { speaking = false; res(); };
      u.onend = done; u.onerror = done;
      speechSynthesis.speak(u);
      setTimeout(() => { if (speaking && !speechSynthesis.speaking) done(); }, 1500 + text.length * 120);
    }, 250);
  });
}
let micReady = false;
async function ensureMic() {
  if (micReady) return;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach(t => t.stop()); micReady = true;
  } catch (e) { throw new Error('마이크 권한이 필요해요. 주소창 옆 자물쇠에서 마이크를 허용해 주세요'); }
}
let listening = null;
/* 버튼을 다시 누를 때까지 계속 듣기.
 * 안드로이드 크롬은 말이 잠깐 끊기면 인식을 스스로 끝내므로, 사용자가 멈추기 전까지 자동으로 다시 시작하고
 * 조각들을 이어 붙인다. 최대 90초. */
function liveBox(text, html) {
  let el = document.getElementById('liveTx');
  if (text == null) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'liveTx'; el.className = 'livebox'; document.body.appendChild(el); }
  el.innerHTML = '<span class="rec-dot"></span> ' + (text ? (html ? text : esc(text)) : '<span style="opacity:.7">듣고 있어요… 다 말했으면 🎙️를 다시 눌러요</span>');
}
function listenWS() {
  return new Promise(async (res, rej) => {
    if (!SR) return rej(new Error('이 브라우저는 음성 인식을 지원하지 않아요. 키보드로 입력해 주세요'));
    const N = t => String(t || '').toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
    const sess = { stopped: false, canceled: false, done: false, rec: null, parts: [], confs: [], alts: [], interim: '', fatal: null, t0: Date.now(), empty: 0,
      stop() { this.stopped = true; try { this.rec && this.rec.stop(); } catch (e) {} clearTimeout(this.wd); this.wd = setTimeout(finish, 1500); },
      cancel() { this.canceled = true; this.stopped = true; try { this.rec && this.rec.abort(); } catch (e) {} finish(); } };
    listening = sess;
    const finish = () => {
      if (sess.done) return; sess.done = true; clearTimeout(sess.wd);
      if (listening === sess) { listening = null; liveBox(null); }
      if (sess.canceled) return rej(new Error('canceled'));
      const text = sess.parts.concat(sess.interim ? [sess.interim] : []).join(' ').replace(/\s+/g, ' ').trim();
      if (!text) return rej(new Error(sess.fatal || '잘 못 들었어요. 다시 말해 볼까요?'));
      const conf = sess.confs.length ? sess.confs.reduce((a, b) => a + b, 0) / sess.confs.length : (sess.interim ? 0.5 : 0);
      res({ text, conf, alts: sess.alts.slice(0, 6) });
    };
    try { await ensureMic(); } catch (e) { if (listening === sess) listening = null; return rej(e); }
    hush(); await sleep(300);
    if (sess.stopped) return finish();
    const show = () => liveBox(sess.parts.concat(sess.interim ? [sess.interim] : []).join(' '));
    const startOne = () => {
      const r = new SR(); sess.rec = r; window._rec = r;
      r.lang = 'en-US'; r.interimResults = true; r.maxAlternatives = 3; r.continuous = true;
      const mine = []; let got = false;   // finals committed from THIS recognizer session
      r.onresult = e => {
        if (sess.done) return; got = true;
        const fins = [], intr = [];
        for (let i = 0; i < e.results.length; i++) { const a = e.results[i][0], t = (a.transcript || '').trim(); if (!t) continue;
          if (e.results[i].isFinal) fins.push({ t, c: a.confidence, alts: [...e.results[i]].slice(1).map(x => (x.transcript || '').trim()).filter(Boolean) }); else intr.push(t); }
        /* 한 목록 안에서 "I want" → "I want a latte"처럼 자라는 결과는 마지막 것만 */
        const fl = fins.filter((f, i) => !(fins[i + 1] && N(fins[i + 1].t) !== N(f.t) && (N(fins[i + 1].t) + ' ').startsWith(N(f.t) + ' ')));
        /* 목록이 새로 시작되든(reset) 누적되든, 이 세션에서 이미 넣은 문장은 개수만큼 건너뛴다 */
        const seen = {}; mine.forEach(t => { seen[t] = (seen[t] || 0) + 1; });
        fl.forEach(f => { const k = N(f.t); if (seen[k]) { seen[k]--; return; } mine.push(k); sess.parts.push(f.t); if (f.c) sess.confs.push(f.c); sess.alts.push(...f.alts); });
        let it = intr.join(' ');
        sess.interim = it; show();
      };
      r.onerror = e => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { sess.fatal = '마이크가 막혀 있어요. 브라우저 설정에서 허용해 주세요'; sess.stopped = true; }
        else if (e.error === 'network') sess.netErr = (sess.netErr || 0) + 1;
      };
      r.onend = () => {
        if (sess.rec !== r || sess.done) return;
        if (sess.interim) { sess.parts.push(sess.interim); sess.interim = ''; }
        sess.empty = got ? 0 : sess.empty + 1;
        if (sess.stopped || Date.now() - sess.t0 > 90000 || sess.empty >= 3 || (sess.netErr || 0) >= 2) return finish();
        liveBox((sess.parts.join(' ') + ' ⏳').trim());
        try { startOne(); } catch (e) { setTimeout(() => { if (sess.stopped) return finish(); try { startOne(); } catch (e2) { finish(); } }, 300); }
      };
      r.start();
    };
    liveBox('');
    try { startOne(); } catch (e) { await sleep(400); try { startOne(); } catch (e2) { sess.fatal = '음성 인식을 시작하지 못했어요. 다시 눌러 주세요'; finish(); } }
  });
}
/* ---------- 녹음 방식: 버튼을 다시 누를 때까지 계속 녹음 → 서버에서 Google STT로 한 번에 변환 ----------
 * 크롬 음성 인식을 쓰지 않으므로 쉬어도 끊기지 않고 「띵」 소리도 없다. 최대 60초. */
let sttBusy = false;
const useRecorder = () => prefs.recMode !== 'webspeech' && !!(S.state && S.state.sttOn) && !!window.MediaRecorder;
function listen(hints) { return useRecorder() ? listenRec(hints) : listenWS(); }
function sttHints() {
  if (S.screen === 'chat' && S.cv) return S.cv.sc.missions.map(m => m.en);
  if (S.screen === 'intro' && S.arg) { const sc = SCENES.find(x => x.id === S.arg); return sc ? sc.missions.map(m => m.en) : []; }
  return [];
}
function blobToB64(blob) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(blob); });
}
function listenRec(hints, raw) {
  return new Promise(async (res, rej) => {
    if (sttBusy) return rej(new Error('canceled'));
    const sess = { stopped: false, canceled: false, done: false, t0: Date.now(), rec: null, stream: null,
      stop() { this.stopped = true; try { this.rec && this.rec.state !== 'inactive' && this.rec.stop(); } catch (e) {} },
      cancel() { this.canceled = true; this.stopped = true; this.stop(); } };
    listening = sess;
    hush();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); }
    catch (e) { if (listening === sess) listening = null; return rej(new Error('마이크 권한이 필요해요. 주소창 옆 자물쇠에서 마이크를 허용해 주세요')); }
    sess.stream = stream; micReady = true;
    if (sess.stopped) { stream.getTracks().forEach(t => t.stop()); if (listening === sess) listening = null; return rej(new Error('canceled')); }
    const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
    let rec;
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined); }
    catch (e) { stream.getTracks().forEach(t => t.stop()); if (listening === sess) listening = null; return rej(new Error('이 브라우저는 녹음을 지원하지 않아요')); }
    sess.rec = rec;
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    /* 소리 크기 막대: 쉬어도 녹음 중이라는 걸 눈으로 확인 */
    let ac = null, an = null, buf = null;
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(stream).connect(an); buf = new Uint8Array(an.fftSize); } catch (e) { an = null; }
    const tick = setInterval(() => {
      if (sess.stopped) return;
      const sec = Math.floor((Date.now() - sess.t0) / 1000);
      let lvl = 0;
      if (an) { an.getByteTimeDomainData(buf); let m = 0; for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i] - 128)); lvl = Math.min(5, Math.round(m / 12)); }
      const bars = '▮'.repeat(lvl) + '▯'.repeat(5 - lvl);
      liveBox(`녹음 중 ${sec}초 <span style="letter-spacing:1px">${bars}</span>` + (sec >= 50 ? ' · <b>10초 뒤 자동으로 끝나요</b>' : ' · 쉬어도 계속 녹음돼요. 다 말했으면 🎙️'), true);
      if (sec >= 60) sess.stop();
    }, 150);
    rec.onstop = async () => {
      clearInterval(tick);
      try { ac && ac.close(); } catch (e) {}
      stream.getTracks().forEach(t => t.stop());
      if (listening === sess) listening = null;
      if (sess.canceled) { liveBox(null); return rej(new Error('canceled')); }
      const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
      if (Date.now() - sess.t0 < 700 || blob.size < 1200) { liveBox(null); return rej(new Error('잘 못 들었어요. 다시 말해 볼까요?')); }
      if (raw) { liveBox(null); try { return res({ b64: await blobToB64(blob), mime: blob.type }); } catch (e) { return rej(new Error('녹음을 읽지 못했어요. 다시 말해 주세요')); } }
      sttBusy = true; liveBox('⏳ 글자로 바꾸는 중…', true); if (S.screen === 'chat' && S.cv) drawDock();
      try {
        const b64 = await blobToB64(blob);
        const d = await api('stt', { audio: b64, mime: blob.type, phrases: (hints || sttHints()).slice(0, 20) }, 40000);
        sttBusy = false; liveBox(null);
        if (!d || !d.text) return rej(new Error('잘 못 들었어요. 조금 더 크게 다시 말해 볼까요?'));
        res({ text: d.text, conf: d.conf || 0.8, alts: d.alts || [] });
      } catch (e) {
        sttBusy = false; liveBox(null);
        rej(new Error('글자로 바꾸지 못했어요. 다시 말하거나 ⌨️로 입력해 주세요'));
      } finally { if (S.screen === 'chat' && S.cv) drawDock(); }
    };
    rec.start(250);
    liveBox('녹음 중 0초 · 쉬어도 계속 녹음돼요. 다 말했으면 🎙️', true);
  });
}
function stopListening() { if (listening && Date.now() - (listening.t0 || 0) >= 350) listening.stop(); }
function cancelListening() { const l = listening; listening = null; liveBox(null); if (l) l.cancel(); }

/* ---------- 상태 ---------- */
let S = { screen: 'home', state: null };
const played = () => store.get('played', {});   // { sceneId: 'YYYY-MM-DD' }
function markPlayed(id) { const p = played(); p[id] = todayKST(); store.set('played', p); }

function go(screen, arg, fromPop) {
  cancelListening(); hush();
  if (S.cv && screen !== 'chat' && screen !== 'summary') S.cv.dead = true;   // 늦게 온 응답 무시
  if (!fromPop && screen !== S.screen) { try { history.pushState({ s: screen }, ''); } catch (e) {} }
  S.screen = screen; S.arg = arg;
  window.scrollTo(0, 0);
  render();
}
function nav(active) {
  return `<nav class="nav"><div class="nav-in">
    <button class="${active === 'home' ? 'on' : ''}" data-go="home"><span class="i">🏠</span>홈</button>
    <button class="${active === 'places' ? 'on' : ''}" data-go="places"><span class="i">🗺️</span>장면</button>
    <button class="${active === 'notes' ? 'on' : ''}" data-go="notes"><span class="i">📒</span>오답노트</button>
    <button class="${active === 'settings' ? 'on' : ''}" data-go="settings"><span class="i">⚙️</span>설정</button>
  </div></nav>`;
}
function bindNav() { $app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go)); }

function render() {
  if (!pw && S.screen !== 'login') S.screen = 'login';
  const f = { login, home, places, intro, chat, summary, notes, review, level, settings }[S.screen] || home;
  f(S.arg);
}

/* ---------- 인앱 브라우저(카톡 등) 안내 ---------- */
const UA = navigator.userAgent || '';
const inApp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(UA) || !('speechSynthesis' in window) || !SR;
function chromeLink() {
  const u = location.href.replace(/^https?:\/\//, '');
  return /KAKAOTALK/i.test(UA) ? 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href)
    : 'intent://' + u + '#Intent;scheme=https;package=com.android.chrome;end';
}
function inAppBanner() {
  if (!inApp) return '';
  return `<div class="card" style="border-color:#E2574C;background:#FFF1EE">
    <b>⚠️ 이 화면에서는 음성이 안 돼요</b>
    <p class="muted" style="margin:4px 0 8px">카카오톡 같은 앱 안의 브라우저는 마이크·영어 음성을 지원하지 않아요. <b>크롬</b>으로 열어 주세요.</p>
    <a class="btn teal" href="${chromeLink()}" style="text-decoration:none">크롬으로 열기</a>
    <p class="muted" style="margin:4px 0 0;font-size:13px">안 되면: 오른쪽 위 ⋮ 메뉴 → "다른 브라우저로 열기"</p></div>`;
}

/* ---------- 로그인 ---------- */
function login() {
  $app.innerHTML = `
    <div style="height:8vh"></div>
    <div class="center">${cat(120)}</div>
    <h1 class="center" style="font-size:30px;margin:8px 0 4px">냥이 영어회화</h1>
    <p class="center muted">말하면서 배우는 구어체 영어</p>
    ${inAppBanner()}
    <div class="card">
      <input id="pwIn" class="field" type="password" placeholder="앱 비밀번호" autocomplete="current-password">
      <button class="btn" id="pwGo">시작하기</button>
      <div class="muted center" id="pwMsg"></div>
    </div>`;
  const go_ = async () => {
    const v = document.getElementById('pwIn').value.trim(); if (!v) return;
    pw = v; document.getElementById('pwMsg').textContent = '확인 중…';
    try { S.state = await api('state'); store.set('pw', pw); go('home'); }
    catch (e) { pw = ''; document.getElementById('pwMsg').textContent = e.message; }
  };
  document.getElementById('pwGo').onclick = go_;
  document.getElementById('pwIn').onkeydown = e => { if (e.key === 'Enter') go_(); };
}

/* ---------- 홈 ---------- */
function todaysScene() {
  const p = played();
  const fresh = SCENES.filter(s => !p[s.id]);
  const pool = fresh.length ? fresh : SCENES.slice().sort((a, b) => String(p[a.id]).localeCompare(String(p[b.id])));
  const d = Number(todayKST().replace(/-/g, ''));
  return fresh.length ? pool[d % pool.length] : pool[0];
}
function goalDone(st) { return st.todaySessions > 0 && !(Number(st.dueCount) > 0); }
function progressHtml(st) {
  const mins = Number(st.todayMinutes) || 0, pct = Math.min(100, Math.round(mins / 10 * 100));
  return `<div class="card" style="padding:12px 14px">
    <div class="row" style="justify-content:space-between"><b>오늘의 목표</b><span class="muted">${goalDone(st) ? '달성 🎉' : '10분 · 복습 + 장면 1개'}</span></div>
    <div style="height:10px;border-radius:6px;background:var(--line);margin:8px 0 6px;overflow:hidden"><div style="height:100%;width:${goalDone(st) ? 100 : Math.min(90, pct)}%;background:var(--orange)"></div></div>
    <div class="muted" style="font-size:14px">${!(Number(st.dueCount) > 0) ? '✅' : '⬜'} 복습 ${Number(st.todayReviews) || 0}개${Number(st.dueCount) > 0 ? ` (남은 ${st.dueCount})` : ''} · ${st.todaySessions ? '✅' : '⬜'} 장면 ${Number(st.todaySessions) || 0}개 · ${mins}분</div></div>`;
}
async function home() {
  const st = S.state;
  const sc = todaysScene();
  const streak = st ? st.streakNow : '–';
  const shields = st ? (Number(st.profile.shields) || 0) : 0;
  const due = st ? st.dueCount : 0;
  let msg;
  if (!st) msg = '불러오는 중이다냥…';
  else if (!st.profile.level) msg = '처음이구나냥! 먼저 <b>3문장 레벨 테스트</b>로 난이도를 맞춰 볼까?';
  else if (due > 0) msg = `복습할 표현이 <b>${due}개</b> 기다리고 있다냥. 잊기 전에 한 번 더!`;
  else if (goalDone(st)) msg = '오늘 목표 달성이다냥! 🎉 더 하고 싶으면 얼마든지.';
  else msg = '오늘의 장면으로 10분만 말해 볼까냥?';
  $app.innerHTML = `
    <div class="top">${cat(40)}<h1>냥이 영어회화</h1>
      <span class="pill" title="연속 학습일">🔥 ${streak}일</span>
      <span class="pill" title="츄르 쉴드: 하루 빠져도 연속 기록을 지켜 줘요">🐟 ${shields}</span></div>
    <div class="xbanner">🎄 메리 캣마스! 12월 한정 크리스마스 스킨</div>
    ${inAppBanner()}
    ${coach(msg)}
    ${st ? progressHtml(st) : ''}
    ${st && !st.profile.level ? `<button class="btn teal" id="lvBtn">🎙️ 레벨 테스트 (3문장, 2분)</button>` : ''}
    ${due > 0 ? `<button class="btn ${st && !st.profile.level ? 'ghost' : ''}" id="rvBtn">📒 오늘의 복습 ${due}개</button>` : ''}
    <h2 style="margin:18px 0 8px;font-size:20px">오늘의 장면</h2>
    <button class="tile" id="todayBtn" style="width:100%;aspect-ratio:16/9">
      <img src="${sc.img}" alt=""><span class="lbl" style="font-size:17px">${sc.emoji} ${esc(sc.title)}</span>
      <span class="credit">Photo: Pexels</span></button>
    <button class="btn ghost" data-go="places">🗺️ 다른 장소 고르기 (${SCENES.length}곳)</button>
    ${st ? `<p class="muted center">함께한 날 ${st.activeDays}일 · 저장한 표현 ${st.notesTotal}개 · 졸업 ${st.graduated}개</p>` : ''}
    ${nav('home')}`;
  bindNav();
  document.getElementById('todayBtn').onclick = () => go('intro', sc.id);
  const lv = document.getElementById('lvBtn'); if (lv) lv.onclick = () => go('level');
  const rv = document.getElementById('rvBtn'); if (rv) rv.onclick = () => go('review');
  if (!S.state || S.stateAge < Date.now() - 60000) {
    try { S.state = await api('state'); S.stateAge = Date.now(); if (S.screen === 'home') home(); }
    catch (e) { toast(e.message); }
  }
}

/* ---------- 장소 목록 ---------- */
function places() {
  const p = played();
  $app.innerHTML = `
    <div class="top"><h1>🗺️ 장면 고르기</h1></div>
    <p class="muted" style="margin-top:-6px">사진을 누르면 그 장소로 들어가요. 상대역은 매번 조금씩 다르게 반응해요.</p>
    <div class="grid">${SCENES.map(s => `
      <button class="tile" data-id="${s.id}"><img src="${s.img}" alt="" loading="lazy">
        ${p[s.id] ? '<span class="done">✓ 해봄</span>' : ''}
        <span class="lbl">${s.emoji} ${esc(s.title)}</span></button>`).join('')}</div>
    <p class="muted center" style="font-size:12px">Photos: Pexels</p>
    ${nav('places')}`;
  bindNav();
  $app.querySelectorAll('[data-id]').forEach(b => b.onclick = () => go('intro', b.dataset.id));
}

/* ---------- 장면 소개 ---------- */
const charName = sc => sc.character.split(',')[0].trim();
function intro(id) {
  const sc = SCENES.find(s => s.id === id) || SCENES[0];
  $app.innerHTML = `
    <div class="top"><button class="side" id="back">←</button><h1 style="font-size:20px">${sc.emoji} ${esc(sc.title)}</h1></div>
    <div class="hero"><img src="${sc.img}" alt=""><span class="credit">Photo: Pexels</span></div>
    <div class="card">
      <div style="font-size:16px">${esc(sc.scene_ko)}</div>
      <p class="muted" style="margin:8px 0 0">🙋 나의 역할: <b style="color:var(--ink)">${esc(sc.role_ko)}</b> · 상대: <b style="color:var(--ink)">${esc(charName(sc))}</b></p>
    </div>
    <div class="card">
      <h3 style="margin:0 0 6px">🎯 오늘 써 볼 표현</h3>
      <p class="muted" style="margin:0 0 4px">🔊로 듣고 🎙️로 한 번씩 따라 말해 보세요. 입에 붙어야 대화에서 나와요.</p>
      ${sc.missions.map((m, i) => `<div class="mission"><button class="icon-btn" data-say="${i}">🔊</button><button class="icon-btn" data-prac="${i}" id="prac${i}">🎙️</button>
        <div style="flex:1"><div class="en">${esc(m.en)}</div><div class="muted">${esc(m.ko)}</div></div><span id="pok${i}" style="font-size:20px"></span></div>`).join('')}
      <p class="muted" style="margin:8px 0 0">대화 중에 자연스럽게 쓰면 ✓ 표시가 돼요. 중간에 예상 못 한 일이 하나 생길 수도 있어요 😼</p>
    </div>
    <button class="btn" id="start">🎙️ 대화 시작</button>`;
  prefetchTTS(sc.opening, sc.voice);
  api('ping', {}, 15000).catch(() => {});
  document.getElementById('back').onclick = () => go('places');
  $app.querySelectorAll('[data-say]').forEach(b => b.onclick = () => speak(sc.missions[b.dataset.say].en.replace(/~/g, 'something')));
  const practiced = {};
  $app.querySelectorAll('[data-prac]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.prac, m = sc.missions[i];
    if (listening) { stopListening(); return; }
    b.textContent = '⏹'; b.classList.add('on');
    try {
      const r = await listen();
      const ok = missionHit(m.en, r.text) || similar(r.text, m.en.replace(/~/g, ' ')) >= 0.6;
      if (!b.isConnected) return;
      if (ok) { practiced[i] = true; document.getElementById('pok' + i).textContent = '✅'; toast('좋아요! ✓'); }
      else toast('이렇게 들렸어요: ' + r.text + ' — 한 번 더!', 3500);
    } catch (e) { if (e.message !== 'canceled' && b.isConnected) toast(e.message); }
    if (S.screen !== 'intro' || !b.isConnected) return;
    b.textContent = '🎙️';
    const n = Object.keys(practiced).length;
    document.getElementById('start').textContent = `🎙️ 대화 시작${n ? ` (따라 말하기 ${n}/${sc.missions.length})` : ''}`;
  });
  document.getElementById('start').onclick = async e => {
    if (e.currentTarget.disabled) return; e.currentTarget.disabled = true;
    cancelListening();
    try { await ensureMic(); } catch (e) { toast(e.message, 4000); }
    go('chat', newConversation(sc));
  };
}

/* ---------- 대화 ---------- */
function newConversation(sc) {
  return {
    sc, started: Date.now(),
    history: [{ role: 'user', content: '(Start the scene. Your opening line has already been said aloud.)' },
              { role: 'assistant', content: JSON.stringify({ reply: sc.opening, verdict: 'ok', hint_ko: '', better: '', better_ko: '', mission_used: [], asr_suspect: false, save: [], twist_now: false, end: false }) }],
    ui: [{ who: 'them', text: sc.opening }],
    turns: 0, hints: 0, asrFlags: 0, words: 0,
    missionsUsed: {}, saves: [], starred: [],
    pendingHint: null, busy: false, ended: false, textMode: !SR, confirm: null
  };
}
function chat(cv) {
  if (!cv) return go('home');
  S.cv = cv;
  drawChat();
  if (!cv.spokeOpening) { cv.spokeOpening = true; speakAndUnlock(cv.sc.opening); }
}
async function speakAndUnlock(text) {
  const cv = S.cv; cv.busy = true; drawDock();
  await speak(text, S.cv && S.cv.sc.voice);
  cv.busy = false; drawDock();
}
function drawChat() {
  const cv = S.cv, sc = cv.sc;
  $app.innerHTML = `
    <div class="chatbar">
      <div class="ttl"><button class="side" id="exit" style="width:40px;height:40px">✕</button>
        <img src="${sc.img}" alt=""><div style="flex:1"><div class="jua" style="font-size:17px">${esc(sc.title)}</div>
        <div class="muted" style="font-size:14px">내 차례 ${Math.min(cv.turns + 1, MAX_TURNS)}/${MAX_TURNS} · 힌트 ${prefs.hints ? '켬' : '끔'}</div></div></div>
      <div class="chips" style="margin-top:6px">${sc.missions.map(m => `<span class="chip ${cv.missionsUsed[m.en] ? 'on' : ''}">${cv.missionsUsed[m.en] ? '✓ ' : ''}${esc(m.en)}</span>`).join('')}</div>
    </div>
    <div class="msgs" id="msgs"></div>
    <div id="dockHost"></div>`;
  document.getElementById('exit').onclick = () => {
    if (cv.turns === 0 || confirm('대화를 그만둘까요? 지금까지 내용으로 마무리해요.')) finishChat();
  };
  drawMsgs(); drawDock();
}
function drawMsgs(scroll) {
  const cv = S.cv, box = document.getElementById('msgs'); if (!box) return;
  const name = charName(cv.sc);
  box.innerHTML = cv.ui.map((m, i) => {
    if (m.who === 'them') return `<div class="msg them"><div class="who">${esc(name)} <span style="font-size:11px">· 모르는 단어는 눌러 보세요</span></div>${wordsHtml(m.text, i)}
        ${m.ko ? `<div class="ko">${esc(m.ko)}</div>` : ''}
        ${cv.wordPick && cv.wordPick.i === i ? wordCardHtml(cv.wordPick) : ''}
        <div class="tools"><button class="icon-btn" data-replay="${i}">🔊</button><button class="icon-btn" data-tr="${i}">🌐 뜻</button>
        <button class="icon-btn" data-star="${i}">${m.starred ? '⭐' : '☆'} 저장</button></div></div>`;
    if (m.who === 'me') return `<div class="msg me ${m.struck ? 'struck' : ''}">${esc(m.text)}
        ${m.heard && !m.struck ? `<div style="font-size:13px;opacity:.9;margin-top:4px">🎧 이렇게 알아들었어요: <b>${esc(m.heard)}</b></div>` : ''}
        ${m.canAsr && !m.struck ? `<div class="tools"><button class="icon-btn" data-asr="${i}">🎤 인식 오류</button></div>` : ''}</div>`;
    if (m.who === 'fb') return fbHtml(m, i);
    if (m.who === 'sys') return `<div class="muted center" style="font-size:13px">${m.html}</div>`;
    return '';
  }).join('') + (cv.busy === 'think' ? `<div class="typing">${cat(34, { mood: 'think' })}<span class="dots"><span></span><span></span><span></span></span> ${cv.hearing ? '알아듣고 답하는 중…' : esc(name) + '가 생각 중…'}</div>` : '');
  box.querySelectorAll('[data-w]').forEach(w => w.onclick = () => pickWord(+w.dataset.i, w.dataset.w));
  box.querySelectorAll('[data-wsave]').forEach(b => b.onclick = () => saveWord());
  box.querySelectorAll('[data-wsay]').forEach(b => b.onclick = () => speak(cv.wordPick.word));
  box.querySelectorAll('[data-wclose]').forEach(b => b.onclick = () => { cv.wordPick = null; drawMsgs(false); });
  box.querySelectorAll('[data-rep]').forEach(b => b.onclick = () => repeatAfter(+b.dataset.rep));
  box.querySelectorAll('[data-replay]').forEach(b => b.onclick = () => speak(cv.ui[b.dataset.replay].text, cv.sc.voice));
  box.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => translateMsg(+b.dataset.tr));
  box.querySelectorAll('[data-star]').forEach(b => b.onclick = () => {
    const m = cv.ui[b.dataset.star]; m.starred = !m.starred; drawMsgs(false);
    toast(m.starred ? '마무리할 때 오답노트에 넣을게요' : '저장 취소');
    if (m.starred && !m.ko) api('translate', { text: m.text }).then(r => { m.ko = r.ko; }).catch(() => {});
  });
  box.querySelectorAll('[data-asr]').forEach(b => b.onclick = () => asrUndo(+b.dataset.asr));
  box.querySelectorAll('[data-fbsay]').forEach(b => b.onclick = () => speak(b.dataset.fbsay));
  box.querySelectorAll('[data-fbstar]').forEach(b => b.onclick = () => {
    const m = cv.ui[b.dataset.fbstar]; m.starred = !m.starred; drawMsgs(false);
  });
  box.querySelectorAll('[data-retry]').forEach(b => b.onclick = () => onMic());
  box.querySelectorAll('[data-skip]').forEach(b => b.onclick = () => skipHint());
  if (scroll !== false) setTimeout(() => { syncDock(); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); }, 60);
}
/* 상대 대사의 단어를 눌러 뜻 보기·저장 */
function wordsHtml(text, i) {
  return String(text).split(/(\s+)/).map(tok => {
    const w = tok.replace(/^[^A-Za-z']+|[^A-Za-z']+$/g, '');
    return w.length > 1 ? tok.replace(w, `<span class="w" data-i="${i}" data-w="${esc(w)}">${esc(w)}</span>`) : esc(tok);
  }).join('');
}
function wordCardHtml(p) {
  return `<div class="wcard"><b>${esc(p.word)}</b> <span class="muted">${p.ko ? esc(p.ko) : '뜻 찾는 중…'}</span>
    <div class="tools"><button class="icon-btn" data-wsay="1">🔊</button><button class="icon-btn" data-wsave="1">${p.saved ? '⭐ 저장됨' : '☆ 단어 저장'}</button><button class="icon-btn" data-wclose="1">닫기</button></div></div>`;
}
async function pickWord(i, word) {
  const cv = S.cv; const line = cv.ui[i] && cv.ui[i].text;
  const p = cv.wordPick = { i, word, ko: '', line, saved: !!cv.saves.find(x => norm(x.expression) === norm(word)) };
  drawMsgs(false);
  try {
    const r = await api('translate', { text: `Word: "${word}"\nIn this line: "${line}"\n(Give the Korean meaning of the word as used here, in a few words.)` });
    p.ko = r.ko || '';
    const sv = cv.saves.find(x => x.picked && norm(x.expression) === norm(word)); if (sv && !sv.meaning_ko) sv.meaning_ko = p.ko;
    if (cv.wordPick === p && S.cv === cv) drawMsgs(false);
  } catch (e) { p.ko = '뜻을 못 찾았어요'; if (cv.wordPick === p && S.cv === cv) drawMsgs(false); }
}
function saveWord() {
  const cv = S.cv, p = cv.wordPick; if (!p) return;
  if (!p.saved) { cv.saves.push({ expression: p.word, meaning_ko: p.ko && p.ko !== '뜻을 못 찾았어요' ? p.ko : '', type: 'word', picked: true, sceneLine: p.line }); p.saved = true; toast('마무리할 때 오답노트에 넣을게요'); }
  drawMsgs(false);
}
/* 교정 문장 따라 말하기 (서버 호출 없음) */
function similar(a, b) {
  const A = norm(a).split(' ').filter(Boolean), B = norm(b).split(' ').filter(Boolean);
  if (!A.length || !B.length) return 0;
  const bag = {}; B.forEach(w => bag[w] = (bag[w] || 0) + 1);
  let hit = 0; A.forEach(w => { if (bag[w]) { bag[w]--; hit++; } });
  return hit / Math.max(A.length, B.length);
}
async function repeatAfter(i) {
  const cv = S.cv, m = cv.ui[i]; if (!m) return;
  if (cv.repeating === i && listening) { stopListening(); return; }
  if (listening || cv.busy === 'think') return;
  if (cv.busy) { hush(); await sleep(80); cv.busy = false; }
  const target = m.better; cv.repeating = i;
  const p = listen(); drawDock();
  try {
    const r = await p; cv.repeating = null;
    if (S.cv !== cv) return;
    const ok = similar(r.text, target) >= 0.75;
    m.repeated = ok; m.repeatHeard = r.text;
    toast(ok ? '좋아요! 그대로 따라 했어요 ✓' : '조금 달라요. 한 번 더 해 볼까요?');
  } catch (e) { cv.repeating = null; if (e.message !== 'canceled') toast(e.message); }
  drawMsgs(false); drawDock();
}
function fbHtml(m, i) {
  const tools = `<div class="tools"><button class="icon-btn" data-fbsay="${esc(m.better)}">🔊</button><button class="icon-btn" data-rep="${i}">${m.repeated ? '✓ 따라 했어요' : '🎙️ 따라 말하기'}</button><button class="icon-btn" data-fbstar="${i}">${m.starred ? '⭐' : '☆'} 저장</button></div>`;
  if (m.kind === 'ok') return `<div class="fb ok">${m.selfFixed ? '🎉 스스로 고쳤다냥! 완벽해요.' : '✅ 좋아요!'}${m.better ? ` 이렇게 말해도 자연스러워요:<b class="en">${esc(m.better)}</b>${m.better_ko ? `<span class="muted">${esc(m.better_ko)}</span>` : ''}${tools}` : ''}</div>`;
  if (m.kind === 'hint') return `<div class="fb hint">💡 ${esc(m.hint_ko)}
      ${m.active ? `<div class="tools"><button class="icon-btn" data-retry="1">🎙️ 다시 말하기</button><button class="icon-btn" data-skip="1">그냥 넘어가기</button></div>` : ''}</div>`;
  return `<div class="fb fix">✏️ 이렇게 말하면 자연스러워요<b class="en">${esc(m.better)}</b>${m.better_ko ? `<span class="muted">${esc(m.better_ko)}</span>` : ''}
      ${tools}</div>`;
}
function drawDock() {
  const cv = S.cv, host = document.getElementById('dockHost'); if (!host || !cv) return;
  const oldTx = document.getElementById('tx'), keep = oldTx ? { v: oldTx.value, f: document.activeElement === oldTx, a: oldTx.selectionStart, b: oldTx.selectionEnd } : null;
  if (cv.ended) {
    host.innerHTML = `<div class="dock"><div class="dock-in"><button class="btn" id="fin">🐾 마무리하고 표현 저장하기</button></div></div>`;
    document.getElementById('fin').onclick = finishChat; return;
  }
  const disabled = cv.busy === 'think' || sttBusy;
  const label = sttBusy ? '글자로 바꾸는 중…' : cv.repeating != null ? (listening ? '따라 말하는 중… 끝나면 다시 눌러요' : '') : cv.busy === 'think' ? '생각 중…' : cv.busy ? '상대가 말하는 중 · 눌러서 끊고 말하기' : listening ? '듣는 중… 다 말했으면 🎙️를 다시 눌러요' : cv.confirm ? '맞으면 보내기, 아니면 고쳐서 보내요' : cv.pendingHint ? '힌트를 보고 다시 말해 보세요' : '눌러서 영어로 말하기';
  host.innerHTML = `<div class="dock"><div class="dock-in">
    ${cv.confirm ? `<div class="confirm"><div class="muted">이렇게 말한 거 맞아요?</div><textarea class="field" id="cfTx" rows="1" style="font-weight:700;resize:vertical;min-height:44px">${esc(cv.confirm.text)}</textarea>
      <div><button class="btn small" id="cfYes">보내기</button><button class="btn small ghost" id="cfNo">다시 말하기</button></div></div>` : ''}
    <div class="row" style="justify-content:center;gap:18px">
      <button class="side" id="kb" title="키보드로 입력">⌨️</button>
      <button class="mic ${listening ? 'live' : ''}" id="mic" ${disabled ? 'disabled' : ''} ${cv.confirm ? 'style="opacity:.45"' : ''}>🎙️</button>
      <button class="side" id="endBtn" title="대화 끝내기">🏁</button>
    </div>
    <div class="center muted dock-label" style="margin-top:4px">${label}</div>
    ${cv.textMode && !cv.confirm ? `<div class="textin"><input id="tx" placeholder="영어로 입력" autocomplete="off" autocapitalize="sentences"><button class="btn small" id="txGo" ${disabled ? 'disabled' : ''}>보내기</button></div>` : ''}
  </div></div>`;
  const nt = document.getElementById('tx');
  if (nt && keep) { nt.value = keep.v; if (keep.f) { nt.focus(); try { nt.setSelectionRange(keep.a, keep.b); } catch (e) {} } }
  document.getElementById('mic').onclick = () => (cv.repeating != null ? (listening && stopListening()) : onMic());
  document.getElementById('kb').onclick = () => { cv.textMode = !cv.textMode; drawDock(); const t = document.getElementById('tx'); if (t) t.focus(); };
  document.getElementById('endBtn').onclick = () => { if (cv.turns === 0 || confirm('여기서 대화를 마무리할까요?')) finishChat(); };
  if (cv.confirm) {
    document.getElementById('cfTx').oninput = e => { cv.confirm.edited = e.target.value; };
    if (cv.confirm.edited != null) document.getElementById('cfTx').value = cv.confirm.edited;
    document.getElementById('cfYes').onclick = () => {
      const r = cv.confirm, t = document.getElementById('cfTx').value.trim(); cv.confirm = null; if (!t) return drawDock();
      sendLine(t, t === r.text ? r : { conf: 1, alts: [] });
    };
    document.getElementById('cfNo').onclick = () => { cv.confirm = null; onMic(); };
  }
  const tx = document.getElementById('tx');
  if (tx) {
    const send = () => { const v = tx.value.trim(); if (v && cv.busy !== 'think') { tx.value = ''; sendLine(v, { conf: 1, alts: [] }); } };
    document.getElementById('txGo').onclick = send;
    tx.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) send(); };
  }
}
async function onMic() {
  const cv = S.cv; if (cv.busy === 'think') return;
  if (listening) { if (Date.now() - listening.t0 < 350) return; stopListening(); return; }
  if (cv.busy) { hush(); await sleep(80); cv.busy = false; }   // 상대 말 끊고 말하기
  cv.confirm = null;
  if (useRecorder()) return onMicTalk(cv);
  const p = listen(); drawDock();
  try {
    const r = await p;
    if (prefs.confirmAlways || (r.conf > 0 && r.conf < CONF_MIN)) { cv.confirm = r; drawDock(); return; }
    drawDock(); sendLine(r.text, r);
  } catch (e) { drawDock(); if (e.message !== 'canceled') toast(e.message); }
}
/* 녹음 방식: 녹음 → (서버에서) 글자 변환 + 대화를 한 번에 */
async function onMicTalk(cv) {
  const p = listenRec(sttHints(), true); drawDock();
  let rec;
  try { rec = await p; } catch (e) { drawDock(); if (e.message !== 'canceled') toast(e.message); return; }
  if (S.cv !== cv || cv.dead) return;
  cv.busy = 'think'; cv.hearing = true; drawMsgs(); drawDock();
  let r;
  try {
    r = await api('talk', { audio: rec.b64, mime: rec.mime, phrases: sttHints(), confirmAlways: !!prefs.confirmAlways,
      scene: Object.assign({}, cv.sc, { maxTurns: MAX_TURNS, twistTurn: TWIST_TURN }), history: cv.history, hintsOn: prefs.hints,
      isRetry: !!cv.pendingHint, tts: false }, 60000);
  } catch (e) {
    if (S.cv !== cv || cv.dead) return;
    cv.busy = false; cv.hearing = false; drawMsgs(); drawDock();
    toast('잘 전달되지 않았어요. 다시 말해 주세요', 3500); return;
  }
  if (S.cv !== cv || cv.dead) return;
  cv.busy = false; cv.hearing = false;
  const st = r.stt || {};
  if (!st.text) { drawMsgs(); drawDock(); toast('잘 못 들었어요. 조금 더 크게 다시 말해 볼까요?'); return; }
  if (!r.chat) { cv.confirm = { text: st.text, conf: st.conf || 0.5, alts: st.alts || [] }; drawMsgs(); drawDock(); return; }
  sendLine(st.text, { conf: st.conf, alts: st.alts || [] }, r.chat);
}
async function sendLine(text, asr, pre) {
  const cv = S.cv; if (cv.busy === 'think' && !pre) return;
  cancelListening(); hush(); cv.busy = false;
  const snap = { missions: Object.assign({}, cv.missionsUsed), saves: cv.saves.length, words: cv.words, hints: cv.hints };
  const isRetry = !!cv.pendingHint, savedHint = cv.pendingHint;
  if (cv.pendingHint) { cv.pendingHint.fb.active = false; cv.pendingHint = null; }
  cv.ui.push({ who: 'me', text, canAsr: true, snap });
  cv.ui.forEach((m, i) => { if (m.who === 'me' && i < cv.ui.length - 1) m.canAsr = false; });
  cv.history.push({ role: 'user', content: text });
  cv.words += text.split(/\s+/).filter(Boolean).length;
  cv.busy = 'think'; drawMsgs(); drawDock();
  let d;
  try {
    d = pre || await api('chat', { scene: Object.assign({}, cv.sc, { maxTurns: MAX_TURNS, twistTurn: TWIST_TURN }),
      history: cv.history, hintsOn: prefs.hints, isRetry,
      tts: false, asrConf: asr && asr.conf ? asr.conf : null, asrAlts: asr && asr.alts ? asr.alts : [] });
  } catch (e) {
    if (cv.dead || S.cv !== cv) return;
    cv.history.pop(); cv.ui.pop(); cv.busy = false;
    if (savedHint) { savedHint.fb.active = true; cv.pendingHint = savedHint; }
    cv.confirm = { text, conf: 1, alts: (asr && asr.alts) || [] };   // 말한 내용은 그대로 두고 「보내기」만 다시
    drawMsgs(); drawDock();
    toast('연결이 잠깐 끊겼어요. 보내기를 다시 눌러 주세요', 3500); return;
  }
  if (cv.dead || S.cv !== cv || S.screen !== 'chat') return;   // 그사이 나간 대화의 늦은 응답
  /* 음성 인식이 잘못 들은 단어를 Claude가 문맥으로 바로잡은 경우 */
  if (d.understood && norm(d.understood) !== norm(text)) {
    const me = cv.ui[cv.ui.length - 1]; if (me && me.who === 'me') me.heard = d.understood;
    cv.history[cv.history.length - 1].content = d.understood;
    text = d.understood;
  }
  cv.sc.missions.forEach(m => {
    if (missionHit(m.en, text) || (d.mission_used || []).some(u => norm(u) === norm(m.en) || missionHit(m.en, u))) cv.missionsUsed[m.en] = true;
  });
  if (!d.asr_suspect) (d.save || []).forEach(s => { if (s && s.expression && !cv.saves.find(x => norm(x.expression) === norm(s.expression))) cv.saves.push(Object.assign({ said: text }, s)); });

  if (d.verdict === 'hint' && prefs.hints && !isRetry && d.hint_ko) {
    cv.hints++;
    const fb = { who: 'fb', kind: 'hint', hint_ko: d.hint_ko, active: true };
    cv.ui.push(fb);
    cv.history.pop();                    // 다시 말할 때까지 상대 대답은 보류
    cv.pendingHint = { fb, d, text };
    cv.busy = false; drawMsgs(); drawDock();
    return;
  }
  applyReply(d, text, isRetry);
}
function skipHint() {
  const cv = S.cv, ph = cv.pendingHint; if (!ph) return;
  ph.fb.active = false; cv.pendingHint = null;
  cv.history.push({ role: 'user', content: ph.text });
  const d = ph.d;
  if (d.better) cv.ui.push({ who: 'fb', kind: 'fix', better: d.better, better_ko: d.better_ko });
  applyReply(Object.assign({}, d, { verdict: 'skip' }), ph.text);
}
async function applyReply(d, said, wasRetry) {
  const cv = S.cv; if (!cv || cv.dead) return;
  if (d.asr_suspect) { /* 인식 오류로 보이면 문장 교정은 생략 */ }
  else if (d.verdict === 'ok') {
    cv.ui.push({ who: 'fb', kind: 'ok', selfFixed: !!wasRetry, better: d.better && norm(d.better) !== norm(said) ? d.better : '', better_ko: d.better_ko, said });
    if (wasRetry) cv.saves.push({ expression: said, meaning_ko: '스스로 고친 문장', type: 'fix', picked: true });
  }
  else if (d.verdict === 'fix' || d.verdict === 'hint') cv.ui.push({ who: 'fb', kind: 'fix', better: d.better || said, better_ko: d.better_ko, said });
  const lastMe = [...cv.ui].reverse().find(m => m.who === 'me');
  if (d.asr_suspect && !(lastMe && lastMe.heard)) cv.ui.push({ who: 'sys', html: '🎤 인식이 이상했다면 내 말풍선의 <b>인식 오류</b>를 눌러 다시 말해도 돼요' });
  const dNoAudio = Object.assign({}, d); delete dNoAudio.audio;
  cv.history.push({ role: 'assistant', content: JSON.stringify(dNoAudio) });
  if (d.audio) putTTS(d.reply, cv.sc.voice, d.audio); else prefetchTTS(d.reply, cv.sc.voice);
  cv.turns++;
  cv.ui.push({ who: 'them', text: d.reply || '…' });
  if (d.end || cv.turns >= MAX_TURNS) cv.ended = true;
  cv.busy = true; drawMsgs(); drawDock();
  const t = document.querySelector('.chatbar .muted'); if (t) t.textContent = `내 차례 ${Math.min(cv.turns + 1, MAX_TURNS)}/${MAX_TURNS} · 힌트 ${prefs.hints ? '켬' : '끔'}`;
  const chips = document.querySelector('.chatbar .chips');
  if (chips) chips.innerHTML = cv.sc.missions.map(m => `<span class="chip ${cv.missionsUsed[m.en] ? 'on' : ''}">${cv.missionsUsed[m.en] ? '✓ ' : ''}${esc(m.en)}</span>`).join('');
  putTTS(d.reply, cv.sc.voice, d.audio); delete d.audio;
  await speak(d.reply, cv.sc.voice);
  if (S.cv !== cv) return;
  cv.busy = false; drawDock();
}
function asrUndo(i) {
  const cv = S.cv; if (cv.busy) return;
  const m = cv.ui[i]; if (!m || m.who !== 'me') return;
  m.struck = true; m.canAsr = false; cv.asrFlags++;
  // 이 줄 이후(피드백·상대 대답)를 되돌리고 같은 차례를 다시
  const after = cv.ui.slice(i + 1);
  const hadReply = after.some(x => x.who === 'them');
  cv.ui = cv.ui.slice(0, i + 1);
  if (cv.pendingHint) { cv.pendingHint = null; }
  else if (hadReply) { cv.history.splice(-2, 2); cv.turns = Math.max(0, cv.turns - 1); cv.ended = false; }
  else { /* 힌트 대기 중이면 히스토리에 아직 없음 */ }
  if (m.snap) { cv.missionsUsed = m.snap.missions; cv.saves = cv.saves.filter((x, k) => k < m.snap.saves || x.picked); cv.words = m.snap.words; cv.hints = m.snap.hints; }
  drawChat(); toast('다시 말해 주세요. 이 줄은 기록에서 뺐어요');
}
async function translateMsg(i) {
  const cv = S.cv, m = cv.ui[i]; if (!m || m.ko) return;
  m.ko = '번역 중…'; drawMsgs();
  try { m.ko = (await api('translate', { text: m.text })).ko; } catch (e) { m.ko = ''; toast(e.message); }
  drawMsgs();
}
function missionHit(tpl, said) {
  const parts = norm(tpl).split('~').map(x => x.trim()).filter(x => x.length > 1);
  const t = ' ' + norm(said) + ' ';
  return parts.length > 0 && parts.every(p => t.includes(' ' + p + ' ') || t.includes(' ' + p) );
}
const norm = s => String(s || '').toLowerCase().replace(/[^a-z' ~]/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------- 마무리 ---------- */
function finishChat() {
  const cv = S.cv; cancelListening(); hush();
  cv.ended = true; cv.dead = true;
  const items = [];
  const push = (it, checked) => { if (!it.expression || items.find(x => norm(x.expression) === norm(it.expression))) return; items.push(Object.assign({ checked }, it)); };
  let lastThem = cv.sc.opening;
  cv.ui.forEach(m => {
    if (m.who === 'fb' && m.kind === 'fix' && m.better) push({ expression: m.better, meaning: m.better_ko || '', type: 'fix', said: m.said || '', sceneLine: lastThem }, true);
    if (m.who === 'fb' && m.starred && m.better) push({ expression: m.better, meaning: m.better_ko || '', type: 'fix', said: m.said || '', sceneLine: lastThem }, true);
    if (m.who === 'them' && m.starred) push({ expression: m.text, meaning: m.ko || '', type: 'line', sceneLine: m.text }, true);
    if (m.who === 'them') lastThem = m.text;
  });
  cv.saves.forEach(s => push({ expression: s.expression, meaning: s.meaning_ko || '', type: s.type || 'word', said: s.said || '', sceneLine: s.sceneLine || '' }, s.type !== 'word' || !!s.picked));
  cv.sc.missions.forEach(m => { if (!cv.missionsUsed[m.en]) push({ expression: m.en, meaning: m.ko, type: 'mission' }, cv.turns > 0); });
  cv.saveItems = items;
  go('summary', cv);
}
function summary(cv) {
  if (!cv) return go('home');
  const used = cv.sc.missions.filter(m => cv.missionsUsed[m.en]).length;
  const mins = Math.max(1, Math.round((Date.now() - cv.started) / 60000));
  $app.innerHTML = `
    ${coach(cv.turns ? `수고했다냥! <b>${cv.turns}번</b> 말했고, 미션 표현 <b>${used}/${cv.sc.missions.length}</b>개를 썼어.` : '이번엔 연습만 했다냥. 다음엔 한마디라도 해 보자!', 'happy')}
    <div class="card">
      <h3 style="margin:0 0 4px">📒 오답노트에 넣을 표현</h3>
      <p class="muted" style="margin:0 0 6px">체크한 것만 저장돼요. 1·3·5·14·30일 뒤에 다시 물어볼게요.</p>
      ${cv.saveItems.length ? cv.saveItems.map((it, i) => `<label class="check"><input type="checkbox" data-i="${i}" ${it.checked ? 'checked' : ''}>
        <div><div style="font-weight:700">${esc(it.expression)}</div>
        <div class="muted">${esc(it.meaning)}${it.type === 'mission' ? ' · 이번에 못 쓴 미션' : it.type === 'fix' ? ' · 고친 문장' : ''}</div></div></label>`).join('')
        : '<p class="muted">이번엔 고칠 게 없었어요. 완벽했다냥!</p>'}
    </div>
    <button class="btn" id="saveGo">저장하고 마치기</button>
    <div class="muted center">${mins}분 · 힌트 ${cv.hints}번${cv.asrFlags ? ` · 인식 오류 ${cv.asrFlags}번` : ''}</div>`;
  $app.querySelectorAll('[data-i]').forEach(c => c.onchange = () => { cv.saveItems[c.dataset.i].checked = c.checked; });
  document.getElementById('saveGo').onclick = async () => {
    const b = document.getElementById('saveGo'); b.disabled = true; b.textContent = '저장 중…';
    try {
      const notes = cv.saveItems.filter(x => x.checked).map(x => ({ lang: 'en', type: x.type, expression: x.expression, meaning: x.meaning,
        sceneId: cv.sc.id, sceneLine: x.sceneLine || '', said: x.said || '', better: x.type === 'fix' ? x.expression : '' }));
      let added = 0;
      if (cv.notesSaved != null) added = cv.notesSaved;
      else if (notes.length) { added = (await api('saveNotes', { notes })).added; cv.notesSaved = added; }
      if (cv.turns === 0) { if (added) toast(`오답노트에 ${added}개 저장했어요`); return go('home'); }
      const st = await api('endSession', { session: { lang: 'en', sceneId: cv.sc.id, turns: cv.turns, words: cv.words, hints: cv.hints,
        missionUsed: Object.keys(cv.missionsUsed), skipped: cv.sc.missions.length - Object.keys(cv.missionsUsed).length, asrFlags: cv.asrFlags, minutes: mins } });
      markPlayed(cv.sc.id); S.state = null; cv.sessionDone = true;
      if (S.screen !== 'summary' || S.arg !== cv) return;
      $app.innerHTML = `<div style="height:6vh"></div><div class="center">${cat(120)}</div>
        <div class="big">🔥 ${st.streak}일</div>
        <p class="center">연속 학습 ${st.streak}일째다냥!${st.shields ? ` 츄르 쉴드 🐟 ${st.shields}개 보유 중.` : ''}</p>
        <p class="center muted">${added ? `오답노트에 ${added}개 저장했어요. 내일 복습으로 다시 만나요.` : ''}</p>
        <button class="btn" id="again">🗺️ 다른 장면 하기</button><button class="btn ghost" id="toHome">홈으로</button>`;
      document.getElementById('again').onclick = () => go('places');
      document.getElementById('toHome').onclick = () => go('home');
    } catch (e) { b.disabled = false; b.textContent = '다시 시도'; toast(e.message, 3500); }
  };
}

/* ---------- 오답노트 ---------- */
async function notes(tab) {
  tab = tab || 'all';
  $app.innerHTML = `<div class="top"><h1>📒 오답노트</h1></div><div class="card center muted">불러오는 중…</div>${nav('notes')}`;
  bindNav();
  let items;
  try { items = (await api('listNotes')).items; } catch (e) { toast(e.message); return; }
  if (S.screen !== 'notes') return;
  const today = todayKST();
  const due = items.filter(n => n.status === 'active' && n.next_due && n.next_due <= today);
  const list = tab === 'due' ? due : tab === 'grad' ? items.filter(n => n.status === 'graduated') : items.filter(n => n.status === 'active');
  const dLabel = n => { if (n.status === 'graduated') return '🎓 졸업'; if (!n.next_due) return ''; const d = Math.round((new Date(n.next_due) - new Date(today)) / 864e5); return d <= 0 ? '오늘 복습' : `D-${d}`; };
  $app.innerHTML = `
    <div class="top"><h1>📒 오답노트</h1></div>
    ${due.length ? `<button class="btn" id="rv">오늘 복습 시작 (${due.length}개)</button>` : '<p class="muted">오늘 복습할 표현은 없어요 🎉</p>'}
    <div class="tabs"><button data-t="all" class="${tab === 'all' ? 'on' : ''}">공부 중</button><button data-t="due" class="${tab === 'due' ? 'on' : ''}">오늘</button><button data-t="grad" class="${tab === 'grad' ? 'on' : ''}">졸업</button></div>
    <div class="card">${list.length ? list.map(n => `
      <div class="note"><div class="row"><div style="flex:1"><div class="exp">${esc(n.expression)}</div>
        <div class="muted">${esc(n.meaning)}</div>
        ${n.said && n.type === 'fix' && n.said !== n.expression ? `<div class="muted" style="font-size:13px">내가 한 말: <s>${esc(n.said)}</s></div>` : ''}
        <div class="row" style="margin-top:4px"><span class="stage">${[0, 1, 2, 3, 4].map(k => `<i class="${k < Number(n.stage) ? 'f' : ''}"></i>`).join('')}</span>
          <span class="muted" style="font-size:13px">${dLabel(n)}</span></div></div>
        <button class="icon-btn" data-say="${esc(n.expression)}">🔊</button><button class="icon-btn" data-del="${esc(n.id)}">🗑</button></div></div>`).join('')
      : '<p class="muted center">아직 비어 있어요. 장면 대화를 하면 여기에 쌓여요.</p>'}</div>
    ${nav('notes')}`;
  bindNav();
  const rv = document.getElementById('rv'); if (rv) rv.onclick = () => go('review');
  $app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => notes(b.dataset.t));
  $app.querySelectorAll('[data-say]').forEach(b => b.onclick = () => speak(b.dataset.say.replace(/~/g, 'something')));
  $app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('이 표현을 오답노트에서 뺄까요?')) return;
    try { await api('deleteNote', { noteId: b.dataset.del }); toast('뺐어요'); notes(tab); } catch (e) { toast(e.message); }
  });
}

/* ---------- 복습 ---------- */
async function review() {
  const R = S.rv = { offset: 0, done: 0, results: { perfect: 0, pass: 0, fail: 0 } };
  await loadReviewBatch(R);
}
async function loadReviewBatch(R) {
  $app.innerHTML = `<div class="top"><button class="side" id="back">←</button><h1>📒 복습</h1></div>${coach('문제 만드는 중이다냥…', 'think')}`;
  document.getElementById('back').onclick = () => go('home');
  let res;
  try { res = await api('reviewItems', { limit: REVIEW_BATCH, offset: 0 }); } catch (e) { toast(e.message); return; }
  if (S.screen !== 'review' || S.rv !== R) return;
  R.total = res.total; R.items = res.items; R.idx = 0; R.prompts = {};
  if (!R.items.length) { reviewDone(R); return; }
  prefetchPrompt(R, 0); prefetchPrompt(R, 1);
  showReviewItem(R);
}
function prefetchPrompt(R, i) {
  const it = R.items[i]; if (!it || R.prompts[it.id]) return;
  R.prompts[it.id] = api('reviewPrompt', { noteId: it.id }).catch(e => ({ error: e.message }));
}
async function showReviewItem(R) {
  if (S.screen !== 'review') return;
  cancelListening(); hush();
  const it = R.items[R.idx]; if (!it) return reviewDone(R);
  prefetchPrompt(R, R.idx); prefetchPrompt(R, R.idx + 1);
  $app.innerHTML = `<div class="top"><button class="side" id="back">←</button><h1>📒 복습 ${R.done + 1}/${Math.min(R.total, R.done + R.items.length - R.idx)}</h1></div>
    ${coach('새 상황을 만드는 중이다냥…', 'think')}`;
  document.getElementById('back').onclick = () => go('home');
  const p = await R.prompts[it.id];
  if (S.screen !== 'review') return;
  if (!p || p.error) { toast('문제를 하나 못 만들어서 건너뛰어요'); R.idx++; return showReviewItem(R); }
  const st = { answer: null };
  const draw = () => {
    $app.innerHTML = `<div class="top"><button class="side" id="back">←</button><h1>📒 복습 ${R.done + 1}/${R.done + R.items.length - R.idx}</h1></div>
      <div class="card"><div class="muted">🎬 상황</div><div style="font-size:17px">${esc(p.situation_ko)}</div>
        <div style="margin-top:10px;font-weight:700;color:var(--orange-d)">🗣 ${esc(p.ask_ko)}</div>
        <details style="margin-top:8px"><summary class="muted">힌트 보기</summary><div style="margin-top:4px">뜻: ${esc(it.meaning || '')}<br>첫 단어: <b>${esc(String(it.expression).split(' ')[0])}…</b></div></details></div>
      <div id="rvArea"></div>
      <div class="dock"><div class="dock-in">
        <div class="row" style="justify-content:center;gap:18px"><button class="side" id="kb">⌨️</button>
        <button class="mic ${listening ? 'live' : ''}" id="mic">🎙️</button><button class="side" id="skip" title="모르겠어요">🤷</button></div>
        <div class="center muted dock-label" id="rvLabel" style="margin-top:4px">${listening ? '듣는 중… 다 말했으면 🎙️를 다시 눌러요' : '영어로 말해서 답하기'}</div>
        <div class="textin" id="tin" style="display:none"><input id="tx" placeholder="영어로 입력"><button class="btn small" id="txGo">보내기</button></div>
      </div></div>`;
    document.getElementById('back').onclick = () => go('home');
    document.getElementById('kb').onclick = () => { const t = document.getElementById('tin'); t.style.display = t.style.display === 'none' ? 'flex' : 'none'; document.getElementById('tx').focus(); };
    document.getElementById('txGo').onclick = () => { const v = document.getElementById('tx').value.trim(); if (v) confirmAnswer({ text: v, conf: 1 }); };
    document.getElementById('tx').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); document.getElementById('txGo').click(); } };
    document.getElementById('skip').onclick = () => grade({ text: "(I don't know)", conf: 1 });
    document.getElementById('mic').onclick = async () => {
      if (listening) return stopListening();
      const pr = listen(); draw();
      try { confirmAnswer(await pr); } catch (e) { if (e.message === 'canceled') return; draw(); toast(e.message); }
    };
  };
  const confirmAnswer = r => {
    draw();
    const mic = document.getElementById('mic'); if (mic) mic.style.opacity = '.45';
    const lb = document.getElementById('rvLabel'); if (lb) lb.textContent = '내 답을 확인하고 제출을 눌러요 (고쳐도 돼요)';
    document.getElementById('rvArea').innerHTML = `<div class="confirm"><div class="muted">내 답</div><textarea class="field" id="ansTx" rows="1" style="font-weight:700;resize:vertical;min-height:44px">${esc(r.text)}</textarea>
      <div><button class="btn small" id="ok">제출</button><button class="btn small ghost" id="re">다시 말하기</button></div></div>`;
    document.getElementById('ok').onclick = () => { const t = document.getElementById('ansTx').value.trim(); if (t) grade(t === r.text ? r : { text: t, conf: 1 }); };
    document.getElementById('re').onclick = () => { draw(); document.getElementById('mic').click(); };
  };
  const grade = async r => {
    if (st.grading) return; st.grading = true;
    cancelListening();
    const dock = document.querySelector('.dock'); if (dock) dock.style.display = 'none';
    document.getElementById('rvArea').innerHTML = `<div class="typing">${cat(34, { mood: 'think' })}<span class="dots"><span></span><span></span><span></span></span> 채점 중…</div>`;
    let g;
    try { g = await api('reviewGrade', { noteId: it.id, answer: r.text, confidence: r.conf, situation: p.situation_ko, model: p.model_answer, firstTry: true }); }
    catch (e) { st.grading = false; toast(e.message); draw(); return; }
    if (S.screen !== 'review' || S.rv !== R) return;
    R.results[g.result] = (R.results[g.result] || 0) + 1; R.done++; R.idx++;
    const face = g.result === 'perfect' ? '🎉 완벽!' : g.result === 'pass' ? '👍 통과! 목표 표현을 넣으면 더 좋아요' : '💪 다음엔 꼭!';
    const nextTxt = g.status === 'graduated' ? '🎓 이 표현은 졸업했어요!' : g.nextDue ? `다음 복습: ${g.nextDue}` : '';
    $app.innerHTML = `<div class="top"><button class="side" id="back">←</button><h1>📒 복습</h1></div>
      <div class="card"><div class="big" style="font-size:26px">${face}</div>
        <div class="muted">내 답</div><div>${esc(r.text)}</div>
        <div class="muted" style="margin-top:8px">목표 표현</div><div style="font-weight:700;font-size:18px">${esc(it.expression)}</div>
        <div class="muted" style="margin-top:8px">모범 답</div><div class="row"><b style="flex:1">${esc(p.model_answer)}</b><button class="icon-btn" id="say">🔊</button></div>
        ${g.comment_ko ? `<p style="margin:10px 0 0">🐱 ${esc(g.comment_ko)}</p>` : ''}
        <p class="muted" style="margin:6px 0 0">${nextTxt}</p>
        ${g.result !== 'perfect' ? `<button class="btn small teal" id="drill">🎯 목표 표현으로 한 번 말해 보기</button>` : ''}</div>
      <button class="btn" id="next">다음 →</button>`;
    const dr = document.getElementById('drill');
    if (dr) dr.onclick = async () => {
      if (listening) return stopListening();
      dr.textContent = '⏹ 다 말했으면 눌러요';
      try {
        const rr = await listen();
        const ok = missionHit(it.expression, rr.text) || similar(rr.text, it.expression.replace(/~/g, ' ')) >= 0.6;
        dr.textContent = ok ? '✅ 좋아요! 입에 붙었어요' : '🎯 다시 (들린 말: ' + rr.text + ')';
      } catch (e) { dr.textContent = '🎯 목표 표현으로 한 번 말해 보기'; if (e.message !== 'canceled') toast(e.message); }
    };
    document.getElementById('back').onclick = () => go('home');
    document.getElementById('say').onclick = () => speak(p.model_answer);
    document.getElementById('next').onclick = () => { if (R.idx >= R.items.length) reviewDone(R); else showReviewItem(R); };
    speak(p.model_answer);
  };
  draw();
}
async function reviewDone(R) {
  if (S.screen !== 'review' || S.rv !== R) return;
  S.state = null;
  const left = Math.max(0, (R.total || 0) - R.items.length);
  const r = R.results;
  $app.innerHTML = `<div style="height:5vh"></div>${coach(R.done ? `복습 ${R.done}개 끝! 🎉 완벽 ${r.perfect || 0} · 통과 ${r.pass || 0} · 다시 ${r.fail || 0}` : (R.items && R.items.length ? '복습 문제를 만들지 못했어요. 잠시 후 다시 해 볼까냥?' : '오늘 복습할 표현이 없다냥! 🎉'), 'happy')}
    ${left > 0 ? `<button class="btn" id="more">더 하기 (남은 ${left}개)</button>` : ''}
    <button class="btn ghost" id="home">홈으로</button>`;
  const m = document.getElementById('more'); if (m) m.onclick = () => go('review');
  document.getElementById('home').onclick = () => go('home');
}

/* ---------- 레벨 테스트 ---------- */
const LEVEL_QS = [
  { ko: '간단히 자기소개를 해 주세요. (이름, 하는 일, 좋아하는 것)', q: 'Tell me a little about yourself.' },
  { ko: '지난 주말에 뭐 했는지 말해 주세요.', q: 'What did you do last weekend?' },
  { ko: '카페에서 아이스 라테를 주문하면서, 우유를 두유로 바꿔 달라고 해 보세요.', q: 'Order an iced latte and ask to switch to soy milk.' }
];
function level() {
  const L = S.lv = { i: 0, answers: [] };
  const draw = (msg) => {
    const q = LEVEL_QS[L.i];
    $app.innerHTML = `<div class="top"><button class="side" id="back">←</button><h1>🎙️ 레벨 테스트 ${L.i + 1}/3</h1></div>
      ${coach('정답은 없다냥. 아는 만큼 편하게 영어로 말해 봐!')}
      <div class="card"><div style="font-size:18px;font-weight:700">${esc(q.ko)}</div><div class="muted">${esc(q.q)}</div>
        ${msg || ''}</div>
      <div class="row" style="justify-content:center;gap:18px;margin-top:10px">
        <button class="mic ${listening ? 'live' : ''}" id="mic">🎙️</button></div>
      <div class="center muted">${listening ? '듣는 중… 다 말했으면 🎙️를 다시 눌러요' : '눌러서 말하기'}</div>
      <div class="textin"><input id="ltx" placeholder="말하기가 어려우면 여기에 입력"><button class="btn small" id="ltxGo">입력</button></div>
      <details style="margin-top:20px"><summary class="muted">테스트 없이 직접 고를래요</summary>
        <div class="chips" style="margin-top:8px">${['초급1', '초급2', '초급3', '중급1', '중급2', '중급3'].map(l => `<button class="chip" data-lv="${l}">${l}</button>`).join('')}</div></details>`;
    document.getElementById('back').onclick = () => go('home');
    $app.querySelectorAll('[data-lv]').forEach(b => b.onclick = async () => {
      try { await api('setLevel', { level: b.dataset.lv }); S.state = null; toast(b.dataset.lv + '로 설정했어요'); if (S.screen === 'level') go('home'); } catch (e) { toast(e.message); }
    });
    const answered = r => {
        draw(`<div class="confirm" style="margin-top:10px"><div class="muted">내 답</div><textarea class="field" id="lvTx" rows="2" style="font-weight:700;resize:vertical">${esc(r.text)}</textarea>
          <div><button class="btn small" id="ok">다음</button><button class="btn small ghost" id="re">다시</button></div></div>`);
        document.getElementById('re').onclick = () => { draw(); document.getElementById('mic').click(); };
        document.getElementById('ok').onclick = () => { const t = document.getElementById('lvTx').value.trim(); if (!t) return; L.answers.push({ q: q.q, a: t }); L.i++; if (L.i < LEVEL_QS.length) draw(); else finish(); };
    };
    document.getElementById('ltxGo').onclick = () => { const v = document.getElementById('ltx').value.trim(); if (v) answered({ text: v, conf: 1 }); };
    document.getElementById('mic').onclick = async () => {
      if (listening) return stopListening();
      const pr = listen(); draw();
      try {
        answered(await pr);
      } catch (e) { if (e.message === 'canceled') return; draw(); toast(e.message); }
    };
  };
  const finish = async () => {
    $app.innerHTML = `<div style="height:8vh"></div>${coach('듣고 있다냥… 레벨 계산 중!', 'think')}`;
    try {
      const r = await api('levelGrade', { answers: L.answers });
      S.state = null;
      if (S.screen !== 'level') { toast('레벨을 ' + (r.level || '') + '(으)로 정했어요'); return; }
      if (/초급/.test(r.level || '') && prefs.rate > 0.85) { prefs.rate = 0.85; savePrefs(); }
      S.state = null;
      $app.innerHTML = `<div style="height:5vh"></div><div class="center">${cat(110)}</div>
        <div class="big jua">${esc(r.level)}</div>
        <div class="card"><p style="margin:0">${esc(r.comment_ko || '')}</p>
        ${(r.weak_tags_ko || []).length ? `<p class="muted" style="margin:8px 0 0">집중 포인트: ${r.weak_tags_ko.map(esc).join(', ')}</p>` : ''}</div>
        <p class="muted center">이 레벨에 맞춰 상대역 말 속도와 단어를 조절할게요. 설정에서 다시 할 수 있어요.</p>
        <button class="btn" id="h">시작하기</button>`;
      document.getElementById('h').onclick = () => go('home');
    } catch (e) { toast(e.message); if (S.screen === 'level') go('home'); }
  };
  draw();
}

/* ---------- 설정 ---------- */
function settings() {
  const st = S.state;
  $app.innerHTML = `<div class="top"><h1>⚙️ 설정</h1></div>
    <div class="card">
      <div class="set"><div>🎙️ 녹음 방식<div class="muted">${S.state && S.state.sttOn ? '「끊김 없는 녹음」은 쉬어도 안 끊기고 띵 소리가 없어요' : '서버 설정 전이라 실시간 자막 방식을 써요'}</div></div><select id="recMode"><option value="record" ${prefs.recMode !== 'webspeech' ? 'selected' : ''}>끊김 없는 녹음</option><option value="webspeech" ${prefs.recMode === 'webspeech' ? 'selected' : ''}>실시간 자막</option></select></div>
      <div class="set"><div>💡 힌트 먼저 주기<div class="muted">틀리면 바로 고쳐 주지 않고 힌트로 한 번 더 기회</div></div><input type="checkbox" id="hints" ${prefs.hints ? 'checked' : ''} style="width:24px;height:24px"></div>
      <div class="set"><div>✍️ 말한 뒤 항상 확인하기<div class="muted">보내기 전에 인식된 문장을 보고 고칠 수 있어요</div></div><input type="checkbox" id="cfAlways" ${prefs.confirmAlways ? 'checked' : ''} style="width:24px;height:24px"></div>
      <div class="set"><div>🎧 실제 사람 같은 목소리<div class="muted">${S.state && S.state.ttsOn ? 'Google 고품질 음성 (월 무료 한도 안에서)' : '서버 설정 전이라 폰 음성을 써요'}</div></div><input type="checkbox" id="cloudV" ${prefs.cloudVoice !== false ? 'checked' : ''} style="width:24px;height:24px"></div>
      <div class="set"><div>📱 폰 음성 (예비)</div><select id="voice">${voices.map(v => `<option value="${esc(v.name)}" ${pickVoice() === v ? 'selected' : ''}>${esc(v.name)} (${esc(normLang(v.lang))})</option>`).join('') || '<option>기본</option>'}</select></div>
      <div class="set"><div>🐢 말하기 속도 <span id="rv">${prefs.rate}</span></div><input type="range" id="rate" min="0.7" max="1.1" step="0.05" value="${prefs.rate}"></div>
      <div class="set"><div>🎄 크리스마스 스킨</div><select id="xmas"><option value="auto" ${prefs.xmas === 'auto' ? 'selected' : ''}>12월 자동</option><option value="on" ${prefs.xmas === 'on' ? 'selected' : ''}>항상</option><option value="off" ${prefs.xmas === 'off' ? 'selected' : ''}>끄기</option></select></div>
      <div class="set"><div>🔈 목소리 들어보기</div><button class="icon-btn" id="test">▶︎</button></div>
    </div>
    <div class="card">
      <div class="set"><div>현재 레벨</div><b>${esc(st && st.profile.level || '미정')}</b></div>
      <div class="set"><div>레벨 다시 테스트</div><button class="icon-btn" id="lv">시작</button></div>
      <div class="set"><div>로그아웃 (비밀번호 다시 입력)</div><button class="icon-btn" id="out">로그아웃</button></div>
    </div>
    <p class="muted center" style="font-size:12px">냥이 영어회화 ${VERSION} · 사진: Pexels · 대화: Claude<br><a href="test.html" style="color:var(--sub)">기기 테스트 페이지</a></p>
    ${nav('settings')}`;
  bindNav();
  document.getElementById('recMode').onchange = e => { prefs.recMode = e.target.value; savePrefs(); };
  document.getElementById('hints').onchange = e => { prefs.hints = e.target.checked; savePrefs(); };
  document.getElementById('cloudV').onchange = e => { prefs.cloudVoice = e.target.checked; savePrefs(); speak("Hey there! What can I get started for you?", 'en-US-Chirp3-HD-Charon'); };
  document.getElementById('cfAlways').onchange = e => { prefs.confirmAlways = e.target.checked; savePrefs(); };
  document.getElementById('voice').onchange = e => { prefs.voice = e.target.value; savePrefs(); speakDevice("Hi! This is my voice."); };
  document.getElementById('rate').oninput = e => { prefs.rate = Number(e.target.value); document.getElementById('rv').textContent = prefs.rate; };
  document.getElementById('rate').onchange = () => { savePrefs(); speak("How does this speed sound?"); };
  document.getElementById('xmas').onchange = e => { prefs.xmas = e.target.value; savePrefs(); settings(); };
  document.getElementById('test').onclick = () => speak("Hey there! What can I get started for you?", 'en-US-Chirp3-HD-Charon');
  document.getElementById('lv').onclick = () => go('level');
  document.getElementById('out').onclick = () => { store.del('pw'); pw = ''; go('login'); };
}

/* ---------- 안드로이드 뒤로가기 ---------- */
window.addEventListener('popstate', () => {
  if (S.screen === 'home' || S.screen === 'login') return;            // 홈에서는 원래대로 나가기
  if (S.screen === 'chat' && S.cv && S.cv.ended && S.cv.turns > 0) { try { history.pushState({ s: 'chat' }, ''); } catch (e) {} finishChat(); return; }
  if (S.screen === 'chat' && S.cv && !S.cv.ended && S.cv.turns > 0) {
    try { history.pushState({ s: 'chat' }, ''); } catch (e) {}
    if (confirm('대화를 여기서 마무리할까요? 말한 표현은 저장할 수 있어요.')) finishChat();
    return;
  }
  if (S.screen === 'summary' && S.arg && S.arg.sessionDone) return go('home', undefined, true);
  if (S.screen === 'summary') { try { history.pushState({ s: 'summary' }, ''); } catch (e) {} toast('저장하고 마치기를 눌러 주세요'); return; }
  go(S.screen === 'intro' ? 'places' : 'home', undefined, true);
});

/* ---------- 하단 독 높이 → 본문 여백, 키보드 대응 ---------- */
let dockRO = null, dockEl = null;
function syncDock() {
  const d = document.querySelector('.dock');
  const h = d ? d.offsetHeight : 0;
  document.documentElement.style.setProperty('--dockH', h + 'px');
  if (d !== dockEl) {
    if (dockRO) dockRO.disconnect();
    dockEl = d;
    if (d && window.ResizeObserver) { dockRO = new ResizeObserver(syncDock); dockRO.observe(d); }
  }
}
new MutationObserver(() => syncDock()).observe(document.getElementById('app'), { childList: true, subtree: true });
let vvMax = 0;
function syncKeyboard() {
  const vv = window.visualViewport; if (!vv) return;
  const off = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  document.documentElement.style.setProperty('--kbOffset', off + 'px');
  const ae = document.activeElement;
  const typing = ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName) && ae.closest && ae.closest('.dock');
  vvMax = Math.max(vvMax, vv.height);
  document.body.classList.toggle('kbd', !!typing && (vv.height < screen.height * 0.6 || off > 80 || vv.height < vvMax - 150));
}
if (window.visualViewport) { visualViewport.addEventListener('resize', syncKeyboard); visualViewport.addEventListener('scroll', syncKeyboard); }
document.addEventListener('focusin', () => setTimeout(syncKeyboard, 300));
document.addEventListener('focusout', () => setTimeout(syncKeyboard, 300));

/* ---------- 시작 ---------- */
applySkin();
render();
window.addEventListener('pageshow', () => { if ('speechSynthesis' in window) loadVoices(); });
})();
