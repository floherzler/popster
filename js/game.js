'use strict';

/* ---------- Game ---------- */

const audio = $('audio');
let song = null, pool = [], played = [];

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
  $('yearVal').textContent = !from && !to ? 'any year' : from && to ? (from === to ? from : from + ' – ' + to) : from ? 'from ' + from : 'until ' + to;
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
  const mode = [$('fLetters').value.trim() && 'letters ' + $('fLetters').value.trim().toUpperCase(),
    f.years && (f.outside ? 'outside ' : '') + (f.from || '…') + '–' + (f.to < 9999 ? f.to : '…'), f.genre].filter(Boolean);
  $('modeSummary').textContent = mode.length ? mode.join(' · ') : 'all songs';
  $('matchInfo').textContent = n.toLocaleString() + ' songs match'
    + (unread && (f.years || f.genre) ? ' (only songs with details read can match years and genres)' : '');
  $('start').disabled = !n || detailsRunning;
  paintYears();
  drawStats();
}

async function startGame() {
  error('');
  try {
    await ensureShare();
  } catch (e) { return error('Could not open the share link: ' + e.message); }
  pool = lib.tracks.filter(t => matches(t, filters()));
  if (!pool.length) return error('No songs match this game mode.');
  played = [];
  renderTimeline();
  playerStop();
  inGame = true;
  // The lock screen must not give the answer away.
  try { navigator.mediaSession.metadata = new MediaMetadata({ title: 'Mystery song', artist: 'Popstar' }); } catch {}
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
  $('reveal').disabled = $('skip').disabled = $('restart').disabled = true;
  $('status').textContent = 'Picking a song…';
  error('');
  try {
    for (let i = 0; i < 10 && !song; i++) {
      const [id, path] = pool[Math.floor(Math.random() * pool.length)];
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
    if (!song) throw new Error('Found no song with a year tag after 10 tries.');
    audio.src = song.src;
    $('status').textContent = 'Tap the record to play';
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

function reveal(on) {
  $('rYear').textContent = song.year;
  $('rTitle').textContent = song.title;
  $('rArtist').textContent = song.artist;
  $('rAlbum').textContent = song.album;
  show('revealBox', on); show('hiddenBox', !on);
  show('cover', on && !!song.cover);
  if (song.cover && !$('cover').src) $('cover').src = URL.createObjectURL(song.cover);
  $('disc').classList.toggle('revealed', on && !!song.cover);
  if (on && !played.includes(song)) { played.push(song); renderTimeline(); }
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
audio.addEventListener('error', () => { if (inGame && audio.src) error('This song could not be played. Try "Skip song".'); });
