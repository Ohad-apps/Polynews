/* ---------- Config ---------- */
const POLYMARKET_URL = 'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=50&order=volume24hr&ascending=false';
const PLACEHOLDER_IMG = 'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%22400%22%20height=%22180%22%3E%3Crect%20width=%22100%25%22%20height=%22100%25%22%20fill=%22%23111827%22/%3E%3C/svg%3E';

const FALLBACK = [
  { id: 'f1', slug: 'trump-2026', question: "Will Donald Trump win the 2026 US Presidential Election?", he: "האם דונלד טראמפ ינצח בבחירות לנשיאות ארה״ב ב-2026?", prob: 72, change: 11, volume: 145000000, image: '', createdTime: new Date(Date.now() - 3600000).toISOString() },
  { id: 'f2', slug: 'gaza-ceasefire', question: "Will a Gaza ceasefire deal be reached by end of month?", he: "האם יושג הסכם הפסקת אש בעזה עד סוף החודש?", prob: 35, change: -8, volume: 89000000, image: '', createdTime: new Date(Date.now() - 7200000).toISOString() },
  { id: 'f3', slug: 'btc-150k', question: "Will Bitcoin reach $150,000 by end of 2026?", he: "האם מחיר הביטקוין יגיע ל-150 אלף דולר עד סוף 2026?", prob: 68, change: 5, volume: 210000000, image: '', createdTime: new Date(Date.now() - 10800000).toISOString() },
  { id: 'f4', slug: 'agi-2030', question: "Will general AI (AGI) be developed by 2030?", he: "האם בינה מלאכותית כללית (AGI) תפותח עד 2030?", prob: 42, change: 3, volume: 67000000, image: '', createdTime: new Date(Date.now() - 14400000).toISOString() },
  { id: 'f5', slug: 'fed-cut-2026', question: "Will the Federal Reserve cut interest rates in 2026?", he: "האם הפדרל ריזרב יוריד ריבית ב-2026?", prob: 55, change: -2, volume: 180000000, image: '', createdTime: new Date(Date.now() - 18000000).toISOString() },
  { id: 'f6', slug: 'biden-withdraw', question: "Will Joe Biden withdraw from the 2026 presidential race?", he: "האם ג'ו ביידן יפרוש מהמרוץ לנשיאות ב-2026?", prob: 15, change: -12, volume: 45000000, image: '', createdTime: new Date(Date.now() - 21600000).toISOString() },
  { id: 'f7', slug: 'eth-etf', question: "Will the SEC approve an Ethereum ETF?", he: "האם רשות ניירות ערך בארה״ב תאשר קרן סל לאת'ריום?", prob: 88, change: 2, volume: 95000000, image: '', createdTime: new Date(Date.now() - 25200000).toISOString() },
  { id: 'f8', slug: 'israel-saudi', question: "Will Israel and Saudi Arabia normalize diplomatic relations?", he: "האם ישראל וערב הסעודית יכוננו יחסים דיפלומטיים?", prob: 30, change: 7, volume: 110000000, image: '', createdTime: new Date(Date.now() - 28800000).toISOString() },
  { id: 'f9', slug: 'nvidia-5t', question: "Will NVIDIA reach $5 trillion market cap?", he: "האם שווי השוק של אנבידיה יגיע ל-5 טריליון דולר?", prob: 52, change: 9, volume: 130000000, image: '', createdTime: new Date(Date.now() - 32400000).toISOString() },
  { id: 'f10', slug: 'gold-3000', question: "Will gold price cross $3,000 per ounce?", he: "האם מחיר הזהב יחצה את רף ה-3,000 דולר לאונקייה?", prob: 78, change: 4, volume: 75000000, image: '', createdTime: new Date(Date.now() - 36000000).toISOString() }
];

/* ---------- State ---------- */
let markets = [];
let currentStory = null;
let sort = 'swings';
let category = 'הכל';
let search = '';
let showBookmarks = false;

/* ---------- Utils ---------- */
function esc(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }

function getProb(m) {
  try {
    const p = JSON.parse(m.outcomePrices || '[]');
    let raw = parseFloat(p[0] || 0);
    if (!isNaN(raw)) {
      if (raw <= 1) raw *= 100;
      return Math.min(100, Math.max(0, raw));
    }
  } catch (_) {}
  let v = Number(m.prob || 0);
  if (v <= 1) v *= 100;
  return Math.min(100, Math.max(0, v));
}

function fmtProb(p) {
  const v = Number(p || 0);
  if (v % 1 === 0) return String(Math.round(v));
  return v.toFixed(1);
}

