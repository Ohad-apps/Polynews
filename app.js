/* ---------- Config & built-in fallback data ---------- */
const POLYMARKET_URL = 'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=20&order=volume24hr&ascending=false';
const TR_CACHE_KEY = 'polynews_tr_cache';
const PLACEHOLDER_IMG = 'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%22400%22%20height=%22180%22%3E%3Crect%20width=%22100%25%22%20height=%22100%25%22%20fill=%22%23111827%22/%3E%3Ctext%20x=%2250%25%22%20y=%2250%25%22%20dominant-baseline=%22middle%22%20text-anchor=%22middle%22%20fill=%22%236b7280%22%20font-family=%22sans-serif%22%20font-size=%2214%22%3EImage%3C/text%3E%3C/svg%3E';

const FALLBACK = [
  { question: "Will Donald Trump win the 2024 US Presidential Election?", he: "האם דונלד טראמפ ינצח בבחירות לנשיאות ארה״ב ב-2024?", prob: 72, change: +11, volume: 145000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 3600000).toISOString() },
  { question: "Will a Gaza ceasefire deal be reached by end of month?", he: "האם יושג הסכם הפסקת אש בעזה עד סוף החודש?", prob: 35, change: -8, volume: 89000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 7200000).toISOString() },
  { question: "Will Bitcoin reach $100,000 by end of 2024?", he: "האם מחיר הביטקוין יגיע ל-100 אלף דולר עד סוף השנה?", prob: 68, change: +5, volume: 210000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 10800000).toISOString() },
  { question: "Will general AI (AGI) be developed by 2030?", he: "האם בינה מלאכותית כללית (AGI) תפותח עד 2030?", prob: 42, change: +3, volume: 67000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 14400000).toISOString() },
  { question: "Will the Federal Reserve cut interest rates in September?", he: "האם הפדרל ריזרב יוריד ריבית בספטמבר?", prob: 55, change: -2, volume: 180000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 18000000).toISOString() },
  { question: "Will Joe Biden withdraw from the 2024 presidential race?", he: "האם ג'ו ביידן יפרוש מהמרוץ לנשיאות ב-2024?", prob: 15, change: -12, volume: 45000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 21600000).toISOString() },
  { question: "Will the SEC approve an Ethereum ETF?", he: "האם רשות ניירות ערך בארה״ב תאשר קרן סל לאת'ריום?", prob: 88, change: +2, volume: 95000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 25200000).toISOString() },
  { question: "Will Israel and Saudi Arabia normalize diplomatic relations?", he: "האם ישראל וערב הסעודית יכוננו יחסים דיפלומטיים?", prob: 30, change: +7, volume: 110000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 28800000).toISOString() },
  { question: "Will NVIDIA reach $4 trillion market cap?", he: "האם שווי השוק של אנבידיה יגיע ל-4 טריליון דולר?", prob: 52, change: +9, volume: 130000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 32400000).toISOString() },
  { question: "Will gold price cross $2,500 per ounce?", he: "האם מחיר הזהב יחצה את רף ה-2,500 דולר לאונקייה?", prob: 78, change: +4, volume: 75000000, image: PLACEHOLDER_IMG, createdTime: new Date(Date.now() - 36000000).toISOString() }
];

/* ---------- Utils ---------- */
function esc(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
function fmtVol(v) { return `$${Number(v || 0).toLocaleString()}`; }
function fmtTime(iso) { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

/* ---------- Fetch with timeout ---------- */
function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { signal: ctrl.signal })
    .then(r => { clearTimeout(t); if (!r.ok) throw new Error(r.status); return r.json(); }, e => { clearTimeout(t); throw e; });
}

