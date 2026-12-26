'use strict';
/* ---------- Player ----------
   Search the song list and play songs like a normal music player. A queue is the list a song was
   started from (search results, or the whole library shuffled). Play links are fetched per song
   because they expire after about an hour. Shares the <audio> element with the game; while a game
   runs (inGame), the listeners here stay out of the way. */

const P = { queue: [], index: -1, current: null, loaded: false, open: false, results: [], shown: 0, coverUrl: null, errors: 0 };
const PAGE = 100;
let tab = store.get('tab') === 'player' ? 'player' : 'game';
let searchIndex = null, indexedTracks = null, loadToken = 0, seeking = false;

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clock = s => (s = Math.max(0, Math.floor(s || 0)), Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'));

// What to show for a track: its own tags when read, otherwise what the folder names say.
function info(t) {
  const f = songFromPath(t[1]);
  if (t.length < 9) return { ...f, year: '', seconds: 0 };
  return { title: t[4] || f.title, artist: t[3] || f.artist, album: t[5] || f.album, year: validYear(t[2]) ? t[2] : '', seconds: t[7] || 0 };
}

const chosenGenres = new Set();
let genreCounts, filterLanguage, indexedRevision;
const hasYears = () => $('pFrom').value !== $('pFrom').min || $('pTo').value !== $('pTo').max;
const filtering = () => chosenGenres.size || hasYears();
const hasSelection = () => !!($('q').value.trim() || filtering());

function indexGenres(t) {
  const keys = new Set();
  const names = String(t[6] || '').split(/[;,/|]+/).map(s => s.trim()).filter(Boolean);
  for (const name of names.length ? names : ['']) {
    const key = name.toLowerCase();
    if (keys.has(key)) continue;
    keys.add(key);
    const genre = genreCounts.get(key) || { name, count: 0 };
    genre.count++;
    genreCounts.set(key, genre);
  }
  return [...keys];
}

function renderGenres() {
  filterLanguage = lang;
  const list = $('genres');
  list.replaceChildren();
  const entries = [...genreCounts].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]));
  for (const [key, genre] of entries) {
    const label = document.createElement('label'), input = document.createElement('input'), count = document.createElement('span');
    input.type = 'checkbox';
    input.value = key;
    input.checked = chosenGenres.has(key);
    count.textContent = fmt(genre.count);
    label.append(input, genre.name || tt('unknownGenre'), count);
    list.append(label);
  }
}

function paintFilters() {
  const a = $('pFrom'), b = $('pTo'), span = +b.max - +a.min || 1;
  $('pDual').style.setProperty('--a', (a.value - a.min) / span * 100 + '%');
  $('pDual').style.setProperty('--b', (b.value - a.min) / span * 100 + '%');
  a.style.zIndex = a.value === b.max ? 2 : '';
  const years = a.value === b.value ? a.value : a.value + '–' + b.value;
  $('pRange').textContent = hasYears() ? years : tt('anyYear');
  const names = [...chosenGenres].map(k => genreCounts.get(k).name || tt('unknownGenre'));
  $('filterSummary').textContent = [hasYears() && years, names.join(', ') || tt('allGenres')].filter(Boolean).join(' · ');
  $('clearFilters').disabled = !filtering();
}

$('genres').onchange = ({ target }) => {
  if (target.checked) chosenGenres.add(target.value);
  else chosenGenres.delete(target.value);
  refreshSearch();
};
$('pFrom').oninput = $('pTo').oninput = ({ target }) => {
  const a = $('pFrom'), b = $('pTo');
  if (+a.value > +b.value) target.value = target === a ? b.value : a.value;
  paintFilters();
  onSearch();
};
$('clearFilters').onclick = () => {
  chosenGenres.clear();
  $('pFrom').value = $('pFrom').min;
  $('pTo').value = $('pTo').max;
  for (const input of $('genres').querySelectorAll('input')) input.checked = false;
  refreshSearch();
};

