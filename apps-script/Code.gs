/**
 * 냥이 영어회화 — 백엔드 (Google Apps Script 웹 앱, JSON API 전용)
 * 화면(GitHub Pages)에서 text/plain POST로 호출합니다.
 *
 * 스크립트 속성(프로젝트 설정 › 스크립트 속성)에 넣을 값:
 *   CLAUDE_API_KEY : Claude Console에서 만든 이 앱 전용 키
 *   APP_PASSWORD   : 앱 접속 암호 (동휘님이 첫 화면에서 한 번 입력)
 *   ALERT_EMAIL    : (선택) 월 사용액 알림 받을 메일. 비우면 스크립트 소유자 메일
 */

const MODEL_CHAT = 'claude-sonnet-5-5';
const MODEL_LIGHT = 'claude-haiku-5-5';
const PRICE = { // USD per 1M tokens (2026-12 기준)
  'claude-sonnet-5-5': { in: 2.0, out: 10.0, cacheRead: 0.10, cacheWrite: 2.5 },
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cacheRead: 0.01, cacheWrite: 0.125 }
};
const STAGES = [1, 3, 5, 14, 30];      // 간격 반복 단계(일)
const ALERT_USD = 40;                    // 월 추정 사용액 알림 기준(차단 없음)
const TZ = 'Asia/Seoul';
const TTS_MONTH_LIMIT = 800000;          // Chirp 3 HD 무료 한도(월 100만 자)보다 낮게: 넘으면 폰 음성으로 전환
const TTS_DEFAULT_VOICE = 'en-US-Chirp3-HD-Aoede';
const SHEET_ID = '1wxKzSSXgLPoWuuPL-SLFbFcEGDAiO_2QlxBy6I4Y8Ug'; // 냥이 영어회화 DB
function ss_() { return SpreadsheetApp.openById(SHEET_ID); }

const SHEETS = {
  profile:  ['key', 'value'],
  notes:    ['id', 'lang', 'type', 'expression', 'meaning', 'scene_id', 'scene_line', 'said', 'better', 'stage', 'next_due', 'wrong_count', 'created', 'last_review', 'status'],
  sessions: ['date', 'lang', 'scene_id', 'turns', 'words_spoken', 'hints', 'mission_used', 'skipped', 'asr_flags', 'minutes'],
  reviews:  ['date', 'note_id', 'stage_before', 'result', 'answer', 'confidence', 'first_try'],
  usage:    ['date', 'model', 'calls', 'input_tokens', 'output_tokens', 'cache_read', 'cache_write', 'usd']
};

/* ---------- 최초 1회 실행: 탭 만들기 ---------- */
function setup() {
  const ss = ss_();
  Object.keys(SHEETS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(SHEETS[name]);
    sh.setFrozenRows(1);
  });
  const first = ss.getSheets()[0];
  if (first.getName() === '시트1' || first.getName() === 'Sheet1') {
    if (first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);
  }
  const p = getProfile_();
  if (!p.start_date) setProfile_({ start_date: today_(), level: '', streak: 0, last_active: '', shields: 0, lang: 'en', theme: 'auto' });
  Logger.log('setup 완료');
}

