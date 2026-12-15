'use strict';

/* ---------- Game ---------- */

const audio = $('audio');
let song = null, pool = [], deck = [], played = [];

function songFromPath(path) {
  const parts = path.split('/');
  const title = parts.pop().replace(AUDIO_EXT, '').replace(/^[\d\s.\-_]+(?=\S)/, '');
  return { title, album: parts.pop() || '', artist: parts.pop() || '' };
}

/* Game mode filters. Year filters need the song details; songs without a known year are left out
   once their details have been read. */
function filters() {
  const letters = new Set();
  for (const part of $('fLetters').value.toUpperCase().replace(/\s/g, '').split(',').join('').matchAll(/(.)(?:-(.))?/g)) {
    const a = part[1].charCodeAt(0), b = (part[2] || part[1]).charCodeAt(0);
    for (let c = Math.min(a, b); c <= Math.max(a, b); c++) letters.add(String.fromCharCode(c));
  }
  const from = parseInt($('fFrom').value, 10), to = parseInt($('fTo').value, 10);
  return { letters, from: from || 0, to: to || 9999, years: !!(from || to), outside: $('fRange').value === 'out', genre: $('fGenre').value.trim().toLowerCase() };
}

/* The artist letter is the letter folder the song sits in ("Bowie, David" under B), so it matches how
   the library is sorted. Without letter folders, the first letter of the artist is used. */
function letterOf(t) {
  const top = t[1].split('/')[0];
  if (/^[A-Z]$/i.test(top)) return top.toUpperCase();
  const artist = (t.length >= 9 ? t[3] : songFromPath(t[1]).artist).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  return /[A-Z]/.test(artist[0] || '') ? artist[0] : '#';
}

function matches(t, f) {
  const read = t.length >= 9, year = t[2];
  if (read && !validYear(year)) return false;
  if (f.letters.size && !f.letters.has(letterOf(t))) return false;
  if (f.years) {
    if (!validYear(year)) return false;
    const inside = year >= f.from && year <= f.to;
    if (inside === f.outside) return false;
  }
  if (f.genre && !(t[6] || '').toLowerCase().includes(f.genre)) return false;
  return true;
}

/* Year range: two thumbs on one track. A thumb at either end means "no limit" on that side, so
   very old songs below the track's start still count. The lit part shows which years play. */
function yearBounds() {
  let lo = 9999, hi = 0;
  for (const t of lib.tracks) if (validYear(t[2])) { if (t[2] < lo) lo = t[2]; if (t[2] > hi) hi = t[2]; }
  return hi ? [Math.max(1920, lo), hi] : [1950, 2025];
}
function syncYearSlider() {
  const [lo, hi] = yearBounds();
  for (const id of ['yFrom', 'yTo']) { $(id).min = lo; $(id).max = hi; }
  $('yFrom').value = Math.max(lo, parseInt($('fFrom').value, 10) || lo);
  $('yTo').value = Math.min(hi, parseInt($('fTo').value, 10) || hi);
  $('yearLo').textContent = lo; $('yearHi').textContent = hi;
  paintYears();
}
function paintYears() {
  const lo = +$('yFrom').min, hi = +$('yFrom').max, a = +$('yFrom').value, b = +$('yTo').value, span = hi - lo || 1;
  const box = $('yearDual');
  box.style.setProperty('--a', (a - lo) / span * 100 + '%');
  box.style.setProperty('--b', (b - lo) / span * 100 + '%');
  box.classList.toggle('outside', $('fRange').value === 'out');
  // When both thumbs sit at the top end, the lower one must be on top or it could not be dragged back.
  $('yFrom').style.zIndex = a >= hi - span * .02 ? 2 : '';
  const from = $('fFrom').value, to = $('fTo').value;
  $('yearVal').textContent = !from && !to ? tt('anyYear') : from && to ? (from === to ? from : from + ' – ' + to) : from ? tt('fromYear', { y: from }) : tt('untilYear', { y: to });
}
function onYearSlide(e) {
  const lo = +$('yFrom').min, hi = +$('yFrom').max;
  let a = +$('yFrom').value, b = +$('yTo').value;
  if (a > b) { if (e.target.id === 'yFrom') $('yFrom').value = a = b; else $('yTo').value = b = a; }
  $('fFrom').value = a > lo ? a : '';
  $('fTo').value = b < hi ? b : '';
  paintYears();
  updateMatches();
}