function buildIndex() {
  if (indexedTracks === lib.tracks && indexedRevision === tagRevision) {
    if (filterLanguage !== lang) renderGenres();
    return;
  }
  const keep = indexedTracks === lib.tracks && hasYears();
  if (indexedTracks !== lib.tracks) chosenGenres.clear();
  indexedRevision = tagRevision;
  genreCounts = new Map();
  let lo = Infinity, hi = 0;

  indexedTracks = lib.tracks;
  searchIndex = lib.tracks.map(t => {
    const i = info(t);
    if (i.year) { lo = Math.min(lo, i.year); hi = Math.max(hi, i.year); }
    return { t, genres: indexGenres(t), i, artist: norm(i.artist), title: norm(i.title), hay: ' ' + norm([i.artist, i.title, i.album, i.year, t[1].replace(AUDIO_EXT, '')].join(' ')).replace(/[^\p{L}\p{N}]+/gu, ' ') };
  });
  for (const key of chosenGenres) if (!genreCounts.has(key)) chosenGenres.delete(key);
  renderGenres();
  $('pMin').textContent = hi ? lo : '—';
  $('pMax').textContent = hi || '—';
  for (const input of [$('pFrom'), $('pTo')]) {
    input.min = hi ? lo : 0;
    input.max = hi;
    input.disabled = lo >= hi;
    if (!keep) input.value = input.id === 'pFrom' ? input.min : input.max;
  }
}

/* Every word typed must appear somewhere (artist, title, album, year or folder names). Songs whose
   artist or title starts with the query come first, then word-start matches, then the rest. */
function search(q) {
  buildIndex();
  const query = norm(q).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  paintFilters();
  if (!query && !filtering()) return [];
  const years = hasYears(), from = +$('pFrom').value, to = +$('pTo').value;
  const words = query ? query.split(' ') : [];
  const out = [];
  for (const e of searchIndex) {
    if (years && (!e.i.year || e.i.year < from || e.i.year > to)) continue;
    if (chosenGenres.size && !e.genres.some(key => chosenGenres.has(key))) continue;
    let score = 0, ok = true;
    for (const w of words) {
      if (e.hay.includes(' ' + w)) score += 2;
      else if (e.hay.includes(w)) score += 1;
      else { ok = false; break; }
    }
    if (!ok) continue;
    if (e.artist.startsWith(query)) score += 6;
    if (e.title.startsWith(query)) score += 5;
    out.push([score, e]);
  }
  out.sort((a, b) => b[0] - a[0] || a[1].artist.localeCompare(b[1].artist) || (a[1].i.year || 9999) - (b[1].i.year || 9999)
    || norm(a[1].i.album).localeCompare(norm(b[1].i.album)) || a[1].t[1].localeCompare(b[1].t[1]));
  return out.map(x => x[1].t);
}

let searchTimer = 0;
function refreshSearch() {
  clearTimeout(searchTimer);
  searchTimer = 0;
  store.set('q', $('q').value);
  P.results = search($('q').value);
  P.shown = PAGE;
  renderResults();
}
function onSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(refreshSearch, 120);
}
function selection() {
  if (searchTimer) refreshSearch();
  return hasSelection() ? P.results : lib.tracks;
}

function renderResults() {
  const active = hasSelection(), list = $('results');
  list.textContent = '';
  $('qInfo').textContent = !active ? tt('qHint') : P.results.length ? tt('qCount', { n: P.results.length }) : tt('noResults');
  $('playAll').disabled = !P.results.length;
  setLabel($('shuffle'), active ? tt('shuffle') : tt('shuffleAll'));
  $('shuffle').disabled = $('random').disabled = active ? !P.results.length : !lib.tracks.length;
  show('playAll', active);
  const frag = document.createDocumentFragment();
  P.results.slice(0, P.shown).forEach((t, n) => {
    const i = info(t), li = document.createElement('li'), b = document.createElement('button');
    b.className = 'song' + (P.current && P.current.t === t ? ' playing' : '');
    b.dataset.n = n;
    const st = document.createElement('span'); st.className = 'st'; st.textContent = i.title;
    const sm = document.createElement('span'); sm.className = 'sm'; sm.textContent = [i.artist, i.album, i.year].filter(Boolean).join(' · ');
    const sd = document.createElement('span'); sd.className = 'sd'; sd.textContent = i.seconds ? clock(i.seconds) : '';
    b.append(st, sm, sd); li.append(b); frag.append(li);
  });
  list.append(frag);
  show('more', P.results.length > P.shown);
}