/* ---------- 라우터 ---------- */
function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return out_({ ok: false, error: 'bad_json' }); }
  const props = PropertiesService.getScriptProperties();
  if (!body.pw || body.pw !== props.getProperty('APP_PASSWORD')) return out_({ ok: false, error: 'auth' });
  try {
    switch (body.action) {
      case 'state':        return out_({ ok: true, data: getState_() });
      case 'setLevel':     setProfile_({ level: String(body.level || '') }); return out_({ ok: true });
      case 'chat':         return out_({ ok: true, data: chat_(body) });
      case 'talk':         return out_({ ok: true, data: talk_(body) });
      case 'ping':         return out_({ ok: true, data: { t: Date.now() } });
      case 'saveNotes':    return out_({ ok: true, data: saveNotes_(body.notes || []) });
      case 'endSession':   return out_({ ok: true, data: endSession_(body.session || {}) });
      case 'reviewItems':  return out_({ ok: true, data: reviewItems_(body.limit || 8, body.offset || 0) });
      case 'reviewPrompt': return out_({ ok: true, data: reviewPrompt_(body.noteId) });
      case 'reviewGrade':  return out_({ ok: true, data: reviewGrade_(body) });
      case 'levelGrade':   return out_({ ok: true, data: levelGrade_(body.answers || []) });
      case 'listNotes':    return out_({ ok: true, data: listNotes_() });
      case 'deleteNote':   return out_({ ok: true, data: deleteNote_(body.noteId) });
      case 'translate':    return out_({ ok: true, data: translate_(body.text || '') });
      case 'stt':          return out_({ ok: true, data: stt_(body.audio || '', body.mime || '', body.phrases || [], body.rate) });
      case 'tts':          return out_({ ok: true, data: { audio: tts_(body.text || '', body.voice) } });
      case 'setPrefs':     return out_({ ok: true, data: setPrefs_(body.prefs || {}) });
      default:             return out_({ ok: false, error: 'unknown_action' });
    }
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  }
}
function doGet(e) {
  const page = e && e.parameter && e.parameter.page;
  if (page === 'test') {
    return HtmlService.createHtmlOutputFromFile('test')
      .setTitle('냥이 영어회화 기기 테스트')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return out_({ ok: true, app: 'nyang-english', time: new Date().toISOString() });
}

/* ---------- 장면 대화 1턴: 상대 대사 + 피드백을 JSON 한 번에 ---------- */
/* 녹음 → 글자 → 대화를 한 번의 요청으로 (왕복 1회 절약). 인식이 불확실하면 글자만 돌려주고 확인을 받는다. */
function talk_(b) {
  const st = stt_(b.audio || '', b.mime || '', b.phrases || [], b.rate);
  if (!st.text) return { stt: st };
  if (b.confirmAlways || st.conf < 0.7) return { stt: st };
  const hist = (b.history || []).concat([{ role: 'user', content: st.text }]);
  const d = chat_(Object.assign({}, b, { history: hist, asrConf: st.conf, asrAlts: st.alts }));
  return { stt: st, chat: d };
}
function chat_(b) {
  const scene = b.scene || {};
  const prof = getProfile_();
  const level = prof.level || '중급1';
  const system = [
    {
      type: 'text',
      text:
`You are the scene engine of a spoken-English practice app for a Korean adult learner (level: ${level}).
Return ONLY a JSON object, no prose. Keys:
- "reply": the character's next line in natural, casual spoken American English (1-3 short sentences). Stay in character, have your own goals and feelings, do NOT end every line with a question.
- "verdict": "ok" | "hint" | "fix"  — judge ONLY the learner's last line.
   ok  = understandable and natural enough for this level.
   hint = one clear error; give a hint so the learner self-corrects. Use only if this is the learner's first try at this line AND hints are enabled.
   fix = give the natural version directly (after a failed retry, or hints disabled, or several errors).
- "hint_ko": Korean hint (one error only, max 1 sentence, cat-coach tone ending with 냥 sometimes). Empty unless verdict=hint.
- "better": a more natural way to say the learner's line (English). Always fill unless the line was already natural.
- "better_ko": one-line Korean explanation of why "better" sounds more natural.
- "mission_used": array of mission expressions the learner actually used in the last line.
- "asr_suspect": true if the learner's line looks like a speech-recognition mistake rather than a learner error.
- "understood": the sentence the learner most likely actually said. The learner's line comes from phone speech recognition, which often mishears a Korean speaker's English (e.g. "the police" for "latte, please"). Use the scene context, the ASR alternatives and the confidence below to repair likely mishearings. Keep the learner's own grammar and word choices exactly as they are — repair only words that were misheard, never fix grammar here. If nothing looks misheard, copy the line as is.
Judge verdict/hint/better on the "understood" sentence, and reply to its meaning. Do not count recognition errors as learner mistakes.
- "save": array of items worth saving to the review notebook: {"expression","meaning_ko","type"} where type is "fix" (corrected sentence), "mission" (mission expression not used yet near the end), or "word".
- "twist_now": true if it is a good moment (around turn ${scene.twistTurn || 5}) to trigger the scene's twist.
- "end": true if the conversation reached a natural end (around ${scene.maxTurns || 8} learner turns).
Never be harsh. Never correct more than one thing in hint_ko.
If the learner's line is off-topic, Korean, or garbled (likely a speech-recognition error), stay in character, react naturally or ask them to say it again, set asr_suspect true when it looks like misrecognition, and still return the JSON.
Your previous turns in the history are your earlier JSON outputs; always answer with the same JSON shape and nothing else.`,
      cache_control: { type: 'ephemeral' }
    },
    {
      type: 'text',
      text:
`SCENE: ${scene.title || ''}
PLACE: ${scene.place || ''}
CHARACTER: ${scene.character || ''}
CHARACTER GOAL: ${scene.goal || ''}
LEARNER ROLE: ${scene.learnerRole || ''}
MISSION EXPRESSIONS (the learner should try to use these): ${(scene.missions || []).map(m => (m && m.en) || m).join(' | ')}
Create natural chances for the learner to use the mission expressions, but do not say them yourself first.
DIFFICULTY FOR LEVEL ${level}: ${levelRule_(level)}${prof.weak_tags ? '\nLEARNER WEAK POINTS (watch these first in feedback): ' + String(prof.weak_tags).split('|').join(', ') : ''}
TWIST: ${scene.twist || ''}
HINTS ENABLED: ${b.hintsOn === false ? 'no' : 'yes'}
RETRY OF PREVIOUS HINT: ${b.isRetry ? 'yes' : 'no'}
ASR FOR THE LAST LINE: confidence ${b.asrConf != null ? Number(b.asrConf).toFixed(2) : 'unknown'}${(b.asrAlts || []).length ? '; alternatives: ' + (b.asrAlts || []).slice(0, 6).map(a => '"' + String(a).slice(0, 120) + '"').join(' | ') : ''}`
    }
  ];
  const history = (b.history || []).slice(-16).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content) }));
  while (history.length && history[0].role !== 'user') history.shift();
  let res = claude_(MODEL_CHAT, system, history, 700);
  try { return withAudio_(parseJson_(res), scene, b); } catch (e) {
    // 형식이 깨지면 한 번만 재시도 (원문은 진단용으로 보관)
    PropertiesService.getScriptProperties().setProperty('LAST_BAD_JSON', String(res).slice(0, 2000));
    const retry = history.concat([{ role: 'assistant', content: String(res).slice(0, 1500) || '(empty)' },
                                  { role: 'user', content: 'Format error. Reply again with ONLY the JSON object described in the system prompt.' }]);
    res = claude_(MODEL_CHAT, system, retry, 700);
    return withAudio_(parseJson_(res), scene, b);
  }
}

