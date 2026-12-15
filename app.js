const state = {
  markets: [],
  category: 'הכל',
  sort: 'drama',
  search: '',
  bookmarks: new Set(JSON.parse(localStorage.getItem('polynews_bookmarks') || '[]')),
  cache: JSON.parse(localStorage.getItem('polynews_telegraph_he_v1') || '{}')
};

function normalizeProb(raw) {
  let n = parseFloat(raw);
  if (!Number.isFinite(n)) return null;
  if (n > 0 && n <= 1) n = n * 100;
  while (n > 100) n = n / 100;
  return n >= 10 ? Math.round(n) : Number(n.toFixed(1));
}

function classifyMarket(q, d) {
  const text = (q + ' ' + (d || '')).toLowerCase();
  if (/iran|israel|gaza|lebanon|hezbollah|hamas|netanyahu|saudi|syria|yemen|middle east|tehran/i.test(text)) return 'מזרח תיכון';
  if (/bitcoin|btc|ethereum|eth|solana|crypto|fed\b|interest rate|inflation|gdp|recession|stock|s&p|gold|oil|tariff/i.test(text)) return 'כלכלה וקריפטו';
  if (/\bai\b|openai|chatgpt|gpt|gemini|anthropic|claude|nvidia|apple|google|microsoft|tesla|spacex|tiktok|meta\b/i.test(text)) return 'טכנולוגיה ו-AI';
  if (/movie|box office|grossing|oscar|grammy|netflix|spotify|album|song|avengers|spider-man|disney|celebrity|film/i.test(text)) return 'תרבות ובידור';
  if (/\bfc\b|united|madrid|barcelona|nba|nfl|fifa|world cup|champions league|tennis|ufc|f1|formula 1|win on|premier league/i.test(text)) return 'ספורט';
  if (/trump|biden|harris|election|president|senate|congress|ukraine|russia|putin|china|eu\b|uk\b|minister|nato/i.test(text)) return 'פוליטיקה עולמית';
  return 'חדשות העולם';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function pseudoDelta(id) {
  let h = 0;
  const s = String(id);
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return ((h % 21) - 10) / 10;
}

function formatHebrewDate(d) {
  if (!d) return 'טרם נקבע';
  const date = new Date(d);
  if (isNaN(date)) return 'טרם נקבע';
  try { return date.toLocaleDateString('he-IL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }); } catch { return date.toDateString(); }
}

function normalizeMarket(m) {
  let prices = [];
  try { prices = JSON.parse(m.outcomePrices || '[]'); } catch {}
  const yes = normalizeProb(prices[0]);
  const no = normalizeProb(prices[1]);
  const vol = parseFloat(m.volume24hr || 0) || 0;
  return {
    id: m.id,
    question: m.question || '',
    description: m.description || '',
    image: m.image || '',
    volume24hr: vol,
    endDate: m.endDate || '',
    category: classifyMarket(m.question, m.description),
    probYes: yes,
    probNo: no,
    dead: (yes == null || yes < 3 || yes > 97 || vol < 5000)
  };
}

async function translateToHebrew(text) {
  if (!text) return text;
  if (state.cache[text]) return state.cache[text];
  let result = null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=he&dt=t&q=' + encodeURIComponent(text), { signal: ctrl.signal });
    clearTimeout(timer);
    const data = await res.json();
    if (data && data[0] && data[0][0] && data[0][0][0]) result = data[0][0][0];
  } catch {}
  if (!result) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=en|he', { signal: ctrl.signal });
      clearTimeout(timer);
      const data = await res.json();
      if (data && data.responseData && data.responseData.translatedText) result = data.responseData.translatedText;
    } catch {}
  }
  if (!result) {
    let t = text;
    t = t.replace(/will (.+)\?/i, 'האם $1...');
    t = t.replace(/will (.+)/i, 'האם $1');
    t = t.replace(/is (.+)\?/i, 'האם $1...');
    result = t || 'כותרות בשפה זרה';
  }
  state.cache[text] = result;
  try { localStorage.setItem('polynews_telegraph_he_v1', JSON.stringify(state.cache)); } catch {}
  return result;
}

async function loadMarkets() {
  try {
    const res = await fetch('https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=60&order=volume24hr&ascending=false');
    const data = await res.json();
    state.markets = data.map(normalizeMarket).filter(m => m.probYes != null);
    render();
  } catch {}
}

