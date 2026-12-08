'use strict';
/* Settings, storage, Microsoft sign-in and Graph requests. Loaded first; the other scripts use these. */

// Optional: put the client ID here when hosting the app for friends, so nobody has to type it.
const CLIENT_ID = '9c98a5bd-97c2-45ba-8fd5-9ddb0f1e1d67';

const AUTH = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const SCOPE = 'Files.Read.All offline_access';
// Always the folder address, so /popster/ and /popster/index.html need only one registered redirect URI.
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');
const AUDIO_EXT = /\.(mp3|m4a|aac|flac|ogg|opus|wav)$/i;

const $ = id => document.getElementById(id);
// True while the party game is on screen; the player leaves the shared <audio> element alone then.
let inGame = false;
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const error = text => { $('error').textContent = text || ''; };

// Small settings go in localStorage; it can be unavailable (private mode), so never let it throw.
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('popster.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('popster.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('popster.' + k); } catch {} },
};
const clientId = () => CLIENT_ID || store.get('clientId');

// The song list can be several MB, too big for localStorage, so it lives in IndexedDB.
function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('popster', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const req = fn(open.result.transaction('kv', mode).objectStore('kv'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    };
  });
}
const loadLib = () => idb('readonly', s => s.get('lib'));
const saveLib = lib => idb('readwrite', s => s.put(lib, 'lib'));

/* ---------- Microsoft sign-in: authorization code flow with PKCE, no server needed ---------- */

const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function signIn() {
  if (!CLIENT_ID) {
    const id = $('clientId').value.trim();
    if (!id) return error('Enter the client ID first.');
    store.set('clientId', id);
  }
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorage.setItem('popster.pkce', JSON.stringify({ verifier, state }));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  location.href = AUTH + '/authorize?' + new URLSearchParams({
    client_id: clientId(), response_type: 'code', redirect_uri: REDIRECT, scope: SCOPE,
    code_challenge: challenge, code_challenge_method: 'S256', state,
  });
}

async function requestToken(params) {
  const r = await fetch(AUTH + '/token', { method: 'POST', body: new URLSearchParams({ client_id: clientId(), ...params }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description || j.error || 'Sign-in failed');
  store.set('token', { access: j.access_token, refresh: j.refresh_token, expires: Date.now() + (j.expires_in - 120) * 1000 });
}

// Called on page load: if Microsoft just redirected back with a code, trade it for a token.
async function completeSignIn() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return;
  history.replaceState(null, '', REDIRECT);
  if (q.has('error')) throw new Error(q.get('error_description') || q.get('error'));
  const pkce = JSON.parse(sessionStorage.getItem('popster.pkce') || 'null');
  sessionStorage.removeItem('popster.pkce');
  if (!pkce || pkce.state !== q.get('state')) throw new Error('Sign-in did not complete. Please try again.');
  await requestToken({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, code_verifier: pkce.verifier });
}

async function accessToken() {
  const t = store.get('token');
  if (!t) throw new Error('Not signed in.');
  if (Date.now() < t.expires) return t.access;
  try {
    await requestToken({ grant_type: 'refresh_token', refresh_token: t.refresh, scope: SCOPE });
  } catch {
    signOut();
    throw new Error('Your session expired. Please sign in again.');
  }
  return store.get('token').access;
}

// Microsoft Graph request with retries when OneDrive asks us to slow down.
async function graph(path, headers = {}, body) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(path.startsWith('http') ? path : GRAPH + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + await accessToken(), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body && JSON.stringify(body),
    });
    if ((r.status === 429 || r.status >= 500) && attempt < 5) {
      await new Promise(res => setTimeout(res, (Number(r.headers.get('Retry-After')) || 2 ** attempt) * 1000));
      continue;
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || 'OneDrive request failed (' + r.status + ')');
    return j;
  }
}

function signOut() {
  store.del('token'); store.del('redeemed');
  render();
}