function withAudio_(d, scene, b) {
  if (b.tts !== false && d && d.reply) d.audio = tts_(d.reply, scene.voice);
  return d;
}

/* ---------- 고품질 음성 (Google Cloud Text-to-Speech, Chirp 3 HD) ---------- */
function tts_(text, voice) {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('GOOGLE_TTS_KEY');
  text = String(text || '').slice(0, 600);
  if (!key || !text) return null;
  const mKey = 'TTS_CHARS_' + today_().slice(0, 7);
  const used = Number(props.getProperty(mKey)) || 0;
  if (used + text.length > TTS_MONTH_LIMIT) return null;           // 한도 근처면 폰 음성으로
  const name = /^en-US-Chirp3-HD-[A-Za-z]+$/.test(String(voice || '')) ? voice : TTS_DEFAULT_VOICE;
  const resp = UrlFetchApp.fetch('https://texttospeech.googleapis.com/v1/text:synthesize?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ input: { text: text }, voice: { languageCode: 'en-US', name: name }, audioConfig: { audioEncoding: 'MP3' } })
  });
  if (resp.getResponseCode() !== 200) {
    props.setProperty('LAST_TTS_ERR', resp.getResponseCode() + ' ' + resp.getContentText().slice(0, 300));
    return null;
  }
  props.setProperty(mKey, String(used + text.length));
  return JSON.parse(resp.getContentText()).audioContent || null;
}
/* ---------- 음성 → 글자 (Google Cloud Speech-to-Text) ----------
 * 폰에서 버튼을 다시 누를 때까지 녹음한 오디오(webm/opus, 최대 약 60초)를 받아 한 번에 변환한다.
 * 같은 Google Cloud 키(GOOGLE_TTS_KEY)를 쓴다 — 키 제한에 Speech-to-Text API가 허용돼 있어야 함. */
