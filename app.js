/* ---------- Config ---------- */
const POLYMARKET_URL = 'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=25&order=volume24hr&ascending=false';
const PLACEHOLDER_IMG = 'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%22400%22%20height=%22180%22%3E%3Crect%20width=%22100%25%22%20height=%22100%25%22%20fill=%22%23111827%22/%3E%3C/svg%3E';

const FALLBACK = [
  { question: "Will Donald Trump win the 2026 US Presidential Election?", he: "האם דונלד טראמפ ינצח בבחירות לנשיאות ארה״ב ב-2026?", prob: 72, change: 11, volume: 145000000, image: '', createdTime: new Date(Date.now() - 3600000).toISOString() },
  { question: "Will a Gaza ceasefire deal be reached by end of month?", he: "האם יושג הסכם הפסקת אש בעזה עד סוף החודש?", prob: 35, change: -8, volume: 89000000, image: '', createdTime: new Date(Date.now() - 7200000).toISOString() },
  { question: "Will Bitcoin reach $150,000 by end of 2026?", he: "האם מחיר הביטקוין יגיע ל-150 אלף דולר עד סוף 2026?", prob: 68, change: 5, volume: 210000000, image: '', createdTime: new Date(Date.now() - 10800000).toISOString() },
  { question: "Will general AI (AGI) be developed by 2030?", he: "האם בינה מלאכותית כללית (AGI) תפותח עד 2030?", prob: 42, change: 3, volume: 67000000, image: '', createdTime: new Date(Date.now() - 14400000).toISOString() },
  { question: "Will the Federal Reserve cut interest rates in 2026?", he: "האם הפדרל ריזרב יוריד ריבית ב-2026?", prob: 55, change: -2, volume: 180000000, image: '', createdTime: new Date(Date.now() - 18000000).toISOString() },
  { question: "Will Joe Biden withdraw from the 2026 presidential race?", he: "האם ג'ו ביידן יפרוש מהמרוץ לנשיאות ב-2026?", prob: 15, change: -12, volume: 45000000, image: '', createdTime: new Date(Date.now() - 21600000).toISOString() },
  { question: "Will the SEC approve an Ethereum ETF?", he: "האם רשות ניירות ערך בארה״ב תאשר קרן סל לאת'ריום?", prob: 88, change: 2, volume: 95000000, image: '', createdTime: new Date(Date.now() - 25200000).toISOString() },
  { question: "Will Israel and Saudi Arabia normalize diplomatic relations?", he: "האם ישראל וערב הסעודית יכוננו יחסים דיפלומטיים?", prob: 30, change: 7, volume: 110000000, image: '', createdTime: new Date(Date.now() - 28800000).toISOString() },
  { question: "Will NVIDIA reach $5 trillion market cap?", he: "האם שווי השוק של אנבידיה יגיע ל-5 טריליון דולר?", prob: 52, change: 9, volume: 130000000, image: '', createdTime: new Date(Date.now() - 32400000).toISOString() },
  { question: "Will gold price cross $3,000 per ounce?", he: "האם מחיר הזהב יחצה את רף ה-3,000 דולר לאונקייה?", prob: 78, change: 4, volume: 75000000, image: '', createdTime: new Date(Date.now() - 36000000).toISOString() }
];

/* ---------- State ---------- */
let markets = [];
let sort = 'swings';
let category = 'הכל';
let search = '';