function updateMatches() {
  ['fLetters', 'fFrom', 'fTo', 'fRange', 'fGenre'].forEach(id => store.set(id, $(id).value));
  const f = filters(), n = lib.tracks.filter(t => matches(t, f)).length;
  const unread = lib.tracks.some(t => t.length < 9);
  const mode = [$('fLetters').value.trim() && tt('sumLetters', { x: $('fLetters').value.trim().toUpperCase() }),
    f.years && (f.outside ? tt('sumOutside') : '') + (f.from || '…') + '–' + (f.to < 9999 ? f.to : '…'), f.genre].filter(Boolean);
  $('modeSummary').textContent = mode.length ? mode.join(' · ') : tt('allSongs');
  $('matchInfo').textContent = tt('matches', { n }) + (unread && (f.years || f.genre) ? tt('matchNote') : '');
  $('start').disabled = !n || detailsRunning;
  $('surprise').disabled = detailsRunning || !lib.tracks.some(t => validYear(t[2]));
  paintYears();
  drawStats();
}

/* Surprise me: a random theme that at least SURPRISE_MIN songs with a year fit. It is used for this
   round only; the game mode set above stays as it was. */
const SURPRISE_MIN = 10;
function genreWords(dated) {
  const count = new Map();
  for (const t of dated) for (const g of new Set(String(t[6] || '').split(/[;,/|]+/).map(s => s.trim()).filter(s => s.length > 2))) {
    const e = count.get(g.toLowerCase()) || { name: g, n: 0 };
    e.n++; count.set(g.toLowerCase(), e);
  }
  return [...count.values()].filter(e => e.n >= 30);
}
function surpriseTheme() {
  const dated = lib.tracks.filter(t => validYear(t[2]));
  if (!dated.length) return null;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const decades = [...new Set(dated.map(t => Math.floor(t[2] / 10) * 10))], years = [...new Set(dated.map(t => t[2]))];
  const letters = [...new Set(dated.map(letterOf))], genres = genreWords(dated), now = new Date().getFullYear();
  const f = (o = {}) => ({ letters: new Set(), from: 0, to: 9999, years: false, outside: false, genre: '', ...o });
  const span = (from, to) => ({ years: true, from, to });
  const themes = [
    () => { const d = pick(decades); return [f(span(d, d + 9)), tt('thDecade', { d })]; },
    () => { const n = pick([10, 20, 25, 30, 40, 50]), y = now - n; return [f(span(y, y)), tt('thAgo', { n, y })]; },
    () => { const y = pick(years); return [f(span(y, y)), tt('thYear', { y })]; },
    () => { const L = pick(letters); return [f({ letters: new Set([L]) }), L === '#' ? tt('thDigit') : tt('thLetter', { L })]; },
    () => { const g = pick(genres); return g && [f({ genre: g.name.toLowerCase() }), g.name]; },
    () => { const g = pick(genres), d = pick(decades); return g && [f({ ...span(d, d + 9), genre: g.name.toLowerCase() }), g.name + ' · ' + tt('thDecade', { d })]; },
    () => { const y = pick([1970, 1980, 1990]); return [f(span(0, y - 1)), tt('thBefore', { y })]; },
    () => { const y = pick([2000, 2005, 2010]); return [f(span(y, 9999)), tt('thSince', { y })]; },
  ];
  for (let i = 0; i < 80; i++) {
    const r = pick(themes)();
    if (!r) continue;
    const fit = dated.filter(t => matches(t, r[0]));
    if (fit.length >= SURPRISE_MIN) return { pool: fit, label: r[1] };
  }
  return { pool: dated, label: tt('allSongs') };
}