function stt_(b64, mime, phrases, rate) {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('GOOGLE_TTS_KEY');
  if (!key) throw new Error('stt_unavailable');
  if (!b64 || b64.length < 200) return { text: '', conf: 0, alts: [] };
  if (b64.length > 9000000) throw new Error('stt_too_long');
  const enc = /ogg/i.test(mime) ? 'OGG_OPUS' : 'WEBM_OPUS';
  const ctx = (phrases || []).map(p => String(p).replace(/~/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30);
  const body = {
    config: {
      encoding: enc, sampleRateHertz: [8000, 12000, 16000, 24000, 48000].indexOf(Number(rate)) >= 0 ? Number(rate) : 48000, languageCode: 'en-US', enableAutomaticPunctuation: true, maxAlternatives: 3,
      model: 'latest_long', speechContexts: ctx.length ? [{ phrases: ctx, boost: 8 }] : []
    },
    audio: { content: b64 }
  };
  const resp = UrlFetchApp.fetch('https://speech.googleapis.com/v1/speech:recognize?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(body)
  });
  if (resp.getResponseCode() !== 200) {
    props.setProperty('LAST_STT_ERR', resp.getResponseCode() + ' ' + resp.getContentText().slice(0, 300));
    throw new Error('stt_failed');
  }
  const r = JSON.parse(resp.getContentText()).results || [];
  const text = r.map(x => (x.alternatives && x.alternatives[0] && x.alternatives[0].transcript || '').trim()).filter(Boolean).join(' ');
  const confs = r.map(x => x.alternatives && x.alternatives[0] && x.alternatives[0].confidence).filter(c => typeof c === 'number');
  const alts = [];
  r.forEach(x => (x.alternatives || []).slice(1).forEach(a => a.transcript && alts.push(a.transcript.trim())));
  const secs = Number(String((r[r.length - 1] || {}).resultEndTime || '0').replace('s', '')) || 0;
  const mKey = 'STT_SECS_' + today_().slice(0, 7);
  props.setProperty(mKey, String((Number(props.getProperty(mKey)) || 0) + Math.ceil(secs)));
  return { text: text, conf: confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : (text ? 0.8 : 0), alts: alts.slice(0, 6), secs: secs };
}
function testSTT() {
  // 키에 STT가 허용됐는지: 짧은 무음 오디오 대신 API 응답 코드만 확인
  const key = PropertiesService.getScriptProperties().getProperty('GOOGLE_TTS_KEY');
  const r = UrlFetchApp.fetch('https://speech.googleapis.com/v1/speech:recognize?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ config: { encoding: 'LINEAR16', sampleRateHertz: 16000, languageCode: 'en-US' }, audio: { content: Utilities.base64Encode(Utilities.newBlob(new Array(3200).fill(0)).getBytes()) } })
  });
  Logger.log('STT ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  if (r.getResponseCode() === 200) { PropertiesService.getScriptProperties().setProperty('STT_ON', 'yes'); Logger.log('STT_ON=yes'); }
}

function testSTTRoundtrip() {
  // 실제 사람 목소리 대신 TTS로 만든 OGG_OPUS 음성을 앱과 같은 설정으로 STT에 보내 본다
  const key = PropertiesService.getScriptProperties().getProperty('GOOGLE_TTS_KEY');
  const r = UrlFetchApp.fetch('https://texttospeech.googleapis.com/v1/text:synthesize?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ input: { text: 'Hi, I have a reservation under Kim. Is there any chance I could get a late check out?' }, voice: { languageCode: 'en-US', name: 'en-US-Chirp3-HD-Charon' }, audioConfig: { audioEncoding: 'OGG_OPUS', sampleRateHertz: 48000 } })
  });
  const a = JSON.parse(r.getContentText()).audioContent;
  const t0 = Date.now();
  try { Logger.log(JSON.stringify(stt_(a, 'audio/ogg', ['I have a reservation under ~.', 'Is there any chance ~?'])) + ' ' + (Date.now() - t0) + 'ms'); }
  catch (e) { Logger.log('FAIL ' + e.message + ' ' + PropertiesService.getScriptProperties().getProperty('LAST_STT_ERR')); }
}
function testTTS() {
  const key = PropertiesService.getScriptProperties().getProperty('GOOGLE_TTS_KEY');
  const r = UrlFetchApp.fetch('https://texttospeech.googleapis.com/v1/voices?languageCode=en-US&key=' + encodeURIComponent(key), { muteHttpExceptions: true });
  const names = r.getResponseCode() === 200 ? (JSON.parse(r.getContentText()).voices || []).map(v => v.name).filter(n => n.indexOf('Chirp3-HD') >= 0) : ['VOICES ' + r.getResponseCode()];
  Logger.log('chirp3 voices: ' + names.join(','));
  const a = tts_("Hey there! What can I get started for you?", 'en-US-Chirp3-HD-Charon');
  Logger.log(a ? 'OK audio bytes(base64)=' + a.length : 'FAIL ' + PropertiesService.getScriptProperties().getProperty('LAST_TTS_ERR'));
  Logger.log('this month chars: ' + PropertiesService.getScriptProperties().getProperty('TTS_CHARS_' + today_().slice(0, 7)));
}

