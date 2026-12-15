'use strict';

/* ---------- Screens ---------- */

function render() {
  const signedIn = !!store.get('token');
  show('setup', !signedIn);
  show('clientIdBox', !CLIENT_ID);
  show('game', false);
  const n = lib.tracks.length, dated = lib.tracks.filter(t => validYear(t[2])).length;
  const unread = lib.tracks.filter(t => t.length < 9).length;
  const unreadable = lib.tracks.filter(t => t.length >= 9 && !t[8]).length;
  const noYear = lib.tracks.filter(t => t.length >= 9 && !validYear(t[2])).length;
  show('retry', noYear && !unread && !detailsRunning);
  $('retry').textContent = tt('retry', { n: fmt(noYear) });
  $('export').disabled = !n || detailsRunning;
  // Setup runs in order: folder link first, then the song list; the game unlocks when both are there.
  const linked = !!store.get('shareLink');
  show('linkEdit', !linked || editingLink);
  show('linkDone', linked && !editingLink);
  $('linkShort').textContent = tt('connected') + ' · ' + (store.get('shareLink') || '').replace(/^https?:\/\//, '').slice(0, 26) + '…';
  $('stepLink').classList.toggle('done', linked && !editingLink);
  $('stepList').classList.toggle('locked', !linked);
  $('stepList').classList.toggle('done', !!n);
  $('import').disabled = !linked;
  $('import').classList.toggle('primary', linked && !n);
  show('scanFold', linked);
  show('modeCard', signedIn && linked && !!n);
  syncYearSlider();
  // Once set up, the selector switches between the game's start page and the player.
  const ready = signedIn && linked && !!n, home = !ready || tab === 'game';
  show('tabs', ready);
  $('tabGame').classList.toggle('on', home);
  $('tabPlayer').classList.toggle('on', !home);
  show('library', signedIn && home);
  show('account', signedIn && home);
  show('player', !home && !P.open);
  show('nowPlaying', !home && P.open);
  if (!home && !P.open) { P.results = search($('q').value); P.shown = Math.max(P.shown, PAGE); renderResults(); }
  updateDock();
  // Keep the owner tools open while a scan's details are still being read.
  if (unread || detailsRunning) $('scanFold').open = true;
  $('details').disabled = !n || (!unread && !detailsRunning);
  $('libInfo').textContent = n
    ? tt('libLine', { n: fmt(n), d: fmt(dated) })
      + (unread ? tt('libNotRead', { n: fmt(unread) }) : '')
      + (unreadable ? tt('libUnreadable', { n: fmt(unreadable) }) : '')
      + (lib.scanned ? tt('libScanned', { d: new Date(lib.scanned).toLocaleDateString(loc()) }) : '')
    : linked ? tt('libLoadHint') : tt('libConnectFirst');
  $('libSummary').textContent = n ? tt('libSongs', { n: fmt(n) }) + (unread ? tt('libDetailsMissing') : '') : tt('libNone');
  // The library section opens by itself while there is work to do there; otherwise it remembers its state.
  $('libFold').open = !linked || editingLink || !n || !!unread || detailsRunning || store.get('fold.libFold') === true;
  updateMatches();
  // Show which other file types the scan ignored, so a missing format is easy to spot.
  const other = Object.entries(lib.skipped || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (other.length) $('libInfo').textContent += tt('libIgnored') + other.map(([e, c]) => '.' + e + ' ' + c.toLocaleString(loc())).join(', ');
}

$('signIn').onclick = () => signIn().catch(e => error(e.message));
$('signOut').onclick = signOut;
$('scan').onclick = scan;
$('details').onclick = readDetails;
// Re-reads only songs that have no year yet, e.g. after support for another file type was added.
$('retry').onclick = () => {
  lib.tracks.forEach(t => { if (t.length >= 9 && !validYear(t[2])) t.length = 2; });
  readDetails();
};
['fLetters', 'fFrom', 'fTo', 'fRange', 'fGenre'].forEach(id => { $(id).oninput = updateMatches; if (store.get(id) !== null) $(id).value = store.get(id); });
$('yFrom').oninput = $('yTo').oninput = onYearSlide;
$('export').onclick = exportLib;
$('connect').onclick = connect;
$('shareLink').onkeydown = e => { if (e.key === 'Enter') connect(); };
$('changeLink').onclick = () => { editingLink = true; $('shareLink').value = store.get('shareLink') || ''; render(); $('shareLink').focus(); };
$('import').onclick = () => $('importFile').click();
$('importFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importLib(f); };
$('start').onclick = () => startGame();
$('surprise').onclick = () => startGame(true);
$('skip').onclick = nextSong;
$('next').onclick = nextSong;
$('reveal').onclick = () => reveal(true);
$('unreveal').onclick = () => reveal(false);
// Multi: guesses go on paper cards. Solo: guesses are typed into the app.
const paintPlayWith = () => { $('withCards').classList.toggle('on', !solo); $('withTyping').classList.toggle('on', solo); };
$('withCards').onclick = () => { solo = false; store.set('solo', false); paintPlayWith(); };
$('withTyping').onclick = () => { solo = true; store.set('solo', true); paintPlayWith(); };
paintPlayWith();
// Language: switch all texts at once; the choice is remembered on this device.
for (const b of document.querySelectorAll('#langSwitch button')) b.onclick = () => {
  lang = b.dataset.lang;
  store.set('lang', lang);
  applyStatic();
  const playing = inGame;
  if (!playing) render(); else updateMatches();
  if (P.current) showCurrent();
};
applyStatic();
// In the guess form, Enter moves to the next field and reveals after the last one.
$('guessBox').onsubmit = e => e.preventDefault();
$('guessBox').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const order = ['gYear', 'gArtist', 'gTitle'], i = order.indexOf(e.target.id);
  if (i < order.length - 1) $(order[i + 1]).focus();
  else if (!$('reveal').disabled) { e.target.blur(); reveal(true); }
});
$('gYear').oninput = e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); };
$('restart').onclick = () => { audio.currentTime = 0; audio.play().catch(() => {}); };
$('quit').onclick = () => { inGame = false; audio.pause(); audio.removeAttribute('src'); try { navigator.mediaSession.metadata = null; } catch {} render(); showCurrent(); };
// Remember only folds the user opened or closed, not ones the app opened by itself.
['libFold', 'modeFold', 'radarFold', 'scanFold'].forEach(id => $(id).querySelector('summary').addEventListener('click', () => store.set('fold.' + id, !$(id).open)));
$('modeFold').open = store.get('fold.modeFold') === true;
$('radarFold').open = store.get('fold.radarFold') === true;
$('scanFold').open = store.get('fold.scanFold') === true;

(async function init() {
  $('clientId').value = store.get('clientId') || '';
  $('shareLink').value = store.get('shareLink') || '';
  try { await completeSignIn(); } catch (e) { error(e.message); }
  // A list scanned on this device wins; otherwise use an index.json shipped next to the page.
  try { lib = (await loadLib()) || lib; } catch {}
  if (!lib.tracks.length) {
    try { const r = await fetch('index.json', { cache: 'no-cache' }); if (r.ok) lib = await r.json(); } catch {}
  }
  upgradeLib();
  render();
})();