async function startGame(surprise = false) {
  error('');
  try {
    await ensureShare();
  } catch (e) { return error(tt('shareOpenFail') + e.message); }
  const theme = surprise ? surpriseTheme() : null;
  pool = theme ? theme.pool : lib.tracks.filter(t => matches(t, filters()));
  if (!pool.length) return error(tt('noMatch'));
  $('theme').textContent = theme ? tt('surpriseIs', { x: theme.label, n: fmt(pool.length) }) : '';
  show('theme', !!theme);
  // Songs come from a shuffled deck, so none repeats until every matching song has played.
  deck = [];
  played = [];
  renderTimeline();
  playerStop();
  inGame = true;
  show('guessBox', solo);
  show('unreveal', !solo);
  // The lock screen must not give the answer away.
  try { navigator.mediaSession.metadata = new MediaMetadata({ title: tt('mystery'), artist: 'Popstar' }); } catch {}
  show('library', false); show('stats', false); show('account', false); show('tabs', false); show('dock', false); show('player', false); show('game', true);
  document.body.classList.remove('has-dock');
  nextSong();
}

async function nextSong() {
  audio.pause();
  song = null;
  setCover(null);
  $('disc').classList.remove('revealed');
  $('deck').classList.remove('on'); $('deck').style.setProperty('--p', 0);
  $('bar').style.width = 0;
  show('revealBox', false); show('hiddenBox', true);
  clearGuesses();
  $('reveal').disabled = $('skip').disabled = $('restart').disabled = true;
  $('status').textContent = tt('picking');
  error('');
  try {
    for (let i = 0; i < 10 && !song; i++) {
      if (!deck.length) deck = shuffled(pool);
      const [id, path] = deck.pop();
      // Fetch the item now: play links expire after about an hour, so they are never stored.
      const item = await graph('/drives/' + lib.driveId + '/items/' + id);
      const src = item['@microsoft.graph.downloadUrl'];
      if (!src) continue;
      // OneDrive often leaves its tag fields empty, so read the file's own tags (and cover) as well.
      let tags = item.audio || {};
      tags = { ...tags, ...await readTags(src, item.size, item.name) };
      if (!validYear(tags.year)) continue;
      const fallback = songFromPath(path);
      song = { src, year: tags.year, cover: tags.cover, title: tags.title || fallback.title, artist: tags.artist || tags.albumArtist || fallback.artist, album: tags.album || fallback.album };
    }
    if (!song) throw new Error(tt('noYearSong'));
    audio.src = song.src;
    $('status').textContent = tt('tapToPlay');
    audio.play().catch(() => {});
    $('reveal').disabled = $('restart').disabled = false;
  } catch (e) {
    $('status').textContent = '';
    error(e.message);
  }
  $('skip').disabled = false;
}

function setCover(blob) {
  const img = $('cover');
  if (img.src) URL.revokeObjectURL(img.src);
  img.removeAttribute('src');
  if (blob) img.src = URL.createObjectURL(blob);
  show('cover', false);
}

/* Solo play: guesses are typed in and checked on reveal. Typing is forgiving: capitals, accents,
   punctuation, "The", "feat. …" and bracketed extras like "(Remastered)" are ignored, small typos
   are accepted, and for songs by several artists any one of them counts. */