function levelRule_(lv) {
  if (/초급[12]/.test(lv)) return 'Keep each reply to 1-2 very short sentences (max ~8 words each), only high-frequency everyday words, no idioms or slang, speak simply and clearly.';
  if (/초급3|중급1/.test(lv)) return 'Keep replies to 1-2 short sentences (max ~12 words each), common everyday words and only very common phrasal verbs; at most one casual expression per reply.';
  if (/중급2/.test(lv)) return 'Natural casual replies of 1-3 sentences; common idioms and phrasal verbs are fine.';
  return 'Fully natural native-speaker casual English, 1-3 sentences; idioms, phrasal verbs and light slang are welcome.';
}

/* ---------- 오답노트 저장 ---------- */
function saveNotes_(items) {
  return withLock_(() => {
    const sh = sheet_('notes');
    const now = today_();
    const existing = sh.getLastRow() > 1 ? sh.getRange(2, 4, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0]).toLowerCase()) : [];
    let added = 0;
    items.forEach(it => {
      const exp = String(it.expression || '').trim();
      if (!exp || existing.indexOf(exp.toLowerCase()) >= 0) return;
      sh.appendRow([Utilities.getUuid().slice(0, 8), it.lang || 'en', it.type || 'word', exp, it.meaning || '', it.sceneId || '', it.sceneLine || '', it.said || '', it.better || '', 0, addDays_(now, STAGES[0]), 0, now, '', 'active']);
      existing.push(exp.toLowerCase());
      added++;
    });
    return { added };
  });
}

/* ---------- 세션 종료: 기록 + 연속일 ---------- */
function endSession_(s) {
  return withLock_(() => {
    sheet_('sessions').appendRow([today_(), s.lang || 'en', s.sceneId || '', s.turns || 0, s.words || 0, s.hints || 0, (s.missionUsed || []).join('|'), s.skipped || 0, s.asrFlags || 0, s.minutes || 0]);
    return touchStreak_();
  });
}

/* ---------- 복습 ---------- */
function reviewItems_(limit, offset) {
  const rows = rows_('notes').filter(r => r.status === 'active' && r.next_due && String(r.next_due) <= today_());
  rows.sort((a, b) => String(a.next_due).localeCompare(String(b.next_due)));
  return { total: rows.length, items: rows.slice(offset, offset + limit) };
}

function reviewPrompt_(noteId) {
  const n = rows_('notes').find(r => r.id === noteId);
  if (!n) throw new Error('note_not_found');
  const sys = [{ type: 'text', text:
`Create ONE new everyday situation (different from the original) where a Korean learner should naturally say the target English expression. Return ONLY JSON: {"situation_ko": "...(한국어 2문장 이내, 누가/어디서/무슨 상황)", "ask_ko": "...(무엇을 영어로 말해야 하는지 한 줄. 목표 표현을 한국어로 직역해서 알려주지 말 것 — 상황과 하고 싶은 말의 의도만)", "model_answer": "...(natural spoken English using the expression)"}` }];
  const msg = [{ role: 'user', content: `Target expression: ${n.expression}\nMeaning: ${n.meaning}\nOriginal line: ${n.scene_line}` }];
  return Object.assign({ noteId: n.id, expression: n.expression }, parseJson_(claude_(MODEL_LIGHT, sys, msg, 300)));
}