const shuffled = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function playList(list, index) {
  if (!list.length) return;
  P.queue = list.slice();
  P.index = index;
  P.errors = 0;
  loadTrack(true);
}

// Keep just one short-lived Graph response in memory. Never refresh credentials
// speculatively or wait for a failed prefetch before trying a normal load.
let upcoming = null, linkTime = 0;
const linkLifetime = 40 * 60 * 1000;
const itemPath = t => '/drives/' + lib.driveId + '/items/' + t[0];
function prepareNext() {
  const t = P.queue[P.index + 1];
  if (inGame || !P.loaded || !t || upcoming || !(store.get('token')?.expires > Date.now() + 60000)) return;
  const entry = upcoming = { t, drive: lib.driveId, time: Date.now() };
  graph(itemPath(t)).then(item => {
    if (item['@microsoft.graph.downloadUrl']) entry.item = item;
  }).catch(() => { /* Normal loading remains available. */ });
}

function playCurrent() {
  if (audio.paused && Date.now() - linkTime >= linkLifetime) {
    return loadTrack(true, audio.ended ? 0 : audio.currentTime);
  }
  const my = loadToken;
  audio.play().catch(e => {
    if (my !== loadToken || inGame || e.name === 'AbortError') return;
    if (e.name === 'NotAllowedError') {
      error(tt('resumePlayer'));
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    } else if (!audio.error) error(tt('cantPlay'));
  });
}

function syncPosition() {
  if (inGame || !P.loaded || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
  try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: audio.currentTime, playbackRate: audio.playbackRate }); } catch {}
}

async function loadTrack(autoplay, at = 0) {
  const t = P.queue[P.index];
  if (!t) return;
  const my = ++loadToken;
  error('');
  audio.pause();
  P.loaded = false;
  setPlayerCover(null);
  P.current = { t, ...info(t) };
  showCurrent();
  try {
    const cached = upcoming;
    upcoming = null;
    let item;
    if (cached?.t === t && cached.drive === lib.driveId && Date.now() - cached.time < linkLifetime) item = cached.item;
    if (!item) {
      await ensureShare();
      if (my !== loadToken) return;
      try {
        item = await graph(itemPath(t));
      } catch (e) {
        // A brief network handover can interrupt the request at a song boundary.
        if (my !== loadToken || !(e instanceof TypeError)) throw e;
        await new Promise(resolve => setTimeout(resolve, 1000));
        if (my !== loadToken) return;
        item = await graph(itemPath(t));
      }
    }
    if (my !== loadToken) return;
    const src = item['@microsoft.graph.downloadUrl'];
    if (!src) throw new Error(tt('noPlayLink'));
    linkTime = item === cached?.item ? cached.time : Date.now();
    audio.src = src;
    if (at) audio.currentTime = at;
    P.loaded = true;
    if (autoplay) playCurrent();
    // The cover comes from the file's own tag, read after playback has started.
    readTags(src, item.size, item.name).then(tags => { if (my === loadToken && tags.cover) { setPlayerCover(tags.cover); updateMediaSession(); } }).catch(() => {});
  } catch (e) {
    if (my === loadToken) {
      error(e.message);
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    }
  }
}

function setPlayerCover(blob) {
  if (P.coverUrl) URL.revokeObjectURL(P.coverUrl);
  P.coverUrl = blob ? URL.createObjectURL(blob) : null;
  for (const id of ['pCover', 'dockCover']) {
    if (P.coverUrl) $(id).src = P.coverUrl; else $(id).removeAttribute('src');
    show(id, !!P.coverUrl);
  }
  $('pDisc').classList.toggle('revealed', !!P.coverUrl);
}