/* ---------- Utils ---------- */
function esc(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
function fmtVol(v) { return `$${Number(v || 0).toLocaleString()}`; }
function fmtTime(iso) { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
function getProb(m) {
  try { const p = JSON.parse(m.outcomePrices || '[]'); const v = Number(p[0] || 0); if (v) return v * 100; } catch (_) {}
  return Number(m.prob || 0);
}
function getChange(m) {
  if (m.oneDayPriceChange !== undefined && m.oneDayPriceChange !== null) return Number(m.oneDayPriceChange);
  return Number(m.change || 0);
}
function getVol(m) { return Number(m.volume24hr || m.volume || 0); }
function normalize(m) {
  return {
    question: m.question || '',
    he: m.he || m.question || '',
    image: m.image || '',
    createdTime: m.createdTime || new Date().toISOString(),
    outcomePrices: m.outcomePrices,
    oneDayPriceChange: m.oneDayPriceChange,
    volume24hr: m.volume24hr,
    prob: m.prob,
    change: m.change,
    volume: m.volume
  };
}
function categoryFromQuestion(m) {
  const q = ((m.question || '') + ' ' + (m.he || '')).toLowerCase();
  if (/trump|biden|ארה״ב|אמריקה|בחירות|נשיא|סנאט|קונגרס/.test(q)) return 'פוליטיקה';
  if (/עזה|ישראל|סעודית|מזרח תיכון|לבנון|איראן|פלסטין|סעודיה|נורמליזציה/.test(q)) return 'מזרח תיכון';
  if (/ביטקוין|אתריום|קריפטו|אינפלציה|ריבית|פדרל|זהב|דולר|שוק|מניות|אנבידיה|נבידיה|איי גי|אינטליגנציה|כלכלה/.test(q)) return 'קריפטו וכלכלה';
  if (/איי גי|בינה|אינטליגנציה|מחשב|טכנולוגיה|אינטרנט|בינה מלאכותית|agi|ai/.test(q)) return 'טכנולוגיה ו-AI';
  if (/כדורגל|כדורסל|טניס|אולימפיאדה|מונדיאל|ליגת|ספורט/.test(q)) return 'ספורט';
  return 'פוליטיקה';
}

/* ---------- Fetch ---------- */
async function fetchJson(url, ms = 4000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  const res = await fetch(url, { signal: ctrl.signal });
  clearTimeout(t);
  if (!res.ok) throw new Error(res.status);
  return res.json();
}
async function fetchMarkets() {
  try { return await fetchJson(POLYMARKET_URL); } catch (_) {}
  try {
    const w = await fetchJson('https://api.allorigins.win/get?url=' + encodeURIComponent(POLYMARKET_URL));
    return JSON.parse(w.contents);
  } catch (_) {}
  try { return await fetchJson('https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(POLYMARKET_URL)); } catch (_) {}
  return null;
}
function isValidMarkets(arr) {
  return Array.isArray(arr) && arr.length > 0 && arr.every(m => m && typeof m.question === 'string' && m.outcomePrices !== undefined);
}

/* ---------- Render ---------- */
function renderHero(m) {
  const prob = getProb(m);
  const change = getChange(m);
  const vol = getVol(m);
  const he = esc(m.he || m.question);
  const q = esc(m.question);
  const img = m.image ? `<img class="thumbnail" src="${esc(m.image)}" alt="${he}" loading="lazy" onerror="this.style.display='none';">` : '';
  document.getElementById('hero').innerHTML = `
    <div class="img-wrap">${img}</div>
    <h1 class="headline">${he}</h1>
    <p class="english ltr">${q}</p>
    <div class="probability">${prob}% סיכוי</div>
    <div class="change ${change >= 0 ? 'positive' : 'negative'}">${change >= 0 ? '+' : ''}${change}% 24h</div>
    <div class="volume">${fmtVol(vol)}</div>
  `;
}
function renderCard(m, i) {
  const prob = getProb(m);
  const change = getChange(m);
  const vol = getVol(m);
  const he = esc(m.he || m.question);
  const q = esc(m.question);
  const img = m.image ? `<img class="thumbnail" src="${esc(m.image)}" alt="${he}" loading="lazy" onerror="this.style.display='none';">` : '';
  const badges = [];
  if (Math.abs(change) >= 10) badges.push('⚡ תנודה חדה');
  if (vol >= 100000000) badges.push('💎 נפח עתק');
  if (Math.abs(prob - 50) <= 5) badges.push('🎯 קרב צמוד');
  const li = document.createElement('li');
  li.className = 'card';
  li.innerHTML = `
    <div class="img-wrap">${img}</div>
    <div class="card-title">${he}</div>
    <div class="english ltr">${q}</div>
    <div class="probability-bar"><div class="probability-fill" style="width:${prob}%"></div></div>
    <div class="probability">${prob}% סיכוי</div>
    <div class="change ${change >= 0 ? 'positive' : 'negative'}">${change >= 0 ? '+' : ''}${change}% 24h</div>
    <div class="volume">${fmtVol(vol)}</div>
    <div class="card-badges">${badges.join(' ')}</div>
    <div class="timestamp">${fmtTime(m.createdTime)}</div>
  `;
  document.getElementById('feed').appendChild(li);
}
function renderTicker(all) {
  const top = [...all]
    .map(m => ({ m, ch: getChange(m) }))
    .sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch))
    .slice(0, 5);
  const html = top.map(({ m, ch }) => {
    const sign = ch >= 0 ? '+' : '';
    const label = ch >= 0 ? '🔴 זינוק של' : '📉 צניחה של';
    return `${label} ${sign}${Math.abs(ch)}% בסיכוי ל-${esc(m.he || m.question)} |`;
  }).join(' ');
  document.getElementById('ticker-track').textContent = html;
}
function render(list) {
  let data = [...list];
  if (sort === 'swings') data.sort((a, b) => Math.abs(getChange(b)) - Math.abs(getChange(a)));
  else if (sort === 'volume') data.sort((a, b) => getVol(b) - getVol(a));
  else if (sort === 'tossups') data.sort((a, b) => Math.abs(getProb(a) - 50) - Math.abs(getProb(b) - 50));
  if (category !== 'הכל') data = data.filter(m => categoryFromQuestion(m) === category);
  if (search) {
    const s = search.toLowerCase();
    data = data.filter(m => (m.he || '').toLowerCase().includes(s) || (m.question || '').toLowerCase().includes(s));
  }
  const feed = document.getElementById('feed');
  feed.innerHTML = '';
  if (data[0]) renderHero(data[0]);
  data.slice(1).forEach((m, i) => renderCard(m, i));
  renderTicker(list);
}

/* ---------- Status ---------- */
const $status = document.getElementById('status-pill');
function setStatus(txt, cls) { $status.textContent = txt; $status.className = 'status-pill' + (cls ? ' ' + cls : ''); }

/* ---------- Init ---------- */
function init() {
  render(FALLBACK.map(normalize));
  setStatus('מצב אופליין / נתוני דמו', 'saved');

  document.getElementById('sort-tabs').addEventListener('click', e => {
    const btn = e.target.closest('.tab');
    if (!btn) return;
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
    sort = btn.dataset.sort;
    render(markets);
  });

  const chips = ['הכל', 'פוליטיקה', 'מזרח תיכון', 'קריפטו וכלכלה', 'טכנולוגיה ו-AI', 'ספורט'];
  const box = document.getElementById('category-chips');
  chips.forEach(c => {
    const b = document.createElement('button');
    b.className = 'chip' + (c === 'הכל' ? ' active' : '');
    b.textContent = c;
    b.addEventListener('click', () => {
      document.querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
      category = c;
      render(markets);
    });
    box.appendChild(b);
  });

  document.getElementById('search').addEventListener('input', e => {
    search = e.target.value;
    render(markets);
  });

  document.querySelector('.refresh').addEventListener('click', async () => {
    setStatus('טוען נתונים חיים...');
    const raw = await fetchMarkets();
    if (raw && isValidMarkets(raw)) {
      markets = raw.map(normalize);
      setStatus('עודכן חי מ-Polymarket', 'live');
    } else {
      markets = FALLBACK.map(normalize);
      setStatus('מצב אופליין / נתוני דמו', 'saved');
    }
    render(markets);
  });

  (async () => {
    const raw = await fetchMarkets();
    if (raw && isValidMarkets(raw)) {
      markets = raw.map(normalize);
      setStatus('עודכן חי מ-Polymarket', 'live');
    } else {
      markets = FALLBACK.map(normalize);
      setStatus('מצב אופליין / נתוני דמו', 'saved');
    }
    render(markets);
  })();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();