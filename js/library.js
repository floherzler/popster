'use strict';

/* ---------- Library ----------
   lib = { driveId, scanned, tracks: [[itemId, path, year, artist, title, album, genre, seconds, ok], ...] }
   "Scan library" lists the folders (8 at a time) and finds the songs. OneDrive does not fill in
   tag data for this share, so "Read song details" then reads each file's own tags and length. "Save song list" exports it as index.json; put that file next to this
   page and other devices can start without scanning. */

let lib = { driveId: null, tracks: [] };

const shareId = link => 'u!' + btoa(unescape(encodeURIComponent(link))).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');

// Opening the share link once with this account ("redeeming" it) grants access to its files.
async function openShare() {
  const link = $('shareLink').value.trim();
  if (!link) throw new Error('Paste the OneDrive share link first.');
  const root = await graph('/shares/' + shareId(link) + '/driveItem?$select=id,parentReference', { Prefer: 'redeemSharingLink' });
  store.set('shareLink', link);
  store.set('redeemed', link);
  return root;
}

async function scan() {
  error('');
  $('scan').disabled = $('start').disabled = $('export').disabled = true;
  const started = Date.now();
  try {
    const root = await openShare();
    const driveId = root.parentReference.driveId;
    const top = root;

    const tracks = [], queue = [{ id: top.id, path: '' }], skipped = {};
    let running = 0, done = 0;
    await new Promise((resolve, reject) => {
      const listFolder = async ({ id, path }) => {
        let url = '/drives/' + driveId + '/items/' + id + '/children?$top=200&$select=id,name,file,folder,audio';
        while (url) {
          const page = await graph(url);
          for (const it of page.value) {
            const p = path ? path + '/' + it.name : it.name;
            if (it.folder) queue.push({ id: it.id, path: p });
            else if (it.file && AUDIO_EXT.test(it.name)) {
              const a = it.audio || {};
              tracks.push([it.id, p, a.year || 0, a.artist || a.albumArtist || '', a.title || '']);
            } else if (it.file) {
              const ext = (it.name.match(/\.([^.]{1,8})$/) || [, '(none)'])[1].toLowerCase();
              skipped[ext] = (skipped[ext] || 0) + 1;
            }
          }
          url = page['@odata.nextLink'];
          pump();
        }
      };
      const pump = () => {
        while (running < 8 && queue.length) {
          running++;
          listFolder(queue.shift()).then(() => {
            running--; done++;
            $('libInfo').textContent = 'Scanning… ' + tracks.length + ' songs in ' + done + ' folders (' + queue.length + ' folders still queued)';
            pump();
          }, reject);
        }
        if (!running && !queue.length) resolve();
      };
      pump();
    });
    lib = { driveId, scanned: new Date().toISOString().slice(0, 10), seconds: Math.round((Date.now() - started) / 1000), skipped, tracks };
    await saveLib(lib).catch(() => error('Scan finished, but this browser could not save the song list; it will be gone after reloading.'));
  } catch (e) {
    error('Scan failed: ' + e.message);
  }
  $('scan').disabled = false;
  render();
}

/* Reads the tags of every MP3 not read yet. Play links come 20 at a time through Graph's
   $batch, then the tags are read straight from the files. Progress is saved every few hundred
   songs, so the job can be paused, or the page reloaded, and picked up later. */
let detailsRunning = false;

/* A track is done once it has 9 fields; the last is 1 if its tags were read, 0 if it failed 5 times.
   Failed reads (usually OneDrive throttling) are put back in the queue after a pause, never saved as
   "no tags". Play links come 20 at a time through Graph's $batch; files are read 6 at a time. */
