// Setup-screen survival entrance and atlas filtering: each content setup
// offers 遊び方「間違えるまで」which narrows 学び方・難易度 to the fixed
// challenge conditions and starts directly; the mixed setup gets an entrance
// button; the country atlas defaults to all 256 entries (including
// unrecognized states) with difficulty-group filtering and name search.
const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), { webcrypto } = require('node:crypto'), { JSDOM } = require('jsdom'), { MessageChannel } = require('node:worker_threads');
const root = __dirname + '/public/', html = fs.readFileSync(root + 'play.html', 'utf8');
const { fixture } = require('./tests-security.cjs');
const legacy = { version: 1, records: { 'JP:flag': { right: 5, wrong: 2, last: 1, streak: 1, days: 1, lastDay: '2026-10-15' } }, history: [], settings: { sound: true }, playDays: ['2026-10-15'] };
const sk = 'world-master:security:v1';

async function launch() {
  const v = fixture('1234');
  const store = new Map([['world-master:v1', JSON.stringify(legacy)], [sk, JSON.stringify({ schema: 1, players: { legacy: v }, admin: v, minutes: 5 })]]);
  const dom = new JSDOM(html, { url: 'https://test.local/play.html', runScripts: 'outside-only' }), w = dom.window, intervals = [];
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')) };
  w.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 720, height: 420 });
  const lockQueues = new Map();
  const storage = { getItem: k => store.get(k) || null, setItem: (k, val) => store.set(k, String(val)), removeItem: k => store.delete(k) };
  const sandbox = {
    document: w.document, location: { reload: () => {} },
    navigator: { onLine: true, locks: { request: (k, o, f) => { const fn = f || o; const prev = lockQueues.get(k) || Promise.resolve(); const p = prev.then(() => fn({ name: k }), () => fn({ name: k })); lockQueues.set(k, p.catch(() => {})); return p; } }, serviceWorker: { register: async () => ({ active: null, waiting: null, update: async () => {} }), ready: Promise.resolve({ active: null }) } },
    localStorage: storage, sessionStorage: w.sessionStorage, crypto: webcrypto, TextEncoder, console, Date, setTimeout, clearTimeout,
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval: () => {},
    URL, Blob, performance, AbortController, MessageChannel, addEventListener: w.addEventListener.bind(w),
    fetch: async path => path === '/release.json' ? { ok: true, redirected: false, json: async () => ({ schema: 1, version: 'c'.repeat(20), materialVersion: 'd'.repeat(20), label: 'x', notes: [] }) } : { ok: true, json: async () => JSON.parse(fs.readFileSync(root + path, 'utf8')) }
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox), e = s => vm.runInContext(s, ctx);
  for (const el of w.document.scripts) vm.runInContext(fs.readFileSync(root + new URL(el.src).pathname.slice(1), 'utf8'), ctx, { filename: el.src });
  await e('playersReady'); await new Promise(r => setTimeout(r, 150));
  return { w, e, store, close: () => w.close() };
}
async function login(x) { await x.e("selectPlayer('legacy')"); x.w.document.querySelector('#loginPin').value = '1234'; await x.w.document.querySelector('#securityLogin').onsubmit({ preventDefault() {} }); }
const opts = (x, id) => [...x.w.document.querySelector(id).options].map(o => o.value);
const setSel = (x, id, value) => { const s = x.w.document.querySelector(id); s.value = value; return s; };