function reviewGrade_(b) {
  const n = rows_('notes').find(r => r.id === b.noteId);
  if (!n) throw new Error('note_not_found');
  let result;
  if (b.asrError) {
    result = { result: 'skip', comment_ko: '인식 오류로 기록하지 않았어요' };
  } else {
    const sys = [{ type: 'text', text:
`Grade a Korean learner's spoken answer. Return ONLY JSON: {"result":"perfect"|"pass"|"fail","comment_ko":"한 줄 피드백","better":"natural version"}.
perfect = meaning fits AND uses the target expression (or a natural variant). pass = meaning fits but target not used. fail = meaning does not fit or not understandable. Be lenient with small grammar slips and with likely speech-recognition errors.` }];
    const msg = [{ role: 'user', content: `Target: ${n.expression}\nSituation: ${b.situation || ''}\nModel answer: ${b.model || ''}\nLearner said: ${b.answer || ''}` }];
    result = parseJson_(claude_(MODEL_LIGHT, sys, msg, 250));
  }
  withLock_(() => {
    if (result.result !== 'skip') {
      const sh = sheet_('notes');
      const idx = rowIndex_('notes', 'id', n.id);
      let stage = Number(n.stage) || 0;
      const before = stage;
      if (result.result === 'perfect') stage = stage + 1;
      else if (result.result === 'fail') stage = Math.max(0, stage - 1);
      // pass: 같은 단계 유지
      const status = stage >= STAGES.length ? 'graduated' : 'active';
      const nextDue = status === 'graduated' ? '' : addDays_(today_(), STAGES[Math.min(stage, STAGES.length - 1)]);
      const wrong = (Number(n.wrong_count) || 0) + (result.result === 'fail' ? 1 : 0);
      setCells_(sh, idx, { stage: stage, next_due: nextDue, wrong_count: wrong, last_review: today_(), status: status });
      sheet_('reviews').appendRow([today_(), n.id, before, result.result, b.answer || '', b.confidence || '', b.firstTry !== false]);
      result.nextDue = nextDue; result.status = status;
    }
    result.streak = touchStreak_();
  });
  return result;
}

/* ---------- 레벨테스트(말하기 3문항) ---------- */
function levelGrade_(answers) {
  const sys = [{ type: 'text', text:
`Estimate a Korean adult learner's spoken English level from 3 short spoken answers (speech-recognized text, may contain ASR errors). Levels: 초급1, 초급2, 초급3, 중급1, 중급2, 중급3. Return ONLY JSON: {"level":"...","weak_tags_ko":["시제","전치사",...max 3],"comment_ko":"한두 문장"}` }];
  const msg = [{ role: 'user', content: answers.map((a, i) => `Q${i + 1}: ${a.q}\nA${i + 1}: ${a.a}`).join('\n\n') }];
  const r = parseJson_(claude_(MODEL_CHAT, sys, msg, 300));
  setProfile_({ level: r.level || '중급1', weak_tags: (r.weak_tags_ko || []).join('|') });
  return r;
}

/* ---------- 오답노트 목록 / 삭제 ---------- */
function listNotes_() {
  const rows = rows_('notes').filter(r => r.status !== 'deleted' && r.id);
  rows.sort((a, b) => String(a.next_due || '9999').localeCompare(String(b.next_due || '9999')));
  return { items: rows };
}
function deleteNote_(noteId) {
  return withLock_(() => {
    const idx = rowIndex_('notes', 'id', noteId);
    if (idx < 0) throw new Error('note_not_found');
    setCells_(sheet_('notes'), idx, { status: 'deleted' });
    return { deleted: noteId };
  });
}

/* ---------- 탭 번역 (가벼운 모델) ---------- */
function translate_(text) {
  const t = String(text).slice(0, 500);
  if (!t) return { ko: '' };
  const sys = [{ type: 'text', text: 'Translate the spoken English line into natural, casual Korean. Output only the Korean translation, nothing else.' }];
  return { ko: claude_(MODEL_LIGHT, sys, [{ role: 'user', content: t }], 200).trim() };
}

/* ---------- 설정 저장 (허용된 키만) ---------- */
function setPrefs_(prefs) {
  const allow = ['hints_on', 'voice', 'rate', 'xmas'];
  const o = {};
  allow.forEach(k => { if (k in prefs) o[k] = String(prefs[k]); });
  setProfile_(o);
  return o;
}