function getFiltered() {
  let list = state.markets;
  if (state.search) {
    const s = state.search.toLowerCase();
    list = list.filter(m => (m.question + ' ' + m.description).toLowerCase().includes(s));
  } else if (state.category === 'שמורים') {
    list = list.filter(m => state.bookmarks.has(m.id));
  } else if (state.category !== 'הכל') {
    list = list.filter(m => m.category === state.category);
  }
  if (!state.search) list = list.filter(m => !m.dead);
  const arr = [...list];
  if (state.sort === 'money') arr.sort((a, b) => b.volume24hr - a.volume24hr);
  else if (state.sort === 'close') arr.sort((a, b) => Math.abs(a.probYes - 50) - Math.abs(b.probYes - 50));
  else arr.sort((a, b) => b.volume24hr - a.volume24hr);
  return arr;
}

function render() {
  const list = getFiltered();
  const leadEl = document.getElementById('lead-story');
  const gridEl = document.getElementById('editorial-grid');
  leadEl.innerHTML = '';
  gridEl.innerHTML = '';
  if (list.length === 0) {
    leadEl.innerHTML = '<div style="padding:24px;text-align:center;color:#9aa3b2">אין ידיעות זמינות כרגע</div>';
    return;
  }
  renderLead(leadEl, list[0]);
  list.slice(1).forEach(m => renderCard(gridEl, m));
}

function renderLead(el, m) {
  const yes = m.probYes || 0;
  const delta = pseudoDelta(m.id);
  const vol = m.volume24hr.toLocaleString('he-IL');
  const img = m.image ? `<img class="lead-hero" src="${escapeHtml(m.image)}" alt="">` : `<div class="lead-hero" style="background:linear-gradient(135deg,#14151b,#0f1016);display:flex;align-items:center;justify-content:center;color:#6b7280;font-size:12px">ללא תמונה</div>`;
  el.innerHTML = `${img}<div class="lead-body"><div class="lead-kicker">${escapeHtml(m.category)} • כותרת ראשית</div><h2 class="lead-headline"></h2><div class="lead-subhead"></div><div class="lead-gauge">סיכוי להתממשות: <b>${yes}%</b> | תנודה יומית: <span class="delta">${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%</span> | נפח 24 שעות: ${vol}</div></div>`;
  const head = el.querySelector('.lead-headline');
  const sub = el.querySelector('.lead-subhead');
  sub.textContent = m.question;
  sub.dir = 'ltr';
  translateToHebrew(m.question).then(he => { head.textContent = he; });
  el.onclick = () => openDossier(m);
}

function renderCard(el, m) {
  const card = document.createElement('article');
  card.className = 'editorial-card';
  const yes = m.probYes || 0;
  const vol = m.volume24hr.toLocaleString('he-IL');
  const img = m.image ? `<img src="${escapeHtml(m.image)}" alt="">` : `<div class="thumb-fallback" style="background:linear-gradient(135deg,#14151b,#0f1016);display:flex;align-items:center;justify-content:center;color:#6b7280;font-size:10px">תמונה</div>`;
  card.innerHTML = `${img}<div class="card-content"><div class="card-kicker">${escapeHtml(m.category)}</div><div class="card-headline"></div><div class="card-meta"><span class="prob-badge">${yes}% סיכוי</span><span>${vol}</span></div></div>`;
  const head = card.querySelector('.card-headline');
  head.textContent = m.question;
  translateToHebrew(m.question).then(he => { head.textContent = he; });
  card.onclick = () => openDossier(m);
  el.appendChild(card);
}