(async () => {
  const x = await launch();
  await login(x);
  const form = () => x.w.document.querySelector('#expandedSetup');

  // Country setup: survival narrows mode/level and starts directly (offline).
  x.e("expandedSetup('country','flag')");
  assert(opts(x, '#practice').includes('survival'));
  setSel(x, '#practice', 'survival'); form().onchange();
  assert.deepEqual(opts(x, '#level'), ['countryStates', 'countryMaster']);
  assert.deepEqual(opts(x, '#mode'), ['flag', 'location']);
  assert.equal(x.w.document.querySelector('#input').disabled, true);
  assert.equal(x.w.document.querySelector('#begin').textContent, 'チャレンジを開始');
  setSel(x, '#level', 'countryStates'); form().onchange();
  assert(x.w.document.querySelector('#poolInfo').textContent.includes('対象 196問'), x.w.document.querySelector('#poolInfo').textContent);
  x.e('navigator.onLine=false');
  await form().onsubmit({ preventDefault() {} });
  assert.equal(x.e('!!session?.survival'), true);
  assert.equal(x.e('session.cfg.content'), 'country');
  assert.equal(x.e('session.queue.length'), 196);
  x.e('navigator.onLine=true');

  // Capital setup: survival levels are マスター/グランドマスター; switching
  // back restores the full mode/level lists.
  x.e("expandedSetup('capital','capitalName')");
  setSel(x, '#practice', 'survival'); form().onchange();
  assert.deepEqual(opts(x, '#level'), ['countryStates', 'advanced']);
  assert.deepEqual([...x.w.document.querySelector('#level').options].map(o => o.textContent), ['マスター（210件）', 'グランドマスター（263件）']);
  assert.deepEqual(opts(x, '#mode'), ['capitalName']);
  setSel(x, '#practice', 'test'); form().onchange();
  assert.equal(opts(x, '#level').length, 6);
  assert(opts(x, '#mode').length > 1);
  assert.equal(x.w.document.querySelector('#begin').textContent, '学習をはじめる →');

  // Terrain setup: survival level is 発展 only.
  x.e("expandedSetup('terrain','terrainName')");
  setSel(x, '#practice', 'survival'); form().onchange();
  assert.deepEqual(opts(x, '#level'), ['advanced']);
  assert.equal(x.w.document.querySelector('#category').disabled, true);

  // Official challenge entrance: narrows to department modes/level, begin
  // disabled while offline.
  x.e("expandedSetup('country','flag')");
  assert(opts(x, '#practice').includes('official'));
  x.e('navigator.onLine=false');
  setSel(x, '#practice', 'official'); form().onchange();
  assert.deepEqual(opts(x, '#mode'), ['flag', 'location']);
  assert.deepEqual(opts(x, '#level'), ['countryMaster']);
  assert(x.w.document.querySelector('#poolInfo').textContent.includes('公式挑戦'));
  assert.equal(x.w.document.querySelector('#begin').textContent, '公式挑戦を開始');
  assert.equal(x.w.document.querySelector('#begin').disabled, true);
  x.e('navigator.onLine=true');
  setSel(x, '#practice', 'test'); form().onchange();
  assert(opts(x, '#mode').length > 2);

  // Review setup offers no survival/official entrance.
  x.e("expandedSetup('country','flag',true)");
  assert(!opts(x, '#practice').includes('survival'));
  assert(!opts(x, '#practice').includes('official'));

  // Mixed setup: entrance button opens the survival setup preselected to 総合,
  // and the practice select itself carries no survival option there.
  x.e('mixedSetup()');
  assert(!opts(x, '#practice').includes('survival'));
  assert(!opts(x, '#practice').includes('official'));
  assert(x.w.document.querySelector('#mixedOfficial'), 'mixed official entrance button');
  const btn = x.w.document.querySelector('#mixedSurvival');
  assert(btn, 'mixed survival entrance button');
  btn.click();
  assert.equal(x.e('view'), 'survival-setup');
  assert.equal(x.w.document.querySelector('#svContent').value, 'mixed');

  // Atlas: defaults to all 256 (unrecognized states included), group filter
  // and name search work.
  x.e('mastery()');
  const rows = () => x.w.document.querySelectorAll('#masterList .countryRow').length;
  assert.equal(x.w.document.querySelector('#masterScope').value, 'all');
  assert.equal(rows(), 256);
  setSel(x, '#masterGroup', 'regions').onchange();
  assert.equal(rows(), 60);
  setSel(x, '#masterGroup', 'states').onchange();
  assert.equal(rows(), 196);
  setSel(x, '#masterGroup', 'all').onchange();
  const search = x.w.document.querySelector('#masterSearch');
  search.value = 'たいわん'; search.oninput();
  assert.equal(rows(), 1);
  assert(x.w.document.querySelector('#masterList').textContent.includes('台湾'));
  search.value = 'ソマリランド'; search.oninput();
  assert.equal(rows(), 1);
  search.value = 'taiwan'; search.oninput();
  assert.equal(rows(), 1);
  search.value = ''; search.oninput();
  assert.equal(rows(), 256);

  // Home carries no survival card; entrances live in setup screens/rankings.
  x.e('home()');
  assert(!x.w.document.querySelector('button[onclick="survivalSetup()"]'));

  // Country detail shows country information, not learning-record cards.
  assert.equal(x.e('data.every(c=>countryInfo[c.id]?.text?.length>=40)'), true);
  x.e("country('JP')");
  const modal = x.w.document.querySelector('#modal').textContent;
  assert(modal.includes('島国') && modal.includes('首都') && modal.includes('東京'));
  assert(modal.includes('難易度') && modal.includes('マスター') && modal.includes('国旗の色'));
  assert(modal.includes('世界遺産') && modal.includes('古都京都の文化財'));
  assert(!modal.includes('正解 /'));
  x.e("country('XSM')");
  assert(x.w.document.querySelector('#modal').textContent.includes('ベルベラ'));

  // Rankings page splits into 自分の記録 / みんなのランキング with no challenge cards.
  x.e('rankings()');
  const appText = () => x.w.document.querySelector('#app').textContent;
  assert(appText().includes('自分の記録') && appText().includes('みんなのランキング'));
  assert(!appText().includes('挑戦する'));
  assert(x.w.document.querySelector('#officialStart'));
  assert(!x.w.document.querySelector('[data-rank-kind="learning"]'));
  x.w.document.querySelector('[data-rank-view="mine"]').onclick();
  assert(x.w.document.querySelector('#myOfficial') && x.w.document.querySelector('#myLearning') && x.w.document.querySelector('#mySurvival'));
  assert(appText().includes('公式挑戦') && appText().includes('学習の記録') && appText().includes('間違えるまで'));
  x.w.document.querySelector('[data-rank-view="everyone"]').onclick();
  x.w.document.querySelector('[data-rank-kind="survival"]').onclick();
  assert(x.w.document.querySelector('[data-rank-scope="online"]') && x.w.document.querySelector('[data-rank-scope="device"]'));
  assert(!x.w.document.querySelector('[data-rank-scope="personal"]'));
  x.close();
  console.log('PASS setup entrance: survival in each content setup narrows to fixed conditions and starts directly, mixed entrance button, atlas defaults to all 256 with group filter and name search. Simulated browser, not device proof.');
})().catch(err => { console.error(err); process.exit(1); });
