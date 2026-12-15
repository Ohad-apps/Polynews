/* ---------- Helper: fetch with CORS fallback ---------- */
async function fetchData(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Network error');
    return await res.json();
  } catch (e) {
    const fallback = 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url);
    const txtRes = await fetch(fallback);
    if (!txtRes.ok) throw new Error('Fallback failed');
    const txt = await txtRes.text();
    return JSON.parse(txt);
  }
}

/* ---------- Translation with caching ---------- */
const TR_CACHE_KEY = 'polynews_tr_cache';
async function translate(en) {
  const cached = localStorage.getItem(TR_CACHE_KEY);
  if (cached) {
    try {
      const obj = JSON.parse(cached);
      if (obj[en]) return obj[en];
    } catch (_) {}
  }
  const api = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(en)}&langpair=en|he`;
  const data = await fetchData(api);
  const he = data.ok ? data.responseData.translatedText : en;
  const cache = JSON.parse(localStorage.getItem(TR_CACHE_KEY) || '{}');
  cache[en] = he;
  localStorage.setItem(TR_CACHE_KEY, JSON.stringify(cache));
  return he;
}

/* ---------- Render ---------- */
async function render() {
  const markets = await fetchData(
    'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=25&order=volume24hr&ascending=false'
  );

  // Hero (top market)
  const hero = markets[0];
  const heTitle = await translate(hero.question);
  const outcomePrices = JSON.parse(hero.outcomePrices);
  const firstOutcomeProb = Number(outcomePrices[0]?.toFixed(2) ?? 0);
  const probText = `${firstOutcomeProb}% סיכוי`;

  // 24h change
  const changePct = Number(hero.oneDayPriceChange?.replace('%', '') ?? 0);
  const changeEl = document.createElement('div');
  changeEl.textContent = `${changePct >= 0 ? '+' : ''}${changePct}% 24h`;
  changeEl.className = changePct >= 0 ? 'positive' : 'negative';

  // Volume
  const vol = Number(hero.volume24hr ?? 0);
  const volEl = document.createElement('div');
  volEl.textContent = `$${vol.toLocaleString()}`;

  // Build hero
  const heroEl = document.getElementById('hero');
  heroEl.innerHTML = `
    <img class="thumbnail" src="${hero.image}" alt="${hero.question}">
    <h1 class="headline">${heTitle}</h1>
    <p class="english">${hero.question}</p>
    <div class="probability">${probText}</div>
    <div class="change"></div>
    <div class="volume"></div>
  `;
  document.querySelector('.hero .change').appendChild(changeEl);
  document.querySelector('.hero .volume').appendChild(volEl);

  // Feed (top 15)
  const feedEl = document.getElementById('feed');
  feedEl.innerHTML = '';
  markets.slice(0, 15).forEach(m => {
    const probs = JSON.parse(m.outcomePrices);
    const firstProb = Number(probs[0]?.toFixed(2) ?? 0);
    const barFill = `${firstProb * 10}%`;

    const li = document.createElement('li');
    li.className = 'card';
    li.innerHTML = `
      <div class="card-title">${m.question}</div>
      <div class="probability-bar"><div class="probability-fill" style="width:${barFill}"></div></div>
      <div class="timestamp">${new Date(m.createdTime).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</div>
    `;
    feedEl.appendChild(li);
  });

  // Refresh button
  document.querySelector('.refresh').addEventListener('click', render);
}

// Initial load
render().catch(err => console.error('Failed to load data', err));