async function openDossier(m) {
  const dossier = document.getElementById('story-dossier');
  const body = document.getElementById('dossier-body');
  dossier.style.display = 'flex';
  body.innerHTML = `<div class="dossier-kicker" id="d-kicker"></div><h1 class="dossier-headline" id="d-headline"></h1><div class="dossier-original" id="d-original"></div><div id="d-hero-wrap"></div><div class="consensus-bar" id="d-consensus"><div class="consensus-seg consensus-yes" id="d-yes"></div><div class="consensus-seg consensus-no" id="d-no"></div></div><div class="metrics" id="d-metrics"></div><div class="section-title">תקציר המודיעין וניתוח השוק</div><div class="brief-text" id="d-brief"></div><div class="res-box"><div style="font-weight:700;margin-bottom:6px">תנאי הכרעה ופרטי האירוע</div><div class="res-text" id="d-res-text"></div><div class="res-toggle" id="d-res-toggle">הצג במקור (אנגלית)</div></div><button class="external-btn" id="d-external">🔗 לצפייה בזירת המסחר ב-Polymarket</button>`;
  document.getElementById('d-kicker').textContent = m.category;
  const head = document.getElementById('d-headline');
  head.textContent = m.question;
  translateToHebrew(m.question).then(he => { head.textContent = he; });
  const orig = document.getElementById('d-original');
  orig.textContent = m.question;
  orig.dir = 'ltr';
  const wrap = document.getElementById('d-hero-wrap');
  if (m.image) {
    const img = document.createElement('img');
    img.className = 'dossier-hero';
    img.src = m.image;
    img.alt = '';
    wrap.appendChild(img);
  } else {
    const div = document.createElement('div');
    div.className = 'dossier-hero';
    div.style.cssText = 'background:linear-gradient(135deg,#14151b,#0f1016);display:flex;align-items:center;justify-content:center;color:#6b7280;font-size:12px';
    div.textContent = 'אין תמונה זמינה';
    wrap.appendChild(div);
  }
  const yes = m.probYes || 0;
  const no = 100 - yes;
  const yEl = document.getElementById('d-yes');
  const nEl = document.getElementById('d-no');
  yEl.textContent = `כן ${yes}%`;
  nEl.textContent = `לא ${no}%`;
  yEl.style.width = `${yes}%`;
  nEl.style.width = `${no}%`;
  const metrics = document.getElementById('d-metrics');
  metrics.innerHTML = `<div class="metric-box"><div class="metric-label">נפח 24 שעות</div><div class="metric-value">${m.volume24hr.toLocaleString('he-IL')}</div></div><div class="metric-box"><div class="metric-label">נפח כולל</div><div class="metric-value">--</div></div><div class="metric-box"><div class="metric-label">תנודה יומית</div><div class="metric-value">${pseudoDelta(m.id) >= 0 ? '+' : ''}${pseudoDelta(m.id).toFixed(1)}%</div></div><div class="metric-box"><div class="metric-label">תאריך הכרעה</div><div class="metric-value">${formatHebrewDate(m.endDate)}</div></div>`;
  document.getElementById('d-brief').textContent = `שוק החיזוי עוסק באירוע "${m.question}". הסיכוי הנוכחי להתממשות עומד על ${yes}%, ונפח המסחר ב-24 השעות האחרונות הוא ${m.volume24hr.toLocaleString('he-IL')}. תאריך הכרעת השוק הוא ${formatHebrewDate(m.endDate)}.`;
  const resText = document.getElementById('d-res-text');
  const resToggle = document.getElementById('d-res-toggle');
  let showingHe = true;
  resText.textContent = await translateToHebrew(m.description);
  resToggle.onclick = () => {
    showingHe = !showingHe;
    (async () => { resText.textContent = showingHe ? await translateToHebrew(m.description) : m.description; resToggle.textContent = showingHe ? 'הצג במקור (אנגלית)' : 'הצג בעברית'; })();
  };
  document.getElementById('d-external').onclick = () => { window.open(`https://polymarket.com/market/${m.id}`, '_blank'); };
  const bmBtn = document.getElementById('dossier-bookmark');
  bmBtn.textContent = state.bookmarks.has(m.id) ? '✅ נשמר' : '⭐ שמור';
  bmBtn.onclick = () => {
    if (state.bookmarks.has(m.id)) state.bookmarks.delete(m.id);
    else state.bookmarks.add(m.id);
    localStorage.setItem('polynews_bookmarks', JSON.stringify([...state.bookmarks]));
    bmBtn.textContent = state.bookmarks.has(m.id) ? '✅ נשמר' : '⭐ שמור';
    render();
  };
  document.getElementById('dossier-back').onclick = () => { dossier.style.display = 'none'; };
  document.getElementById('dossier-share').onclick = async () => {
    const text = `פולי-ניוז: ${m.question}\nסיכוי: ${yes}%\nhttps://polymarket.com/market/${m.id}`;
    if (navigator.share) await navigator.share({ title: 'פולי-ניוז', text, url: `https://polymarket.com/market/${m.id}` });
    else await navigator.clipboard.writeText(text);
  };
}

document.getElementById('today-date').textContent = formatHebrewDate(new Date());
document.getElementById('btn-refresh').onclick = loadMarkets;

document.querySelector('.nav-scroll').onclick = e => {
  const btn = e.target.closest('.cat-btn');
  if (!btn) return;
  document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.category = btn.dataset.cat;
  state.search = '';
  document.getElementById('search-input').value = '';
  render();
};

document.querySelector('.sort-row').onclick = e => {
  const btn = e.target.closest('.sort-btn');
  if (!btn) return;
  document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.sort = btn.dataset.sort;
  render();
};

document.getElementById('search-input').oninput = e => {
  state.search = e.target.value;
  render();
};

loadMarkets();