/* ---------- 상태 ---------- */
function getState_() {
  const p = getProfile_();
  const notes = rows_('notes');
  const due = notes.filter(r => r.status === 'active' && r.next_due && String(r.next_due) <= today_()).length;
  return {
    profile: p,
    today: today_(),
    dueCount: due,
    notesTotal: notes.length,
    graduated: notes.filter(r => r.status === 'graduated').length,
    activeDays: countActiveDays_(),
    streakNow: streakNow_(p),
    ttsOn: !!PropertiesService.getScriptProperties().getProperty('GOOGLE_TTS_KEY'),
    sttOn: PropertiesService.getScriptProperties().getProperty('STT_ON') === 'yes',
    todaySessions: rows_('sessions').filter(r => r.date === today_()).length,
    todayReviews: rows_('reviews').filter(r => r.date === today_()).length,
    todayMinutes: rows_('sessions').filter(r => r.date === today_()).reduce((a, r) => a + (Number(r.minutes) || 0), 0)
  };
}

/* ---------- 연속 학습일 + 츄르 쉴드 ---------- */
function touchStreak_() {
  const p = getProfile_();
  const t = today_();
  if (p.last_active === t) return { streak: Number(p.streak) || 0, shields: Number(p.shields) || 0 };
  let streak = Number(p.streak) || 0;
  let shields = Number(p.shields) || 0;
  const gap = p.last_active ? daysBetween_(p.last_active, t) : 1;
  if (gap === 1) streak += 1;
  else if (gap === 2 && shields > 0) { shields -= 1; streak += 1; }   // 하루 빠짐을 쉴드로 보호
  else streak = 1;
  if (streak > 0 && streak % 7 === 0) shields = Math.min(2, shields + 1);
  setProfile_({ streak: streak, shields: shields, last_active: t });
  return { streak, shields };
}
function streakNow_(p) {
  if (!p.last_active) return 0;
  const gap = daysBetween_(p.last_active, today_());
  const streak = Number(p.streak) || 0;
  if (gap <= 1) return streak;
  if (gap === 2 && (Number(p.shields) || 0) > 0) return streak;
  return 0;
}
function countActiveDays_() {
  const set = {};
  rows_('sessions').forEach(r => set[r.date] = 1);
  rows_('reviews').forEach(r => set[r.date] = 1);
  return Object.keys(set).length;
}

/* ---------- Claude 호출 + 사용량 기록 ---------- */
function claude_(model, system, messages, maxTokens) {
  const key = PropertiesService.getScriptProperties().getProperty('CLAUDE_API_KEY');
  if (!key) throw new Error('no_api_key');
  const resp = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: model, max_tokens: maxTokens, system: system, messages: messages }),
    muteHttpExceptions: true
  });
  const code = resp.getResponseCode();
  const j = JSON.parse(resp.getContentText());
  if (code !== 200) throw new Error('claude_' + code + ': ' + (j.error && j.error.message || ''));
  logUsage_(model, j.usage || {});
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
}

function logUsage_(model, u) {
  const pr = PRICE[model] || PRICE[MODEL_CHAT];
  const usd = ((u.input_tokens || 0) * pr.in + (u.output_tokens || 0) * pr.out +
               (u.cache_read_input_tokens || 0) * pr.cacheRead + (u.cache_creation_input_tokens || 0) * pr.cacheWrite) / 1e6;
  sheet_('usage').appendRow([today_(), model, 1, u.input_tokens || 0, u.output_tokens || 0, u.cache_read_input_tokens || 0, u.cache_creation_input_tokens || 0, Math.round(usd * 1e5) / 1e5]);
  checkMonthlyAlert_();
}

function checkMonthlyAlert_() {
  const props = PropertiesService.getScriptProperties();
  const month = today_().slice(0, 7);
  if (props.getProperty('ALERTED_' + month)) return;
  const total = rows_('usage').filter(r => String(r.date).slice(0, 7) === month).reduce((s, r) => s + (Number(r.usd) || 0), 0);
  if (total >= ALERT_USD) {
    const to = props.getProperty('ALERT_EMAIL') || Session.getEffectiveUser().getEmail();
    MailApp.sendEmail(to, '[냥이 영어회화] 이번 달 API 추정 사용액 $' + total.toFixed(2),
      '이번 달 추정 사용액이 $' + ALERT_USD + '를 넘었습니다. 사용은 막지 않았습니다.\nMax 월 크레딧은 스피치 연습 앱과 공유됩니다. Console에서 잔액을 확인해 주세요.');
    props.setProperty('ALERTED_' + month, '1');
  }
}