function fmtChange(c) {
  const v = Number(c || 0);
  const sign = v >= 0 ? '+' : '';
  return `<span dir="ltr">${sign}${v.toFixed(1)}%</span>`;
}

function fmtVol(v) {
  const n = Number(v || 0);
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function getChange(m) {
  let v;
  if (m.oneDayPriceChange !== undefined && m.oneDayPriceChange !== null) v = Number(m.oneDayPriceChange);
  else v = Number(m.change || 0);
  if (Math.abs(v) <= 1) v *= 100;
  return v;
}

function getVol(m) { return Number(m.volume24hr || m.volume || 0); }

function isBoring(m) {
  const p = getProb(m);
  const v = getVol(m);
  return p < 3 || p > 97 || v < 5000;
}

function normalize(m) {
  return {
    id: m.id || m.slug || String(Math.random()),
    slug: m.slug || '',
    question: m.question || '',
    he: m.he || m.question || '',
    image: m.image || '',
    description: m.description || '',
    endDate: m.endDate || '',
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

/* ---------- Translation ---------- */
const HE_CACHE = JSON.parse(localStorage.getItem('polynews_he_v2') || '{}');
function saveHeCache() { try { localStorage.setItem('polynews_he_v2', JSON.stringify(HE_CACHE)); } catch (_) {} }
function phraseFallback(text) {
  let t = text;
  const ent = { Bitcoin: 'ביטקוין', Ethereum: 'את׳ריום', Trump: 'טראמפ', Biden: 'ביידן', Iran: 'איראן', Israel: 'ישראל', Fed: 'הפד', 'Federal Reserve': 'הפדרל ריזרב', OpenAI: 'אופנאיי', Nvidia: 'אנבידיה', NVIDIA: 'אנבידיה', Gold: 'זהב', SEC: 'ה-SEC', ETF: 'קרן סל', AGI: 'AGI', AI: 'בינה מלאכותית', Gaza: 'עזה', 'Saudi Arabia': 'ערב הסעודית', ceasefire: 'הפסקת אש' };
  Object.entries(ent).forEach(([en, he]) => { t = t.replace(new RegExp(en, 'gi'), he); });
  t = t.replace(/Will (.+) happen by (.+)\?/i, 'האם $1 יקרה עד $2?');
  t = t.replace(/Will (.+) be (.+) by (.+)\?/i, 'האם $1 יהיה $2 עד $3?');
  t = t.replace(/Will (.+) (.+)\?/i, 'האם $1 $2?');
  return t;
}
async function translateToHebrew(text) {
  if (!text) return text;
  if (HE_CACHE[text]) return HE_CACHE[text];
  let he = '';
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=he&dt=t&q=' + encodeURIComponent(text), { signal: ctrl.signal });
    clearTimeout(t);
    if (res.ok) {
      const data = await res.json();
      he = data[0].map(x => x[0]).join('');
    }
  } catch (_) {}
  if (!he) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=en|he', { signal: ctrl.signal });
      clearTimeout(t);
      if (res.ok) {
        const data = await res.json();
        he = data.responseData?.translatedText || '';
      }
    } catch (_) {}
  }
  if (!he) he = phraseFallback(text);
  HE_CACHE[text] = he;
  saveHeCache();
  return he;
}
async function mapConcurrent(arr, fn, limit) {
  const results = [];
  const executing = [];
  for (const item of arr) {
    const p = Promise.resolve().then(() => fn(item));
    results.push(p);
    if (executing.length >= limit) await Promise.race(executing);
    executing.push(p.then(() => executing.splice(executing.indexOf(p), 1)));
  }
  return Promise.all(results);
}
async function enrichMarkets(list) {
  await mapConcurrent(list, async (m) => { m.he = await translateToHebrew(m.question); }, 3);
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
  return Array.isArray(arr) && arr.length > 0 && arr.every(m => m && typeof m.question === 'string');
}

