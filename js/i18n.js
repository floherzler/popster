'use strict';
/* English and German texts. Static texts in the page carry data-i18n (text), data-i18n-ph
   (placeholder), data-i18n-aria (aria-label) or data-i18n-title (tooltip) with a key from here;
   scripts use tt(key, values). A value can be a function, for plurals. German uses "du", as among friends. */

const STR = {
  en: {
    tabGame: 'Game', tabPlayer: 'Player', langAria: 'Language',
    signInTitle: 'Sign in', signInHint: 'Then connect the music folder and load the song list you were sent.',
    clientIdLabel: 'Application (client) ID', signIn: 'Sign in with Microsoft',
    library: 'Music library', connectTitle: 'Connect the music folder', shareLabel: 'OneDrive link to the shared music folder',
    connect: 'Connect', connecting: 'Connecting…', change: 'Change', connected: 'Connected',
    listTitle: 'Load the song list', import: 'Load song list file',
    updateList: 'Update list', forOwner: 'for the owner',
    updateHint: "Scan the shared folder after adding music, read the new songs' details, then save the list and send the file to your friends.",
    scan: 'Scan library', details: 'Read song details', pause: 'Pause', export: 'Save song list file',
    retry: 'Try again for the {n} songs without a year',
    gameMode: 'Game mode', lettersLabel: 'Artist letter, as in the folders (e.g. T, or A-F, or # for digits)', any: 'any',
    years: 'Years', yearFrom: 'Year from', yearTo: 'Year to', rangeAria: 'Inside or outside the years',
    inside: 'inside this range', outside: 'outside this range', genreLabel: 'Genre contains',
    players: 'Players', multi: 'Multi', solo: 'Solo', start: 'Start',
    songsPerYear: 'Songs per year', radarTitle: 'Artist letter and year',
    radarHint: "One wedge per letter, the year grows outwards from the centre, and darker means more songs. The orange line is each letter's median year.",
    signedIn: 'Signed in with Microsoft', signOut: 'Sign out',
    playPause: 'Play or pause', yearPh: 'Year', yearGuess: 'Year guess', artistPh: 'Artist', artistGuess: 'Artist guess',
    titlePh: 'Song title', titleGuess: 'Title guess',
    replay: 'Replay', replayTitle: 'Replay from start', reveal: 'Reveal', skip: 'Skip', skipTitle: 'Skip song',
    hideAgain: 'Hide again', nextSong: 'Next song', played: 'Played so far',
    timelineEmpty: 'Revealed songs line up here by year.', quit: 'End session',
    filters: 'Filters', genres: 'Genres', allGenres: 'All genres', unknownGenre: 'Unknown genre', clearFilters: 'Reset filters',
    resumePlayer: 'Tap Play to resume playback.',
    searchPh: 'Artist, song, album or year', searchAria: 'Search songs', playAll: 'Play all', shuffle: 'Shuffle', shuffleAll: 'Shuffle all',
    more: 'Show more', back: 'Songs', seekAria: 'Position in song', prevSong: 'Previous song', upNext: 'Up next',
    lastSong: 'This is the last song in the list.', openPlayer: 'Open the player',
    // library and setup
    libLine: '{n} songs, {d} with a year', libNotRead: ', details not read yet for {n}', libUnreadable: ', {n} could not be read',
    libScanned: ' · scanned {d}', libLoadHint: 'Load the song list file you were sent. It is then kept in this browser.',
    libConnectFirst: 'Connect the music folder first.', libSongs: '{n} songs', libDetailsMissing: ' · details missing',
    libNone: 'no song list', libIgnored: '. Ignored files: ',
    pasteLink: 'Paste the OneDrive share link first.',
    badLink: 'This link does not open a folder for your account. Check that it is the full link and shared with "Anyone with the link".',
    notSongList: 'That file is not a song list.',
    scanning: 'Scanning… {n} songs in {d} folders ({q} folders still queued)',
    scanSaveFail: 'Scan finished, but this browser could not save the song list; it will be gone after reloading.',
    scanFail: 'Scan failed: ', reading: 'Reading song details… {d} of {t}', minLeft: ' · about {m} min left',
    retries: ' · {n} retries', slowDown: ' · OneDrive asked to slow down, waiting',
    detailsSaveFail: 'Could not save the song details in this browser.',
    // sign-in
    enterClientId: 'Enter the client ID first.', signInIncomplete: 'Sign-in did not complete. Please try again.',
    notSignedIn: 'Not signed in.', expired: 'Your session expired. Please sign in again.',
    // game mode and charts
    anyYear: 'any year', fromYear: 'from {y}', untilYear: 'until {y}', sumLetters: 'letters {x}', sumOutside: 'outside ', allSongs: 'all songs',
    matches: v => v.n === 1 ? '1 song matches' : fmt(v.n) + ' songs match',
    matchNote: ' (only songs with details read can match years and genres)',
    statsMatch: '{h} of {d} songs match this game mode', statsAll: '{d} songs with a year', medianYear: ' · median year {y}',
    tipYear: v => v.label + ': ' + fmt(v.n) + (v.all != null ? ' of ' + fmt(v.all) + ' songs' : v.n === 1 ? ' song' : ' songs'),
    tipLetter: v => 'Letter ' + v.L + ' · ' + fmt(v.n) + ' songs\nmedian year ' + v.m,
    tipCell: v => 'Letter ' + v.L + ' · ' + v.y + '\n' + fmt(v.n) + (v.n === 1 ? ' song' : ' songs'),
    // game
    shareOpenFail: 'Could not open the share link: ', noMatch: 'No songs match this game mode.', mystery: 'Mystery song',
    picking: 'Picking a song…', noYearSong: 'Found no song with a year tag after 10 tries.', tapToPlay: 'Tap the record to play',
    yearsOff: v => v.off + (v.off === 1 ? ' year' : ' years') + (v.early ? ' too early' : ' too late'),
    cantPlayGame: 'This song could not be played. Try "Skip".',
    // player
    qHint: 'Type an artist, song, album or year, or shuffle the whole library.',
    qCount: v => v.n === 1 ? '1 song' : fmt(v.n) + ' songs', noResults: 'No songs found.',
    noPlayLink: 'OneDrive gave no play link for this song.', skipping: 'Could not play "{t}", skipping it.',
    cantPlay: 'This song could not be played.',
    surprise: 'Surprise me', surpriseTitle: 'Play a random theme, like one decade, one genre or one letter',
    surpriseIs: 'Surprise: {x} · {n} songs', randomSong: 'Random song',
    thDecade: 'the {d}s', thAgo: '{n} years ago: {y}', thYear: 'only {y}', thLetter: 'artists starting with {L}',
    thDigit: 'artists starting with a digit', thBefore: 'before {y}', thSince: '{y} and later',
    rwKey: '◀◀ Rewind through the years', rwGo: '◀◀ Rewind', rwPause: '❚❚ Pause', rwPlay: '▶ Play {y}',
    rwCount: v => v.n === '1' ? '1 song' : v.n + ' songs', rwHint: 'Turn the wheel to travel', close: 'Close',
  },
  de: {
    tabGame: 'Spiel', tabPlayer: 'Player', langAria: 'Sprache',
    signInTitle: 'Anmelden', signInHint: 'Danach verbindest du den Musikordner und lädst die Songliste, die du bekommen hast.',
    clientIdLabel: 'Anwendungs-ID (Client-ID)', signIn: 'Mit Microsoft anmelden',
    library: 'Musikbibliothek', connectTitle: 'Musikordner verbinden', shareLabel: 'OneDrive-Link zum geteilten Musikordner',
    connect: 'Verbinden', connecting: 'Verbinde…', change: 'Ändern', connected: 'Verbunden',
    listTitle: 'Songliste laden', import: 'Songliste-Datei öffnen',
    updateList: 'Liste aktualisieren', forOwner: 'für den Besitzer',
    updateHint: 'Wenn neue Musik dazukommt: geteilten Ordner scannen, Songdetails lesen, dann die Liste speichern und die Datei an deine Freunde schicken.',
    scan: 'Bibliothek scannen', details: 'Songdetails lesen', pause: 'Pause', export: 'Songliste-Datei speichern',
    retry: 'Nochmal versuchen für {n} Songs ohne Jahr',
    gameMode: 'Spielmodus', lettersLabel: 'Anfangsbuchstabe wie in den Ordnern (z. B. T, A-F oder # für Ziffern)', any: 'beliebig',
    years: 'Jahre', yearFrom: 'Jahr von', yearTo: 'Jahr bis', rangeAria: 'Innerhalb oder außerhalb der Jahre',
    inside: 'innerhalb dieser Jahre', outside: 'außerhalb dieser Jahre', genreLabel: 'Genre enthält',
    players: 'Spieler', multi: 'Multi', solo: 'Solo', start: 'Start',
    songsPerYear: 'Songs pro Jahr', radarTitle: 'Buchstabe und Jahr',
    radarHint: 'Ein Segment pro Buchstabe, das Jahr wächst von der Mitte nach außen, dunkler heißt mehr Songs. Die orange Linie zeigt das mittlere Jahr (Median) je Buchstabe.',
    signedIn: 'Mit Microsoft angemeldet', signOut: 'Abmelden',
    playPause: 'Abspielen oder pausieren', yearPh: 'Jahr', yearGuess: 'Tipp fürs Jahr', artistPh: 'Künstler', artistGuess: 'Tipp für den Künstler',
    titlePh: 'Songtitel', titleGuess: 'Tipp für den Titel',
    replay: 'Nochmal', replayTitle: 'Von vorn abspielen', reveal: 'Auflösen', skip: 'Weiter', skipTitle: 'Song überspringen',
    hideAgain: 'Verbergen', nextSong: 'Nächster Song', played: 'Bisher gespielt',
    timelineEmpty: 'Aufgelöste Songs reihen sich hier nach Jahr auf.', quit: 'Runde beenden',
    filters: 'Filter', genres: 'Genres', allGenres: 'Alle Genres', unknownGenre: 'Ohne Genre', clearFilters: 'Filter zurücksetzen',
    resumePlayer: 'Zum Fortsetzen auf Play tippen.',
    searchPh: 'Künstler, Song, Album oder Jahr', searchAria: 'Songs suchen', playAll: 'Alle abspielen', shuffle: 'Mischen', shuffleAll: 'Alle mischen',
    more: 'Mehr zeigen', back: 'Songs', seekAria: 'Position im Song', prevSong: 'Vorheriger Song', upNext: 'Als Nächstes',
    lastSong: 'Das ist der letzte Song der Liste.', openPlayer: 'Player öffnen',
    libLine: '{n} Songs, {d} mit Jahr', libNotRead: ', Details fehlen noch für {n}', libUnreadable: ', {n} nicht lesbar',
    libScanned: ' · gescannt am {d}', libLoadHint: 'Öffne die Songliste-Datei, die du bekommen hast. Sie bleibt dann in diesem Browser gespeichert.',
    libConnectFirst: 'Verbinde zuerst den Musikordner.', libSongs: '{n} Songs', libDetailsMissing: ' · Details fehlen',
    libNone: 'keine Songliste', libIgnored: '. Ignorierte Dateien: ',
    pasteLink: 'Füge zuerst den OneDrive-Link ein.',
    badLink: 'Dieser Link öffnet für dein Konto keinen Ordner. Prüf, ob es der vollständige Link ist und ob er für „Jeder mit dem Link“ freigegeben ist.',
    notSongList: 'Diese Datei ist keine Songliste.',
    scanning: 'Scanne… {n} Songs in {d} Ordnern (noch {q} Ordner offen)',
    scanSaveFail: 'Scan fertig, aber dieser Browser konnte die Songliste nicht speichern; nach dem Neuladen ist sie weg.',
    scanFail: 'Scan fehlgeschlagen: ', reading: 'Lese Songdetails… {d} von {t}', minLeft: ' · noch etwa {m} Min.',
    retries: ' · {n} Wiederholungen', slowDown: ' · OneDrive bremst, kurze Pause',
    detailsSaveFail: 'Die Songdetails ließen sich in diesem Browser nicht speichern.',
    enterClientId: 'Gib zuerst die Client-ID ein.', signInIncomplete: 'Die Anmeldung wurde nicht abgeschlossen. Bitte versuch es nochmal.',
    notSignedIn: 'Nicht angemeldet.', expired: 'Deine Sitzung ist abgelaufen. Bitte melde dich neu an.',
    anyYear: 'alle Jahre', fromYear: 'ab {y}', untilYear: 'bis {y}', sumLetters: 'Buchstaben {x}', sumOutside: 'außerhalb ', allSongs: 'alle Songs',
    matches: v => v.n === 1 ? '1 Song passt' : fmt(v.n) + ' Songs passen',
    matchNote: ' (Jahr und Genre nur bei Songs mit gelesenen Details)',
    statsMatch: '{h} von {d} Songs passen zu diesem Spielmodus', statsAll: '{d} Songs mit Jahr', medianYear: ' · Median-Jahr {y}',
    tipYear: v => v.label + ': ' + fmt(v.n) + (v.all != null ? ' von ' + fmt(v.all) + ' Songs' : v.n === 1 ? ' Song' : ' Songs'),
    tipLetter: v => 'Buchstabe ' + v.L + ' · ' + fmt(v.n) + ' Songs\nMedian-Jahr ' + v.m,
    tipCell: v => 'Buchstabe ' + v.L + ' · ' + v.y + '\n' + fmt(v.n) + (v.n === 1 ? ' Song' : ' Songs'),
    shareOpenFail: 'Der Freigabelink ließ sich nicht öffnen: ', noMatch: 'Keine Songs passen zu diesem Spielmodus.', mystery: 'Geheimer Song',
    picking: 'Song wird ausgesucht…', noYearSong: 'Nach 10 Versuchen kein Song mit Jahr gefunden.', tapToPlay: 'Tipp auf die Platte zum Abspielen',
    yearsOff: v => v.off + (v.off === 1 ? ' Jahr' : ' Jahre') + (v.early ? ' zu früh' : ' zu spät'),
    cantPlayGame: 'Dieser Song lässt sich nicht abspielen. Versuch „Weiter“.',
    qHint: 'Gib Künstler, Song, Album oder Jahr ein – oder hör die ganze Bibliothek zufällig.',
    qCount: v => v.n === 1 ? '1 Song' : fmt(v.n) + ' Songs', noResults: 'Keine Songs gefunden.',
    noPlayLink: 'OneDrive hat für diesen Song keinen Abspiel-Link geliefert.', skipping: '„{t}“ ließ sich nicht abspielen und wird übersprungen.',
    cantPlay: 'Dieser Song lässt sich nicht abspielen.',
    surprise: 'Überrasch mich', surpriseTitle: 'Ein zufälliges Thema, z. B. ein Jahrzehnt, ein Genre oder ein Buchstabe',
    surpriseIs: 'Überraschung: {x} · {n} Songs', randomSong: 'Zufallssong',
    thDecade: 'die {d}er', thAgo: 'vor {n} Jahren: {y}', thYear: 'nur {y}', thLetter: 'Künstler mit {L}',
    thDigit: 'Künstler mit Ziffer', thBefore: 'vor {y}', thSince: 'ab {y}',
    rwKey: '◀◀ Zeitreise durch die Jahre', rwGo: '◀◀ Zurück', rwPause: '❚❚ Pause', rwPlay: '▶ {y} spielen',
    rwCount: v => v.n === '1' ? '1 Song' : v.n + ' Songs', rwHint: 'Dreh am Rad, um zu reisen', close: 'Schließen',
  },
};

// German if the browser is set to German, until a language is picked by hand.
let lang = store.get('lang') || ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en');
const loc = () => lang === 'de' ? 'de-DE' : 'en-GB';
const fmt = n => Number(n).toLocaleString(loc());

function tt(key, v = {}) {
  const s = STR[lang][key] ?? STR.en[key] ?? key;
  return typeof s === 'function' ? s(v) : s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
}

// Replaces an element's own label text and leaves icons and LEDs inside it alone.
function setLabel(el, s) {
  const node = [...el.childNodes].reverse().find(c => c.nodeType === 3 && c.data.trim());
  if (node) node.data = s;
  else if (!el.children.length) el.textContent = s;
  else el.append(s);
}

function applyStatic() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-i18n]')) setLabel(el, tt(el.dataset.i18n));
  for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = tt(el.dataset.i18nPh);
  for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', tt(el.dataset.i18nAria));
  for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = tt(el.dataset.i18nTitle);
  for (const b of document.querySelectorAll('#langSwitch button')) { b.classList.toggle('on', b.dataset.lang === lang); b.setAttribute('aria-pressed', b.dataset.lang === lang); }
}