/* ---------- Translation with cache ---------- */
async function translate(en) {
  try {
    let cache = {};
    try { cache = JSON.parse(localStorage.getItem(TR_CACHE_KEY) || '{}'); } catch (_) { }
    if (cache[en]) return cache[en];
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(en)}&langpair=en|he`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error('tr');
    const data = await res.json();
    const he = data.responseData?.translatedText || en;
    cache[en] = he;
    try { localStorage.setItem(TR_CACHE_KEY, JSON.stringify(cache)); } catch (_) { }
    return he;
  } catch (_) { return en; }
}

/* ---------- Status pill ---------- */
const $status = document.getElementById('status-pill');
function setStatus(txt, cls) { $status.textContent = txt; $status.className = 'status-pill' + (cls ? ' ' + cls : ''); }

/* ---------- Render fallback (instant paint) ---------- */
function renderFallback(markets = FALLBACK) {
  const h = markets[0];
  document.getElementById('hero').innerHTML = `
    <img class="thumbnail" src="${esc(h.image)}" alt="${esc(h.question)}" loading="lazy" onerror="this.src='${PLACEHOLDER_IMG}';this.onerror=null;">
    <h1 class="headline">${esc(h.he)}</h1>
    <p class="english">${esc(h.question)}</p>
    <div class="probability">${h.prob}% סיכוי</div>
    <div class="change ${h.change >= 0 ? 'positive' : 'negative'}">${h.change >= 0 ? '+' : ''}${h.change}% 24h</div>
    <div class="volume">${fmtVol(h.volume)}</div>
  `;
  const feed = document.getElementById('feed');
  feed.innerHTML = '';
  markets.slice(1).forEach(m => {
    const li = document.createElement('li');
    li.className = 'card';
    li.innerHTML = `
      <div class="card-title">${esc(m.he)}</div>
      <div class="probability-bar"><div class="probability-fill" style="width:${m.prob}%"></div></div>
      <div class="timestamp">${fmtTime(m.createdTime)}</div>
    `;
    feed.appendChild(li);
  });
  setStatus('נתוני שוק שמורים', 'saved');
}

/* ---------- Render live markets ---------- */
async function renderLive(markets) {
  if (!markets?.length) return;
  setStatus('עודכן חי מ-Polymarket', 'live');

  const h = markets[0];
  try {
    const probs = JSON.parse(h.outcomePrices || '[]');
    const p = Number(probs[0]?.toFixed(2) || 0);
    const ch = Number(String(h.oneDayPriceChange || 0).replace('%', '') || 0);
    const v = Number(h.volume24hr || 0);
    document.getElementById('hero').innerHTML = `
      <img class="thumbnail" src="${esc(h.image || PLACEHOLDER_IMG)}" alt="${esc(h.question)}" loading="lazy" onerror="this.src='${PLACEHOLDER_IMG}';this.onerror=null;">
      <h1 class="headline" id="hero-headline">${esc(h.question)}</h1>
      <p class="english">${esc(h.question)}</p>
      <div class="probability">${p}% סיכוי</div>
      <div class="change ${ch >= 0 ? 'positive' : 'negative'}">${ch >= 0 ? '+' : ''}${ch}% 24h</div>
      <div class="volume">${fmtVol(v)}</div>
    `;
    translate(h.question).then(he => { const el = document.getElementById('hero-headline'); if (el) el.textContent = he; });
  } catch (_) { }

  const feed = document.getElementById('feed');
  feed.innerHTML = '';
  const jobs = [];
  markets.slice(0, 10).forEach((m, i) => {
    try {
      const probs = JSON.parse(m.outcomePrices || '[]');
      const p = Number(probs[0]?.toFixed(2) || 0);
      const li = document.createElement('li');
      li.className = 'card';
      li.innerHTML = `
        <div class="card-title" id="ft-${i}">${esc(m.question)}</div>
        <div class="probability-bar"><div class="probability-fill" style="width:${p * 100}%"></div></div>
        <div class="timestamp">${fmtTime(m.createdTime)}</div>
      `;
      feed.appendChild(li);
      jobs.push(translate(m.question).then(he => { const el = document.getElementById(`ft-${i}`); if (el) el.textContent = he; }));
    } catch (_) { }
  });
  await Promise.all(jobs);
}

/* ---------- Fetch markets (direct + CORS proxy) ---------- */
async function fetchMarkets() {
  try { return await fetchWithTimeout(POLYMARKET_URL, 4000); } catch (_) {
    return await fetchWithTimeout('https://corsproxy.io/?' + encodeURIComponent(POLYMARKET_URL), 4000);
  }
}

/* ---------- Init ---------- */
function init() {
  renderFallback();
  const btn = document.querySelector('.refresh');
  btn.addEventListener('click', () => {
    setStatus('טוען נתונים חיים...');
    renderFallback();
    fetchMarkets().then(renderLive).catch(() => setStatus('נתוני שוק שמורים', 'saved'));
  });
  fetchMarkets().then(renderLive).catch(() => { });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();