/* ---------- Render ---------- */
function fmtTime(iso) { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
function fmtEndDate(m) {
  const d = m.endDate ? new Date(m.endDate) : new Date(m.createdTime);
  return d.toLocaleDateString('he-IL', { year: 'numeric', month: 'long', day: 'numeric' });
}
function renderHero(m) {
  const prob = fmtProb(getProb(m));
  const change = getChange(m);
  const vol = getVol(m);
  const he = esc(m.he || m.question);
  const q = esc(m.question);
  const img = m.image ? `<img class="thumbnail" src="${esc(m.image)}" alt="${he}" loading="lazy">` : '';
  document.getElementById('hero').innerHTML = `
    <div class="img-wrap">${img}</div>
    <h1 class="headline">${he}</h1>
    <p class="english ltr">${q}</p>
    <div class="probability"><span class="prob-pill ${change >= 0 ? 'up' : 'down'}">${prob}% סיכוי</span></div>
    <div class="change ${change >= 0 ? 'positive' : 'negative'}">${fmtChange(change)} 24h</div>
    <div class="volume">${fmtVol(vol)}</div>
  `;
}
function renderCard(m) {
  const prob = fmtProb(getProb(m));
  const change = getChange(m);
  const vol = getVol(m);
  const he = esc(m.he || m.question);
  const q = esc(m.question);
  const img = m.image ? `<img class="card-thumb" src="${esc(m.image)}" alt="${he}" loading="lazy">` : `<div class="card-thumb" style="background:#374151"></div>`;
  const badges = [];
  if (Math.abs(change) >= 10) badges.push('⚡ תנודה חדה');
  if (vol >= 100000000) badges.push('💎 נפח עתק');
  if (Math.abs(getProb(m) - 50) <= 5) badges.push('🎯 קרב צמוד');
  const li = document.createElement('li');
  li.className = 'news-card';
  li.innerHTML = `
    <div class="card-thumb-wrap">${img}</div>
    <div class="card-body">
      <div class="card-title">${he}</div>
      <div class="english ltr">${q}</div>
      <div class="meta">
        <span class="prob-pill ${change >= 0 ? 'up' : 'down'}">${prob}% סיכוי</span>
        <span class="change ${change >= 0 ? 'positive' : 'negative'}">${fmtChange(change)}</span>
        <span class="volume">${fmtVol(vol)}</span>
      </div>
      <div class="badges">${badges.join(' ')}</div>
      <div class="timestamp">${fmtTime(m.createdTime)}</div>
    </div>
  `;
  li.onclick = () => openStory(m);
  document.getElementById('feed').appendChild(li);
}
function renderTicker(all) {
  const top = [...all]
    .map(m => ({ m, ch: getChange(m) }))
    .sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch))
    .slice(0, 5);
  const track = document.getElementById('ticker-track');
  track.textContent = '';
  top.forEach(({ m, ch }, i) => {
    if (i) track.append(document.createTextNode('  |  '));
    const sign = ch >= 0 ? '+' : '';
    const label = ch >= 0 ? '🔴 זינוק של' : '📉 צניחה של';
    track.append(document.createTextNode(`${label} ${sign}${Math.abs(ch).toFixed(1)}% בסיכוי ל-`));
    const s = document.createElement('span');
    s.dir = 'ltr';
    s.textContent = esc(m.he || m.question);
    track.append(s);
  });
}
function render(list) {
  let data = [...list];
  if (showBookmarks) {
    const b = getBookmarks();
    data = data.filter(m => b.has(m.id));
  }
  if (!search) data = data.filter(m => !isBoring(m));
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
  data.slice(1).forEach(renderCard);
  renderTicker(list);
  renderBookmarkPill();
}

/* ---------- Bookmarks ---------- */
function getBookmarks() { return new Set(JSON.parse(localStorage.getItem('polynews_bookmarks') || '[]')); }
function toggleBookmark(id) {
  const b = getBookmarks();
  if (b.has(id)) b.delete(id); else b.add(id);
  localStorage.setItem('polynews_bookmarks', JSON.stringify([...b]));
  render(markets);
  if (currentStory) openStory(currentStory);
}
function renderBookmarkPill() {
  const box = document.getElementById('bookmark-chips');
  box.innerHTML = '';
  const b = getBookmarks();
  if (!b.size) return;
  const btn = document.createElement('button');
  btn.className = 'chip' + (showBookmarks ? ' active' : '');
  btn.textContent = `⭐ שמורים (${b.size})`;
  btn.onclick = () => { showBookmarks = !showBookmarks; btn.classList.toggle('active', showBookmarks); render(markets); };
  box.appendChild(btn);
}

