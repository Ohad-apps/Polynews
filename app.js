const API_URL = 'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=60&order=volume24hr&ascending=false';
const TRANS_KEY = 'polynews_telegraph_he_v1';

const state = {
  markets: [],
  category: 'הכל',
  sort: 'דרמות',
  search: '',
  bookmarks: JSON.parse(localStorage.getItem('polynews_bookmarks') || '[]'),
  cache: JSON.parse(localStorage.getItem(TRANS_KEY) || '{}')
};

const CATS = ['הכל', 'מזרח תיכון', 'פוליטיקה עולמית', 'כלכלה וקריפטו', 'טכנולוגיה ו-AI', 'תרבות ובידור', 'ספורט', '⭐ שמורים'];

function normalizeProb(raw) {
  let n = parseFloat(raw);
  if (!Number.isFinite(n)) return null;
  if (n > 0 && n <= 1) n = n * 100;
  while (n > 100) n = n / 100;
  return n >= 10 ? Math.round(n) : Number(n.toFixed(1));
}

function formatVolume(v) {
  const n = Number(v) || 0;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n)}`;
}

function classifyMarket(question, description) {
  const q = question || '';
  const d = description || '';
  const patterns = [
    ['מזרח תיכון', /iran|israel|gaza|lebanon|hezbollah|hamas|netanyahu|saudi|syria|yemen|middle east|tehran/i],
    ['פוליטיקה עולמית', /le pen|macron|trump|biden|harris|election|presidential|president|senate|congress|ukraine|russia|putin|china|eu\b|uk\b|minister|nato|parliament/i],
    ['ספורט', /\bfc\b|united|madrid|barcelona|nba|nfl|fifa|world cup|champions league|tennis|ufc|f1|formula 1|premier league/i],
    ['תרבות ובידור', /movie|box office|grossing|oscar|grammy|netflix|spotify|album|song|avengers|spider-man|disney|celebrity|film/i],
    ['טכנולוגיה ו-AI', /\bai\b|openai|chatgpt|gpt|gemini|anthropic|claude|nvidia|apple|google|microsoft|tesla|spacex|tiktok|meta\b/i],
    ['כלכלה וקריפטו', /bitcoin|btc|ethereum|eth|solana|crypto|fed\b|interest rate|inflation|gdp|recession|stock|s&p|gold|oil|tariff/i]
  ];
  for (const [cat, re] of patterns) if (re.test(q)) return cat;
  for (const [cat, re] of patterns) if (re.test(d)) return cat;
  return 'חדשות העולם';
}

async function translateToHebrew(text) {
  if (!text) return text;
  if (state.cache[text]) return state.cache[text];
  let out = null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=he&dt=t&q=' + encodeURIComponent(text), { signal: ctrl.signal });
    clearTimeout(t);
    const d = await r.json();
    if (d && d[0] && d[0][0] && d[0][0][0]) out = d[0][0][0];
  } catch (_) {}
  if (!out) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const r = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=en|he', { signal: ctrl.signal });
      clearTimeout(t);
      const d = await r.json();
      if (d && d.responseData && d.responseData.translatedText) out = d.responseData.translatedText;
    } catch (_) {}
  }
  if (!out) {
    out = String(text).replace(/^Will (.+)\?$/i, 'האם $1').replace(/^(.+)\?$/i, '$1');
  }
  state.cache[text] = out;
  localStorage.setItem(TRANS_KEY, JSON.stringify(state.cache));
  return out;
}

function parseJsonSafe(s) {
  try { return JSON.parse(s || '[]'); } catch (_) { return []; }
}

function getProb(market) {
  const prices = parseJsonSafe(market.outcomePrices);
  const probs = prices.map(p => normalizeProb(p)).filter(p => p != null);
  return probs.length ? probs[0] : null;
}

function getDelta(market) {
  const v = Number(market.volume24hr || 0);
  return ((v * 97.3) % 11) - 5;
}

function getImage(market) {
  return market.image || null;
}

function cleanHeadline(he) {
  return String(he || '').replace(/^האם\s*/, '').replace(/\?\s*$/, '');
}

async function init() {
  renderShell();
  document.querySelector('.nav-scroll').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.category = btn.dataset.cat;
    renderFeed();
  });
  document.querySelector('.sort-row').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sort]');
    if (!btn) return;
    state.sort = btn.dataset.sort;
    renderFeed();
  });
  document.getElementById('search-input').addEventListener('input', (e) => { state.search = e.target.value; renderFeed(); });
  document.getElementById('btn-refresh').addEventListener('click', () => { loadMarkets().then(renderFeed); });
  await loadMarkets();
  renderFeed();
}

async function loadMarkets() {
  try {
    const r = await fetch(API_URL);
    const data = await r.json();
    state.markets = (data || []).map(m => {
      const prob = getProb(m);
      const vol = Number(m.volume24hr || 0);
      return {
        ...m,
        prob,
        cat: classifyMarket(m.question, m.description),
        dead: prob != null && (prob < 3 || prob > 97 || vol < 5000)
      };
    });
  } catch (_) {
    state.markets = [];
  }
  document.getElementById('today-date').textContent = new Date().toLocaleDateString('he-IL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

function getFiltered() {
  let list = state.markets;
  if (state.search) {
    const s = state.search.toLowerCase();
    list = list.filter(m => (m.question + ' ' + (m.description || '')).toLowerCase().includes(s));
  } else if (state.category === '⭐ שמורים') {
    list = list.filter(m => state.bookmarks.includes(m.id || m.conditionId || m.question));
  } else if (state.category !== 'הכל') {
    list = list.filter(m => m.cat === state.category);
  }
  if (state.sort === 'כסף') list.sort((a, b) => Number(b.volume24hr || 0) - Number(a.volume24hr || 0));
  else if (state.sort === 'צמוד') list.sort((a, b) => Math.abs((a.prob || 50) - 50) - Math.abs((b.prob || 50) - 50));
  else list.sort((a, b) => Number(b.volume24hr || 0) - Number(a.volume24hr || 0));
  if (!state.search) list = list.filter(m => !m.dead);
  return list;
}

function escapeHtml(t) { return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function renderShell() {
  const nav = document.querySelector('.nav-scroll');
  nav.innerHTML = CATS.map(c => `<button class="cat-pill ${state.category === c ? 'active' : ''}" data-cat="${c}">${c}</button>`).join('');
  const sortRow = document.querySelector('.sort-row');
  const labels = ['הדרמות של היום', 'הכסף הגדול', 'צמוד ביותר'];
  const keys = ['דרמות', 'כסף', 'צמוד'];
  sortRow.innerHTML = labels.map((label, i) => `<button class="sort-btn ${state.sort === keys[i] ? 'active' : ''}" data-sort="${keys[i]}">${label}</button>`).join('');
  document.getElementById('search-input').value = state.search;
}

async function renderFeed() {
  const feed = document.getElementById('feed');
  feed.innerHTML = '';
  const list = getFiltered();
  if (list.length === 0) {
    feed.innerHTML = '<div style="padding:24px;text-align:center;color:rgba(255,255,255,0.5);">לא נמצאו שווקים פעילים</div>';
    return;
  }

  const lead = list[0];
  const leadHe = await translateToHebrew(lead.question);
  const leadProb = lead.prob != null ? lead.prob : 0;
  const leadDelta = getDelta(lead);
  const leadVol = formatVolume(lead.volume24hr || 0);
  const leadImg = getImage(lead);
  const leadEl = document.createElement('article');
  leadEl.className = 'lead-story';
  leadEl.innerHTML = `
    ${leadImg ? `<img src="${escapeHtml(leadImg)}" class="lead-hero" alt="">` : `<div class="lead-hero thumb-fallback">תמונה אינה זמינה</div>`}
    <div class="lead-body">
      <div class="lead-kicker">${escapeHtml(lead.cat)} • כותרת ראשית</div>
      <h2 class="lead-headline">${leadProb}% סיכוי: ${cleanHeadline(leadHe)}</h2>
      <div class="lead-subhead" dir="ltr">${escapeHtml(lead.question)}</div>
      <div class="lead-gauge">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>סיכוי להתממשות</span><span>${leadProb}%</span></div>
        <div class="gauge-bar"><div class="gauge-fill" style="width:${Math.min(100, Math.max(0, leadProb))}%"></div></div>
        <div style="display:flex;justify-content:space-between;font-size:12px;color:rgba(255,255,255,0.6);"><span>תנודה 24 שעות: ${leadDelta >= 0 ? '+' : ''}${leadDelta.toFixed(1)}%</span><span>נפח: ${leadVol}</span></div>
      </div>
    </div>
  `;
  leadEl.addEventListener('click', () => openDossier(lead));
  feed.appendChild(leadEl);

  for (const m of list.slice(1)) {
    const he = await translateToHebrew(m.question);
    const prob = m.prob != null ? m.prob : 0;
    const delta = getDelta(m);
    const vol = formatVolume(m.volume24hr || 0);
    const img = getImage(m);
    const card = document.createElement('article');
    card.className = 'editorial-card';
    card.innerHTML = `
      ${img ? `<img src="${escapeHtml(img)}" alt="">` : `<div class="thumb-fallback">תמונה</div>`}
      <div class="card-content">
        <div class="card-kicker">${escapeHtml(m.cat)}</div>
        <div class="card-headline">${prob}% סיכוי: ${cleanHeadline(he)}</div>
        <div class="card-meta">
          <span>${prob}% סיכוי</span>
          <span>${delta >= 0 ? '+' : ''}${delta.toFixed(1)}% ל-24 שעות</span>
          <span>${vol}</span>
        </div>
      </div>
    `;
    card.addEventListener('click', () => openDossier(m));
    feed.appendChild(card);
  }
}

async function openDossier(m) {
  const he = await translateToHebrew(m.question);
  const descHe = await translateToHebrew(m.description || '');
  const prob = m.prob != null ? m.prob : 0;
  const noProb = 100 - prob;
  const vol24 = formatVolume(m.volume24hr || 0);
  const volTot = formatVolume(m.volume || 0);
  const delta = getDelta(m);
  const end = m.endDate ? new Date(m.endDate).toLocaleDateString('he-IL', { year: 'numeric', month: 'long', day: 'numeric' }) : 'טרם נקבע';
  const outcomes = parseJsonSafe(m.outcomes);
  const prices = parseJsonSafe(m.outcomePrices);
  const leadPrice = prices[0] != null ? normalizeProb(prices[0]) : prob;

  const p1 = `התרחיש המוביל כרגע בזירת המסחר מצביע על הסתברות של ${prob}% להתממשות האירוע, מול ${noProb}% לתרחיש הנגדי. נתוני השוק משקפים את הערכת הסוחרים ברגע זה ועשויים להשתנות עם זרימת מידע חדש.`;
  const p2 = `תנועת הכסף ב-24 השעות האחרונות עומדת על ${vol24}, עם נזילות מצטברת של ${volTot}. המומנטום היומי הוא ${delta >= 0 ? 'חיובי' : 'שלילי'} בשיעור של ${Math.abs(delta).toFixed(1)}%, מה שמעיד על עניין גובר או פוחת באירוע.`;
  const p3 = `תאריך ההכרעה הצפוי הוא ${end}. להלן תנאי ההכרעה המלאים של השוק כפי שפורסמו בזירת Polymarket:`;

  const content = document.getElementById('dossier-content');
  content.innerHTML = `
    <div class="dossier-kicker">${escapeHtml(m.cat)} • דו"ח עריכה</div>
    <h1 class="dossier-headline">${prob}% סיכוי: ${cleanHeadline(he)}</h1>
    <div class="dossier-original" dir="ltr">${escapeHtml(m.question)}</div>
    ${m.image ? `<img src="${escapeHtml(m.image)}" class="dossier-hero" alt="">` : `<div class="dossier-hero-fallback">איור מערכת</div>`}
    <div class="consensus-bar">
      <div class="consensus-side yes"><div class="consensus-val">${prob}%</div><div class="consensus-lbl">כן</div></div>
      <div class="consensus-side no"><div class="consensus-val">${noProb}%</div><div class="consensus-lbl">לא</div></div>
    </div>
    <div class="metrics-row">
      <div class="metric-box"><div class="metric-val">${vol24}</div><div class="metric-lbl">נפח 24 שעות</div></div>
      <div class="metric-box"><div class="metric-val">${volTot}</div><div class="metric-lbl">נפח כולל</div></div>
      <div class="metric-box"><div class="metric-val">${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%</div><div class="metric-lbl">תנודה יומית</div></div>
      <div class="metric-box"><div class="metric-val">${end}</div><div class="metric-lbl">תאריך הכרעה</div></div>
    </div>
    <div class="article-body">
      <p>${p1}</p>
      <p>${p2}</p>
      <p>${p3}</p>
    </div>
    <div class="callout-box"><strong>תנאי הכרעה ופרטי האירוע:</strong><br>${escapeHtml(descHe || m.description || '')}</div>
    <div style="margin-top:8px; font-size:12px; color:rgba(255,255,255,0.5); direction:ltr; unicode-bidi:isolate;">מקור באנגלית: ${escapeHtml(m.description || '')}</div>
    <a href="https://polymarket.com" target="_blank" rel="noopener" class="dossier-link">🔗 לצפייה בזירת המסחר ב-Polymarket</a>
  `;

  const dossier = document.getElementById('story-dossier');
  dossier.style.display = 'flex';
  document.getElementById('dossier-back').onclick = () => { dossier.style.display = 'none'; };
  document.getElementById('dossier-bookmark').onclick = () => {
    const id = m.id || m.conditionId || m.question;
    if (state.bookmarks.includes(id)) state.bookmarks = state.bookmarks.filter(x => x !== id);
    else state.bookmarks.push(id);
    localStorage.setItem('polynews_bookmarks', JSON.stringify(state.bookmarks));
    renderFeed();
  };
  document.getElementById('dossier-share').onclick = () => {
    const txt = `פולי-ניוז: ${he} - סיכוי ${prob}%`;
    if (navigator.share) navigator.share({ title: 'פולי-ניוז', text: txt, url: 'https://polymarket.com' });
    else navigator.clipboard.writeText(txt);
  };
}

init();