async function readDetails() {
  if (detailsRunning) { detailsRunning = false; return; }   // the button doubles as "Pause"
  error('');
  detailsRunning = true;
  $('details').textContent = 'Pause';
  $('scan').disabled = $('start').disabled = $('export').disabled = true;
  show('retry', false);
  const queue = lib.tracks.filter(t => t.length < 9), total = queue.length, started = Date.now();
  const ready = [], fails = new Map();
  let done = 0, retries = 0, sinceSave = 0, pauseUntil = 0, fetching = null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const finish = (t, tags, ok) => {
    const fb = songFromPath(t[1]);
    t.splice(2, 7, tags.year || 0, tags.artist || fb.artist, tags.title || fb.title, tags.album || fb.album, tags.genre || '', tags.duration || 0, ok ? 1 : 0);
    done++; sinceSave++;
  };
  const failed = (t, e) => {
    retries++;
    const n = (fails.get(t) || 0) + 1;
    fails.set(t, n);
    if (n >= 5) { console.warn('Giving up on', t[1], e); finish(t, {}, false); }
    else queue.push(t);
    pauseUntil = Math.max(pauseUntil, Date.now() + ((e && e.retryAfter) || 15) * 1000);
  };
  const refill = () => fetching ||= (async () => {
    const chunk = queue.splice(0, 20);
    if (!chunk.length) return;
    try {
      const res = await graph('/$batch', {}, { requests: chunk.map((t, i) => ({ id: String(i), method: 'GET', url: '/drives/' + lib.driveId + '/items/' + t[0] })) });
      for (const r of res.responses) {
        const t = chunk[Number(r.id)], src = r.status === 200 && r.body['@microsoft.graph.downloadUrl'];
        if (src) ready.push({ t, src, size: r.body.size });
        else if (r.status === 404) finish(t, {}, false);      // file was deleted since the scan
        else failed(t, { retryAfter: Number((r.headers || {})['Retry-After']) || 0 });
      }
    } catch (e) {
      chunk.forEach(t => failed(t, e));
    }
  })().finally(() => { fetching = null; });

  const worker = async () => {
    while (detailsRunning) {
      if (Date.now() < pauseUntil) { await sleep(pauseUntil - Date.now()); continue; }
      if (!ready.length) {
        if (!queue.length && !fetching) break;
        await refill();
        continue;
      }
      const { t, src, size } = ready.shift();
      try {
        finish(t, await readTags(src, size, t[1], { cover: false, duration: true, strict: true }), true);
      } catch (e) {
        failed(t, e);
      }
      const rate = done / ((Date.now() - started) / 1000);
      $('libInfo').textContent = 'Reading song details… ' + done.toLocaleString() + ' of ' + total.toLocaleString()
        + (done > 50 ? ' · about ' + Math.ceil((total - done) / rate / 60) + ' min left' : '')
        + (retries ? ' · ' + retries.toLocaleString() + ' retries' : '')
        + (Date.now() < pauseUntil ? ' · OneDrive asked to slow down, waiting' : '');
      if (sinceSave >= 200) { sinceSave = 0; await saveLib(lib).catch(() => {}); }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  // Songs fetched but not read when paused go back to the unread state automatically (still < 9 fields).
  await saveLib(lib).catch(() => error('Could not save the song details in this browser.'));
  detailsRunning = false;
  $('details').textContent = 'Read song details';
  $('scan').disabled = false;
  render();
}

/* Lists saved before the 9th field existed: keep songs whose tags and length were clearly read,
   mark the rest unread so "Read song details" picks them up again. */
// Old taggers store the genre as a number, e.g. "(17)" or "17" for Rock.
const GENRES = 'Blues,Classic Rock,Country,Dance,Disco,Funk,Grunge,Hip-Hop,Jazz,Metal,New Age,Oldies,Other,Pop,R&B,Rap,Reggae,Rock,Techno,Industrial,Alternative,Ska,Death Metal,Pranks,Soundtrack,Euro-Techno,Ambient,Trip-Hop,Vocal,Jazz+Funk,Fusion,Trance,Classical,Instrumental,Acid,House,Game,Sound Clip,Gospel,Noise,Alternative Rock,Bass,Soul,Punk,Space,Meditative,Instrumental Pop,Instrumental Rock,Ethnic,Gothic,Darkwave,Techno-Industrial,Electronic,Pop-Folk,Eurodance,Dream,Southern Rock,Comedy,Cult,Gangsta,Top 40,Christian Rap,Pop/Funk,Jungle,Native American,Cabaret,New Wave,Psychedelic,Rave,Showtunes,Trailer,Lo-Fi,Tribal,Acid Punk,Acid Jazz,Polka,Retro,Musical,Rock & Roll,Hard Rock,Folk,Folk-Rock,National Folk,Swing,Fast Fusion,Bebop,Latin,Revival,Celtic,Bluegrass,Avantgarde,Gothic Rock,Progressive Rock,Psychedelic Rock,Symphonic Rock,Slow Rock,Big Band,Chorus,Easy Listening,Acoustic,Humour,Speech,Chanson,Opera,Chamber Music,Sonata,Symphony,Booty Bass,Primus,Porn Groove,Satire,Slow Jam,Club,Tango,Samba,Folklore,Ballad,Power Ballad,Rhythmic Soul,Freestyle,Duet,Punk Rock,Drum Solo,A Cappella,Euro-House,Dance Hall'.split(',');
const genreName = g => (g || '').replace(/^\(?(\d+)\)?(?=$|[^\d])/, (m, n) => GENRES[n] || m).trim();

function upgradeLib() {
  for (const t of lib.tracks) {
    if (t.length === 9 && /^\(?\d/.test(t[6])) t[6] = genreName(t[6]);
    if (t.length !== 8) continue;
    if ((t[2] || t[6]) && t[7]) t.push(1);
    else t.length = 2;
  }
}

// The saved list also carries the share link, so a friend only needs this one file.
function exportLib() {
  const a = document.createElement('a');
  const out = { ...lib, share: $('shareLink').value.trim() || undefined };
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' }));
  a.download = 'index.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Before playing anything, make sure this account has opened (redeemed) the share once.
async function ensureShare() {
  if (store.get('redeemed') !== store.get('shareLink')) await openShare();
}

// Checks the pasted link by opening it once; only a working link counts as connected.
let editingLink = false;
async function connect() {
  error('');
  $('connect').disabled = true;
  $('connect').textContent = 'Connecting…';
  try {
    await openShare();
    editingLink = false;
  } catch (e) {
    error(/invalid|not found|access|denied|malformed/i.test(e.message)
      ? 'This link does not open a folder for your account. Check that it is the full link and shared with "Anyone with the link".'
      : e.message);
  }
  $('connect').disabled = false;
  $('connect').textContent = 'Connect';
  render();
}

// Loads a song list someone sent you (or one you saved earlier) and keeps it in this browser.
async function importLib(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return error('That file is not a song list.'); }
  if (!data || !data.driveId || !Array.isArray(data.tracks)) return error('That file is not a song list.');
  if (data.share) { $('shareLink').value = data.share; store.set('shareLink', data.share); }
  delete data.share; delete data.folder;
  lib = data;
  upgradeLib();
  try { await saveLib(lib); } catch {}
  error('');
  render();
}