// Title, artist and the "up next" list for the current song, in the dock and on the now-playing screen.
function showCurrent() {
  const c = P.current;
  if (!c) return;
  $('dockTitle').textContent = $('pTitle').textContent = c.title;
  $('dockArtist').textContent = $('pArtist').textContent = c.artist;
  $('pAlbum').textContent = c.album;
  $('pYear').textContent = c.year || '';
  show('pYear', !!c.year);
  $('pDur').textContent = clock(c.seconds);
  $('pTime').textContent = '0:00';
  $('pSeek').value = 0;
  $('dockBar').style.width = 0;
  $('pDeck').style.setProperty('--p', 0);
  $('prev').disabled = false;
  $('pNext').disabled = $('dockNext').disabled = P.index >= P.queue.length - 1;
  document.querySelectorAll('#results .song').forEach(b => b.classList.toggle('playing', P.results[b.dataset.n] === c.t));
  const up = $('upNext');
  up.textContent = '';
  P.queue.slice(P.index + 1, P.index + 11).forEach((t, k) => {
    const i = info(t), li = document.createElement('li');
    li.dataset.k = P.index + 1 + k;
    const y = document.createElement('span'); y.className = 'y'; y.textContent = i.year || '—';
    const s = document.createElement('span'); s.className = 't'; s.textContent = i.artist + ' – ' + i.title;
    li.append(y, s); up.append(li);
  });
  show('upNextEmpty', !up.children.length);
  $('queueInfo').textContent = P.queue.length > 1 ? (P.index + 1).toLocaleString(loc()) + ' / ' + P.queue.length.toLocaleString(loc()) : '';
  updateMediaSession();
  updateDock();
}

function updateDock() {
  const onScreen = id => !$(id).classList.contains('hidden');
  const visible = !!P.current && !inGame && !P.open && (onScreen('library') || onScreen('player'));
  show('dock', visible);
  document.body.classList.toggle('has-dock', visible);
}

function togglePlay() {
  if (!P.current) return;
  if (!P.loaded) return loadTrack(true);
  audio.paused ? playCurrent() : audio.pause();
}
function next() {
  if (P.index < P.queue.length - 1) { P.index++; loadTrack(true); }
}
function prev() {
  if (audio.currentTime > 3 || P.index === 0) { audio.currentTime = 0; if (P.loaded && audio.paused) playCurrent(); return; }
  P.index--; loadTrack(true);
}

// Called when a game starts: the game takes over the audio element.
function playerStop() {
  loadToken++;
  upcoming = null;
  audio.pause();
  P.loaded = false;
  updateDock();
}

function openNowPlaying(on) {
  P.open = on;
  render();
  if (on) window.scrollTo(0, 0);
}

function updateMediaSession() {
  if (!('mediaSession' in navigator) || !P.current || inGame) return;
  const c = P.current;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: c.title, artist: c.artist, album: c.album, artwork: P.coverUrl ? [{ src: P.coverUrl }] : [] });
  } catch {}
}

/* Lock-screen and headphone controls. In a game they only play and pause, and show no song details. */
if ('mediaSession' in navigator) {
  const set = (action, fn) => { try { navigator.mediaSession.setActionHandler(action, fn); } catch {} };
  set('play', () => {
    if (inGame) audio.play().catch(() => {});
    else if (P.current) {
      if (!P.loaded) loadTrack(true);
      else playCurrent();
    }
  });
  set('pause', () => {
    if (!inGame && !P.loaded) loadToken++; // Cancel any pending link request.
    audio.pause();
    navigator.mediaSession.playbackState = 'paused';
  });
  set('nexttrack', () => { if (!inGame) next(); });
  set('previoustrack', () => { if (!inGame) prev(); });
  set('seekto', d => { if (!inGame && P.loaded) audio.currentTime = d.seekTime; });
}