/* ---------- 시트 도우미 ---------- */
function sheet_(name) { return ss_().getSheetByName(name); }
function rows_(name) {
  const sh = sheet_(name); const v = sh.getDataRange().getValues();
  const h = v.shift();
  return v.map(r => { const o = {}; h.forEach((k, i) => o[k] = r[i] instanceof Date ? Utilities.formatDate(r[i], TZ, 'yyyy-MM-dd') : r[i]); return o; });
}
function rowIndex_(name, col, val) {
  const sh = sheet_(name); const v = sh.getDataRange().getValues(); const c = v[0].indexOf(col);
  for (let i = 1; i < v.length; i++) if (String(v[i][c]) === String(val)) return i + 1;
  return -1;
}
function setCells_(sh, row, obj) {
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  Object.keys(obj).forEach(k => { const c = h.indexOf(k); if (c >= 0) sh.getRange(row, c + 1).setValue(obj[k]); });
}
function getProfile_() {
  const sh = sheet_('profile'); if (!sh || sh.getLastRow() < 2) return {};
  const o = {}; sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(r => o[r[0]] = r[1] instanceof Date ? Utilities.formatDate(r[1], TZ, 'yyyy-MM-dd') : r[1]);
  return o;
}
function setProfile_(obj) {
  const sh = sheet_('profile');
  const keys = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => r[0]) : [];
  Object.keys(obj).forEach(k => {
    const i = keys.indexOf(k);
    if (i >= 0) sh.getRange(i + 2, 2).setValue(obj[k]);
    else { sh.appendRow([k, obj[k]]); keys.push(k); }
  });
}
function withLock_(fn) { const l = LockService.getScriptLock(); l.waitLock(20000); try { return fn(); } finally { l.releaseLock(); } }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function addDays_(ymd, n) { const d = new Date(ymd + 'T00:00:00+09:00'); d.setDate(d.getDate() + n); return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function daysBetween_(a, b) { return Math.round((new Date(b + 'T00:00:00+09:00') - new Date(a + 'T00:00:00+09:00')) / 86400000); }
function parseJson_(t) {
  const m = String(t).replace(/```(?:json)?/g, '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('bad_model_json');
  try { return JSON.parse(m[0]); } catch (e) { throw new Error('bad_model_json'); }
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- 연결 확인용: 편집기에서 실행 ---------- */
function testFlow() {
  const scene = { title: 'Morning rush at a cafe', place: 'busy coffee shop', character: 'Maya, a rushed barista', goal: 'take the order fast', learnerRole: 'customer', missions: ['Can I get ~?'], twist: 'oat milk is sold out', maxTurns: 6, twistTurn: 3 };
  const h = [{ role: 'user', content: '(Start the scene.)' }, { role: 'assistant', content: JSON.stringify({ reply: 'Hi! What can I get you?', verdict: 'ok' }) }, { role: 'user', content: 'I want a ice latte' }];
  let t = Date.now(); Logger.log(JSON.stringify(chat_({ scene: scene, history: h, hintsOn: true })) + ' ' + (Date.now() - t) + 'ms');
  t = Date.now(); Logger.log(JSON.stringify(chat_({ scene: scene, history: h.slice(0, 2).concat([{ role: 'user', content: 'the police' }]), hintsOn: true })) + ' ' + (Date.now() - t) + 'ms');
  Logger.log(JSON.stringify(translate_('Oat milk is out, sorry. Want regular?')));
  Logger.log(JSON.stringify(getState_()));
  Logger.log(JSON.stringify(listNotes_()).slice(0, 300));
}
function testClaude() {
  const r = claude_(MODEL_LIGHT, [{ type: 'text', text: 'Reply with JSON {"ok":true,"msg":"hello"} only.' }], [{ role: 'user', content: 'ping' }], 50);
  Logger.log(r);
}