let solo = store.get('solo') === true;
const simplify = s => norm(s).replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s(feat|ft|featuring)\b.*$/, ' ')
  .replace(/&|\+/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/^the /, '').trim();
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function sameText(guess, answer) {
  const g = simplify(guess), a = simplify(answer);
  if (!g || !a) return false;
  if (g === a) return true;
  if (editDistance(g, a) <= Math.max(1, Math.floor(a.length / 6))) return true;
  // A clear part of a longer title counts ("Spider Man" for "Theme From Spider Man").
  return g.length >= 4 && g.length >= a.length * .45 && (' ' + a + ' ').includes(' ' + g + ' ');
}
function sameArtist(guess, answer) {
  const names = [answer, ...answer.split(/\s*(?:,|&|\/|;|\band\b|\bx\b|\bwith\b|\bvs\.?|\bfeat\.?|\bft\.?|\bfeaturing\b)\s*/i)];
  const m = answer.match(/^([^,]+),\s*([^,]+)$/);              // "Bowie, David" as written in folders
  if (m) names.push(m[2] + ' ' + m[1]);
  return names.some(n => n && sameText(guess, n));
}
function setMark(id, state) {
  $(id).className = 'mark' + (state === true ? ' ok' : state === false ? ' no' : '');
  $(id).textContent = state === true ? '✓' : state === false ? '✗' : '';
}
function judge() {
  const y = parseInt($('gYear').value, 10), artist = $('gArtist').value.trim(), title = $('gTitle').value.trim();
  setMark('mYear', $('gYear').value.trim() ? y === song.year : null);
  setMark('mArtist', artist ? sameArtist(artist, song.artist) : null);
  setMark('mTitle', title ? sameText(title, song.title) : null);
  const off = y && y !== song.year ? Math.abs(y - song.year) : 0;
  $('gNote').textContent = off ? tt('yearsOff', { off, early: y < song.year }) : '';
  for (const id of ['gYear', 'gArtist', 'gTitle']) $(id).disabled = true;
}
function clearGuesses() {
  for (const id of ['gYear', 'gArtist', 'gTitle']) { $(id).value = ''; $(id).disabled = false; }
  for (const id of ['mYear', 'mArtist', 'mTitle']) setMark(id, null);
  $('gNote').textContent = '';
}

function reveal(on) {
  if (solo && on) judge();
  $('rYear').textContent = song.year;
  $('rTitle').textContent = song.title;
  $('rArtist').textContent = song.artist;
  $('rAlbum').textContent = song.album;
  show('revealBox', on); show('hiddenBox', !on);
  show('cover', on && !!song.cover);
  if (song.cover && !$('cover').src) $('cover').src = URL.createObjectURL(song.cover);
  $('disc').classList.toggle('revealed', on && !!song.cover);
  if (on && !played.includes(song)) { played.push(song); renderTimeline(); }
  // Hidden again: take it off the card too, or the answer would show there.
  if (!on && played.includes(song)) { played = played.filter(s => s !== song); renderTimeline(); }
}

function renderTimeline() {
  const list = $('timeline');
  list.textContent = '';
  [...played].sort((a, b) => a.year - b.year).forEach(s => {
    const li = document.createElement('li');
    if (s === played[played.length - 1]) li.className = 'latest';
    const y = document.createElement('span'); y.className = 'y'; y.textContent = s.year;
    const t = document.createElement('span'); t.className = 't'; t.textContent = s.artist + ' – ' + s.title;
    li.append(y, t);
    list.append(li);
  });
  show('timelineEmpty', !played.length);
}

const validYear = y => y >= 1900 && y <= 2100;

// Player controls. The tonearm sits on the record once a song has started and tracks inwards as it plays.
$('disc').onclick = () => { if (audio.src) audio.paused ? audio.play().catch(() => {}) : audio.pause(); };
audio.addEventListener('play', () => {
  if (!inGame) return;
  $('disc').classList.add('spinning'); $('deck').classList.add('on');
  $('discIcon').setAttribute('d', 'M6 5h4v14H6zM14 5h4v14h-4z'); $('status').textContent = '';
});
const gamePaused = () => { $('disc').classList.remove('spinning'); $('discIcon').setAttribute('d', 'M8 5v14l11-7z'); };
audio.addEventListener('pause', () => { if (inGame) gamePaused(); });
audio.addEventListener('ended', () => { if (inGame) { gamePaused(); $('deck').classList.remove('on'); } });
audio.addEventListener('timeupdate', () => {
  if (!inGame) return;
  const p = audio.duration ? audio.currentTime / audio.duration : 0;
  $('bar').style.width = 100 * p + '%';
  $('deck').style.setProperty('--p', p);
});
audio.addEventListener('error', () => { if (inGame && audio.src) error(tt('cantPlayGame')); });