/* ---------- Story View ---------- */
function generateAnalysis(m) {
  const prob = Math.round(getProb(m));
  const change = getChange(m);
  const sign = change >= 0 ? '+' : '';
  return `שוק החיזוי עוקב אחר האירוע "${esc(m.question)}". נכון לעכשיו, הסיכוי ל"כן" עומד על ${prob}% ול"לא" על ${100 - prob}%, המשקף את קונצנזוס הסוחרים לגבי סבירות התרחשות האירוע. ב-24 השעות האחרונות נרשמה ${sign}${Math.abs(change).toFixed(1)}% בשינוי הסיכוי, המעיד על ${change >= 0 ? 'גידול באמון' : 'ירידה באמון'} בקרב המשתתפים.`;
}
function openStory(m) {
  currentStory = m;
  const el = document.getElementById('story-view');
  const prob = fmtProb(getProb(m));
  const change = getChange(m);
  const vol = getVol(m);
  const cat = categoryFromQuestion(m);
  const saved = getBookmarks().has(m.id);
  let descHebrew = true;

  const imgHtml = m.image ? `<img src="${esc(m.image)}" alt="">` : '';
  document.getElementById('story-hero').innerHTML = imgHtml ? `<div class="story-hero-img">${imgHtml}</div>` : `<div class="story-hero-grad"></div>`;
  document.getElementById('story-meta').innerHTML = `<span class="story-category">${esc(cat)}</span><span class="story-status ${change >= 0 ? 'up' : 'down'}">${change >= 0 ? 'תנודה חדה' : 'פעיל עכשיו'}</span>`;
  document.getElementById('story-headline').textContent = m.he || m.question;
  document.getElementById('story-english').innerHTML = `<span dir="ltr">${esc(m.question)}</span>`;
  document.getElementById('story-analysis').textContent = generateAnalysis(m);
  const descEl = document.getElementById('story-description');
  const toggleBtn = document.getElementById('story-toggle-desc');
  descEl.innerHTML = `<p>${esc(m.description || 'אין פרטי הכרעה זמינים לאירוע זה.')}</p>`;
  toggleBtn.textContent = m.description ? 'הצג במקור (אנגלית)' : '';
  toggleBtn.style.display = m.description ? 'inline-block' : 'none';
  toggleBtn.onclick = () => {
    descHebrew = !descHebrew;
    descEl.innerHTML = descHebrew ? `<p>${esc(m.description || 'אין פרטי הכרעה זמינים לאירוע זה.')}</p>` : `<p dir="ltr">${esc(m.description || '')}</p>`;
    toggleBtn.textContent = descHebrew ? 'הצג במקור (אנגלית)' : 'הצג בעברית';
  };
  document.getElementById('story-odds').innerHTML = `
    <div class="odd yes"><div class="label">כן</div><div class="value">${prob}%</div></div>
    <div class="odd no"><div class="label">לא</div><div class="value">${100 - Math.round(getProb(m))}%</div></div>
  `;
  document.getElementById('story-metrics').innerHTML = `
    <div class="story-metric"><div class="label">נפח 24 שעות</div><div class="value" dir="ltr">${fmtVol(vol)}</div></div>
    <div class="story-metric"><div class="label">נפח מסחר כולל</div><div class="value" dir="ltr">$--</div></div>
    <div class="story-metric"><div class="label">שינוי ב-24 שעות</div><div class="value" dir="ltr">${change >= 0 ? '+' : ''}${change.toFixed(1)}%</div></div>
    <div class="story-metric"><div class="label">תאריך יעד</div><div class="value">${fmtEndDate(m)}</div></div>
  `;
  const bBtn = document.getElementById('story-bookmark');
  bBtn.textContent = saved ? '⭐ הוסף למעקב' : '⭐ שמור למעקב';
  bBtn.className = 'story-btn story-bookmark' + (saved ? ' saved' : '');
  bBtn.onclick = () => { toggleBookmark(m.id); };
  document.getElementById('story-open').href = `https://polymarket.com/event/${m.slug}`;
  el.classList.add('open');
}
function closeStory() {
  document.getElementById('story-view').classList.remove('open');
  currentStory = null;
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
      await enrichMarkets(markets);
      setStatus('עודכן חי מ-Polymarket', 'live');
    } else {
      markets = FALLBACK.map(normalize);
      setStatus('מצב אופליין / נתוני דמו', 'saved');
    }
    render(markets);
  });

  document.getElementById('story-view').querySelector('.story-back').addEventListener('click', closeStory);
  document.getElementById('story-view').querySelector('.story-share').addEventListener('click', () => {
    if (navigator.share) navigator.share({ title: 'פולי-ניוז', text: currentStory?.question, url: location.href });
    else { navigator.clipboard.writeText(location.href).then(() => setStatus('הועתק ללוח', '')); }
  });

  (async () => {
    const raw = await fetchMarkets();
    if (raw && isValidMarkets(raw)) {
      markets = raw.map(normalize);
      await enrichMarkets(markets);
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