audio.addEventListener('play', () => {
  if (inGame) return;
  $('pDisc').classList.add('spinning'); $('pDeck').classList.add('on'); $('dockDisc').classList.add('spinning');
  $('pPlayIcon').setAttribute('d', 'M6 5h4v14H6zM14 5h4v14h-4z'); $('dockPlayIcon').setAttribute('d', 'M6 5h4v14H6zM14 5h4v14h-4z');
  $('pDiscIcon').setAttribute('d', 'M6 5h4v14H6zM14 5h4v14h-4z');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
});
audio.addEventListener('pause', () => {
  if (inGame) return;
  $('pDisc').classList.remove('spinning'); $('dockDisc').classList.remove('spinning');
  $('pPlayIcon').setAttribute('d', 'M8 5v14l11-7z'); $('dockPlayIcon').setAttribute('d', 'M8 5v14l11-7z');
  $('pDiscIcon').setAttribute('d', 'M8 5v14l11-7z');
  if ('mediaSession' in navigator && !(audio.ended && P.index + 1 < P.queue.length)) navigator.mediaSession.playbackState = 'paused';
  syncPosition();
});
audio.addEventListener('timeupdate', () => {
  if (inGame || !P.loaded) return;
  const d = audio.duration || P.current.seconds || 0, p = d ? audio.currentTime / d : 0;
  if (!seeking) { $('pSeek').value = Math.round(p * 1000); $('pTime').textContent = clock(audio.currentTime); }
  $('pDur').textContent = clock(d);
  $('dockBar').style.width = 100 * p + '%';
  $('pDeck').style.setProperty('--p', p);
});
for (const event of ['loadedmetadata', 'seeked', 'playing']) audio.addEventListener(event, syncPosition);
audio.addEventListener('playing', () => {
  if (inGame || !P.loaded) return;
  if ($('error').textContent === tt('resumePlayer')) error('');
  if (audio.currentTime > 1) P.errors = 0;
  prepareNext();
});
audio.addEventListener('ended', () => {
  if (inGame || !P.loaded || !audio.ended) return;
  P.errors = 0;
  if (P.index < P.queue.length - 1) next();
  else { $('pDeck').classList.remove('on'); }
});
// A play link can expire while paused for long: fetch a fresh one once and continue where it was.
// If the song itself is broken, move on, but stop after a few failures in a row.
audio.addEventListener('error', () => {
  if (inGame || !P.loaded) return;
  P.loaded = false;
  P.errors++;
  if (P.errors === 1) return loadTrack(true, audio.currentTime || 0);
  if (P.errors < 4 && P.index < P.queue.length - 1) { error(tt('skipping', { t: P.current.title })); P.index++; return loadTrack(true); }
  error(tt('cantPlay'));
});


$('q').oninput = onSearch;
$('q').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('results').onclick = e => { const b = e.target.closest('.song'); if (b) playList(P.results, Number(b.dataset.n)); };
$('more').onclick = () => { P.shown += PAGE; renderResults(); };
$('playAll').onclick = () => playList(selection(), 0);
$('shuffle').onclick = () => playList(shuffled(selection()), 0);
$('random').onclick = () => {
  const list = selection();
  if (!list.length) return;
  playList(shuffled(list), 0);
  openNowPlaying(true);
};
$('dockOpen').onclick = () => { tab = 'player'; store.set('tab', tab); openNowPlaying(true); };
$('dockPlay').onclick = togglePlay;
$('dockNext').onclick = next;
$('pBack').onclick = () => openNowPlaying(false);
$('pPlay').onclick = togglePlay;
$('pDisc').onclick = togglePlay;
$('pNext').onclick = next;
$('prev').onclick = prev;
$('pSeek').oninput = () => { seeking = true; $('pTime').textContent = clock($('pSeek').value / 1000 * (audio.duration || P.current.seconds)); };
$('pSeek').onchange = () => { seeking = false; if (P.loaded && audio.duration) audio.currentTime = $('pSeek').value / 1000 * audio.duration; };
$('upNext').onclick = e => { const li = e.target.closest('li'); if (li) { P.index = Number(li.dataset.k); loadTrack(true); } };
for (const id of ['tabGame', 'tabPlayer']) $(id).onclick = () => {
  tab = id === 'tabPlayer' ? 'player' : 'game';
  store.set('tab', tab);
  P.open = false;
  render();
  // Only with a mouse: on a phone the keyboard would pop up over the list.
  if (tab === 'player' && !$('q').value && matchMedia('(pointer: fine)').matches) $('q').focus();
};
$('q').value = store.get('q') || '';
