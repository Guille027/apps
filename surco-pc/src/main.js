// Surco para PC — proceso principal: ventana, biblioteca en carpetas, YouTube, descargas y protocolos de audio.
const { app, BrowserWindow, ipcMain, protocol, shell, dialog, net, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Readable } = require('stream');
const yt = require('./yt');

// solo se guarda la huella del código (no el código en sí)
const CODE_HASH = '18822ed2ce6cbfd5e8805e2874c2b9d6b061ed4b1168653b68e9af4e10b9093c';
const AUDIO = /\.(m4a|mp3|aac|flac|wav|ogg|opus|webm|mp4)$/i;

protocol.registerSchemesAsPrivileged([
  { scheme: 'surcofile', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true, bypassCSP: true } },
  { scheme: 'surcoaudio', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true, bypassCSP: true } },
]);

let win = null;
if (process.env.SURCO_DATA) app.setPath('userData', process.env.SURCO_DATA);   // pruebas
const userDir = () => app.getPath('userData');
const cfgFile = () => path.join(userDir(), 'config.json');
const stateFile = () => path.join(userDir(), 'estado.json');

function readJSON(f, def) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } }
function writeJSON(f, o) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f); }

let cfg = null, state = null;
function config() {
  if (!cfg) cfg = { root: process.env.SURCO_ROOT || path.join(app.getPath('music'), 'Surco'), ok: false, saveMode: 'download', volume: 0.9, ...readJSON(cfgFile(), {}) };
  return cfg;
}
function saveConfig() { writeJSON(cfgFile(), cfg); }
function st() {
  if (!state) state = { refs: {}, cloud: [], meta: {}, order: {}, plays: {}, recent: [], recs: {}, lists: [], ...readJSON(stateFile(), {}) };
  return state;
}
let saveT = null;
function saveState() { clearTimeout(saveT); saveT = setTimeout(() => writeJSON(stateFile(), state), 300); }

const root = () => config().root;
const loose = () => path.join(root(), 'Musica');
const listsDir = () => path.join(root(), 'Listas');
function listDir(name) { return name ? path.join(listsDir(), safe(name)) : loose(); }
function safe(s) { return String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Sin título'; }
function relId(p) { return path.relative(root(), p).split(path.sep).join('/'); }

function splitTitle(name) {
  const base = name.replace(AUDIO, '');
  const d = base.indexOf(' - ');
  return d > 0 ? { artist: base.slice(0, d).trim(), song: base.slice(d + 3).trim() } : { artist: '', song: base.trim() };
}

// ------------------------------------------------------------ biblioteca

function scan() {
  fs.mkdirSync(loose(), { recursive: true });
  fs.mkdirSync(listsDir(), { recursive: true });
  const items = [];
  const S = st();
  function add(file, list) {
    let s; try { s = fs.statSync(file); } catch { return; }
    const id = relId(file);
    const { artist, song } = splitTitle(path.basename(file));
    const m = S.meta[id] || {};
    items.push({ id, path: file, list, song: m.song || song, artist: m.artist || artist, cover: m.cover || null, secs: m.secs || 0, added: m.added || s.mtimeMs, size: s.size, local: true });
  }
  for (const f of fs.readdirSync(loose())) if (AUDIO.test(f)) add(path.join(loose(), f), null);
  for (const d of fs.readdirSync(listsDir(), { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const dir = path.join(listsDir(), d.name);
    for (const f of fs.readdirSync(dir)) if (AUDIO.test(f)) add(path.join(dir, f), d.name);
  }
  for (const c of S.cloud) items.push({ id: c.id, list: c.list || null, song: c.song, artist: c.artist, cover: c.cover, secs: c.secs || 0, added: c.added || 0, video: c.video || null, cloud: true });
  // listas: carpetas + las que tienen canciones guardadas sin descargar o añadidas
  const names = new Set(S.lists);
  for (const d of fs.readdirSync(listsDir(), { withFileTypes: true })) if (d.isDirectory()) names.add(d.name);
  for (const c of S.cloud) if (c.list) names.add(c.list);
  for (const k of Object.keys(S.refs)) names.add(k);
  names.add('Favoritas');
  const byId = new Map(items.map(i => [i.id, i]));
  const lists = [];
  for (const n of names) {
    let ids = items.filter(i => i.list === n).map(i => i.id);
    for (const r of S.refs[n] || []) if (byId.has(r) && !ids.includes(r)) ids.push(r);
    const ord = S.order[n];
    if (ord) ids.sort((a, b) => { const x = ord.indexOf(a), y = ord.indexOf(b); return (x < 0 ? 1e9 : x) - (y < 0 ? 1e9 : y) || 0; });
    lists.push({ name: n, ids, recs: (S.recs[n] || []).length });
  }
  const referenced = new Set(Object.values(S.refs).flat());
  const looseIds = items.filter(i => !i.list && !referenced.has(i.id)).map(i => i.id);
  return { items, lists, loose: looseIds, plays: S.plays, recent: S.recent, recs: S.recs, root: root() };
}

function changed() { if (win) win.webContents.send('lib:changed'); }

// ------------------------------------------------------------ descargas

const jobs = new Map();   // key → {key, title, p, status}
function pushJobs() { if (win) win.webContents.send('dl:jobs', [...jobs.values()]); }

async function startDownload(o) {
  // o: {video?, song, artist, cover, list, cloudId?}
  const key = crypto.randomBytes(6).toString('hex');
  const j = { key, title: (o.artist ? o.artist + ' - ' : '') + o.song, p: 0, status: 'Buscando…' };
  jobs.set(key, j); pushJobs();
  try {
    let video = o.video;
    if (!video) video = await yt.find(o.song, o.artist);
    if (!video) throw new Error('No está en YouTube');
    j.status = 'Descargando…'; pushJobs();
    const dir = listDir(o.list);
    fs.mkdirSync(dir, { recursive: true });
    let base = safe((o.artist ? o.artist + ' - ' : '') + o.song);
    let dest = path.join(dir, base + '.m4a'), n = 2;
    while (fs.existsSync(dest)) dest = path.join(dir, `${base} (${n++}).m4a`);
    let last = 0;
    await yt.download(video, dest, p => { j.p = p; if (Date.now() - last > 300) { last = Date.now(); pushJobs(); } });
    const id = relId(dest);
    const S = st();
    S.meta[id] = { song: o.song, artist: o.artist, cover: o.cover || `https://i.ytimg.com/vi/${video}/hqdefault.jpg`, secs: o.secs || 0, added: Date.now(), video };
    if (o.cloudId) {
      // la guardada sin descargar pasa a ser el archivo (en su lista, en el mismo sitio)
      S.cloud = S.cloud.filter(c => c.id !== o.cloudId);
      for (const k of Object.keys(S.refs)) S.refs[k] = S.refs[k].map(x => x === o.cloudId ? id : x);
      for (const k of Object.keys(S.order)) S.order[k] = S.order[k].map(x => x === o.cloudId ? id : x);
      if (S.plays[o.cloudId]) { S.plays[id] = (S.plays[id] || 0) + S.plays[o.cloudId]; delete S.plays[o.cloudId]; }
    }
    saveState();
    j.status = 'Hecho'; j.p = 1; pushJobs();
    changed();
    setTimeout(() => { jobs.delete(key); pushJobs(); }, 4000);
    return id;
  } catch (e) {
    j.status = 'Error: ' + (e.message || e); pushJobs();
    setTimeout(() => { jobs.delete(key); pushJobs(); }, 9000);
    return null;
  }
}

// ------------------------------------------------------------ protocolos

function fileResponse(file, req) {
  let stat; try { stat = fs.statSync(file); } catch { return new Response('no', { status: 404 }); }
  const type = /\.mp3$/i.test(file) ? 'audio/mpeg' : /\.flac$/i.test(file) ? 'audio/flac' : /\.wav$/i.test(file) ? 'audio/wav' : /\.(ogg|opus)$/i.test(file) ? 'audio/ogg' : /\.webm$/i.test(file) ? 'audio/webm' : /\.jpe?g$/i.test(file) ? 'image/jpeg' : /\.png$/i.test(file) ? 'image/png' : 'audio/mp4';
  const range = req.headers.get('range');
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let a = m && m[1] ? parseInt(m[1], 10) : 0, b = m && m[2] ? parseInt(m[2], 10) : stat.size - 1;
    b = Math.min(b, stat.size - 1);
    if (a > b) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
    return new Response(Readable.toWeb(fs.createReadStream(file, { start: a, end: b })), {
      status: 206, headers: { 'Content-Type': type, 'Content-Length': String(b - a + 1), 'Content-Range': `bytes ${a}-${b}/${stat.size}`, 'Accept-Ranges': 'bytes' },
    });
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)), { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(stat.size), 'Accept-Ranges': 'bytes' } });
}

async function audioResponse(video, req) {
  for (let t = 0; t < 2; t++) {
    const l = await yt.link(video, t > 0);
    const h = { 'User-Agent': l.ua };
    const range = req.headers.get('range');
    h.Range = range || 'bytes=0-';
    const r = await net.fetch(l.url, { headers: h, bypassCustomProtocolHandlers: true });
    if (r.status === 403 && t === 0) continue;
    const out = new Headers();
    for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges']) if (r.headers.get(k)) out.set(k, r.headers.get(k));
    if (!out.get('accept-ranges')) out.set('accept-ranges', 'bytes');
    return new Response(r.body, { status: r.status, headers: out });
  }
  return new Response('no', { status: 502 });
}

// ------------------------------------------------------------ ventana

// en la Raspberry (pantalla táctil, sin escritorio): a pantalla completa y con teclado en pantalla
const KIOSK = process.platform === 'linux' && (process.arch.startsWith('arm') || !!process.env.SURCO_KIOSK);

function createWindow() {
  const isWin = process.platform === 'win32';
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: KIOSK ? 320 : 940, minHeight: KIOSK ? 240 : 620,
    kiosk: KIOSK, fullscreen: KIOSK, frame: !KIOSK,
    backgroundColor: '#0B1E21', title: 'Surco', icon: path.join(__dirname, '..', 'renderer', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: isWin ? { color: '#0B1E21', symbolColor: '#CDE9E3', height: 38 } : false,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { query: KIOSK ? { kiosk: '1' } : {} });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

app.whenReady().then(() => {
  protocol.handle('surcofile', req => {
    const u = new URL(req.url);
    const file = decodeURIComponent(u.pathname.slice(1));
    return fileResponse(file, req);
  });
  protocol.handle('surcoaudio', async req => {
    const u = new URL(req.url);
    const video = u.pathname.split('/').filter(Boolean).pop();
    try { return await audioResponse(video, req); } catch (e) { return new Response(String(e), { status: 502 }); }
  });

  ipcMain.handle('gate:check', () => !!config().ok);
  ipcMain.handle('gate:submit', (_, code) => {
    if (crypto.createHash('sha256').update(String(code || '').trim()).digest('hex') === CODE_HASH) { config().ok = true; saveConfig(); return true; }
    return false;
  });
  ipcMain.handle('cfg:get', () => ({ root: root(), saveMode: config().saveMode, volume: config().volume, version: app.getVersion() }));
  ipcMain.handle('cfg:set', (_, o) => { Object.assign(config(), o); saveConfig(); if (o.root) changed(); return true; });
  ipcMain.handle('cfg:pickRoot', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: root() });
    if (r.canceled || !r.filePaths[0]) return null;
    config().root = r.filePaths[0]; saveConfig(); changed();
    return root();
  });
  ipcMain.handle('shell:open', (_, p) => shell.openPath(p || root()));
  ipcMain.handle('shell:show', (_, p) => shell.showItemInFolder(p));

  ipcMain.handle('lib:get', () => scan());
  ipcMain.handle('list:create', (_, name) => { const n = safe(name); const S = st(); if (!S.lists.includes(n)) S.lists.push(n); fs.mkdirSync(listDir(n), { recursive: true }); saveState(); changed(); return n; });
  ipcMain.handle('list:rename', (_, from, to) => {
    const S = st(); to = safe(to);
    if (fs.existsSync(listDir(from))) fs.renameSync(listDir(from), listDir(to));
    const ren = id => id.startsWith('Listas/' + from + '/') ? 'Listas/' + to + '/' + id.slice(('Listas/' + from + '/').length) : id;
    for (const k of Object.keys(S.meta)) { const n = ren(k); if (n !== k) { S.meta[n] = S.meta[k]; delete S.meta[k]; } }
    for (const k of Object.keys(S.refs)) S.refs[k] = S.refs[k].map(ren);
    for (const k of Object.keys(S.plays)) { const n = ren(k); if (n !== k) { S.plays[n] = S.plays[k]; delete S.plays[k]; } }
    S.recent = S.recent.map(ren);
    for (const c of S.cloud) if (c.list === from) c.list = to;
    for (const m of [S.refs, S.order]) if (m[from]) { m[to] = m[from].map(ren); delete m[from]; }
    if (S.recs[from]) { S.recs[to] = S.recs[from]; delete S.recs[from]; }
    S.lists = S.lists.map(x => x === from ? to : x);
    saveState(); changed(); return to;
  });
  ipcMain.handle('list:delete', (_, name) => {
    const S = st();
    const dir = listDir(name);
    // las canciones descargadas no se borran: pasan a «Sin lista»
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        if (!AUDIO.test(f)) continue;
        let dest = path.join(loose(), f), n = 2;
        while (fs.existsSync(dest)) dest = path.join(loose(), f.replace(AUDIO, ` (${n++})$&`));
        const oldId = relId(path.join(dir, f));
        fs.renameSync(path.join(dir, f), dest);
        const nid = relId(dest);
        if (S.meta[oldId]) { S.meta[nid] = S.meta[oldId]; delete S.meta[oldId]; }
      }
      try { fs.rmSync(dir, { recursive: true }); } catch {}
    }
    S.cloud = S.cloud.filter(c => c.list !== name);
    delete S.refs[name]; delete S.order[name]; delete S.recs[name];
    S.lists = S.lists.filter(x => x !== name);
    saveState(); changed(); return true;
  });
  ipcMain.handle('list:add', (_, name, ids) => {
    const S = st(); S.refs[name] = S.refs[name] || [];
    for (const id of ids) if (!S.refs[name].includes(id)) S.refs[name].push(id);
    if (!S.lists.includes(name) && name !== 'Favoritas') S.lists.push(name);
    saveState(); changed(); return true;
  });
  ipcMain.handle('list:remove', (_, name, id) => {
    const S = st();
    if (S.refs[name] && S.refs[name].includes(id)) S.refs[name] = S.refs[name].filter(x => x !== id);
    else if (id.startsWith('nube:')) S.cloud = S.cloud.filter(c => !(c.id === id && c.list === name));
    else if (id.startsWith('Listas/' + name + '/')) {
      const from = path.join(root(), id);
      let dest = path.join(loose(), path.basename(from)), n = 2;
      while (fs.existsSync(dest)) dest = path.join(loose(), path.basename(from).replace(AUDIO, ` (${n++})$&`));
      try { fs.renameSync(from, dest); const nid = relId(dest); if (S.meta[id]) { S.meta[nid] = S.meta[id]; delete S.meta[id]; } } catch {}
    }
    saveState(); changed(); return true;
  });
  ipcMain.handle('list:order', (_, name, ids) => { st().order[name] = ids; saveState(); return true; });
  ipcMain.handle('song:delete', async (_, id) => {
    const S = st();
    if (id.startsWith('nube:')) S.cloud = S.cloud.filter(c => c.id !== id);
    else { try { await shell.trashItem(path.join(root(), id)); } catch {} delete S.meta[id]; }
    for (const k of Object.keys(S.refs)) S.refs[k] = S.refs[k].filter(x => x !== id);
    saveState(); changed(); return true;
  });
  ipcMain.handle('cloud:add', (_, o, list) => {
    const S = st();
    if (S.cloud.some(c => c.list === list && c.song.toLowerCase() === o.song.toLowerCase() && (c.artist || '').toLowerCase() === (o.artist || '').toLowerCase())) return false;
    S.cloud.push({ id: 'nube:' + crypto.randomBytes(6).toString('hex'), song: o.song, artist: o.artist || '', video: o.video || null, cover: o.cover || null, secs: o.secs || 0, list, added: Date.now() });
    if (list && !S.lists.includes(list) && list !== 'Favoritas') S.lists.push(list);
    saveState(); changed(); return true;
  });
  ipcMain.handle('cloud:setVideo', (_, id, video) => { const c = st().cloud.find(x => x.id === id); if (c) { c.video = video; saveState(); } return true; });
  ipcMain.handle('meta:set', (_, id, m) => { const S = st(); S.meta[id] = { ...(S.meta[id] || {}), ...m }; saveState(); return true; });
  ipcMain.handle('play:log', (_, id) => {
    const S = st(); S.plays[id] = (S.plays[id] || 0) + 1;
    S.recent = [id, ...S.recent.filter(x => x !== id)].slice(0, 60);
    saveState(); return true;
  });
  ipcMain.handle('recs:set', (_, list, recs) => { st().recs[list] = recs; saveState(); return true; });

  // ---------- exportar / importar tus datos (mismo archivo que el iPhone y el Android)
  const nk = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim();
  const skey = (a, s) => nk(a) + '|' + nk(s);
  ipcMain.handle('data:export', async () => {
    const lib = scan(), S = st();
    const by = new Map(lib.items.map(i => [i.id, i]));
    const songs = {}, idToKey = {};
    let n = 0;
    const keyOf = id => {
      if (idToKey[id]) return idToKey[id];
      const it = by.get(id); if (!it) return null;
      const k = 's' + (++n); idToKey[id] = k;
      songs[k] = { song: it.song, artist: it.artist || '', ...(it.video ? { video: it.video } : {}), ...(it.cover ? { cover: it.cover } : {}), ...(it.secs ? { secs: Math.round(it.secs) } : {}) };
      return k;
    };
    const lists = lib.lists.map(l => ({ name: l.name, songs: l.ids.map(keyOf).filter(Boolean) }));
    const t = {};
    for (const [id, c] of Object.entries(S.plays)) { const k = keyOf(id); if (k) t[k] = [c, 0, 0, 0, new Array(24).fill(0), 0]; }
    const out = { surco: 1, from: 'pc', date: new Date().toISOString(), songs, lists, history: { t, x: {}, d: {} } };
    const r = await dialog.showSaveDialog(win, { title: 'Exportar tus datos', defaultPath: path.join(app.getPath('downloads'), `Surco-datos-${new Date().toISOString().slice(0, 10)}.json`), filters: [{ name: 'Datos de Surco', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, JSON.stringify(out));
    return { lists: lists.length, songs: Object.keys(songs).length, file: r.filePath };
  });
  ipcMain.handle('data:import', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Importar datos de Surco', properties: ['openFile'], filters: [{ name: 'Datos de Surco', extensions: ['json'] }, { name: 'Todos', extensions: ['*'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    let o;
    try { o = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); } catch { return { error: 'El archivo no se puede leer' }; }
    if (!o || !(o.surco >= 1)) return { error: 'No es un archivo de datos de Surco' };
    const S = st();
    const lib = scan();
    const mine = new Map(), bySong = new Map();
    for (const it of lib.items) {
      const k = skey(it.artist, it.song), p = mine.get(k);
      if (!p || (p.cloud && !it.cloud)) mine.set(k, it);
      if (!bySong.has(nk(it.song))) bySong.set(nk(it.song), it);
    }
    const songs = o.songs || {};
    let nLists = 0, placed = 0, added = 0;
    for (const l of o.lists || []) {
      const name = safe(l.name || ''); if (!name) continue;
      nLists++;
      if (!S.lists.includes(name) && name !== 'Favoritas') S.lists.push(name);
      const inList = new Set(lib.items.filter(i => i.list === name).map(i => i.id).concat(S.refs[name] || []));
      for (const sk of l.songs || []) {
        const so = songs[sk]; if (!so || !so.song) continue;
        let it = mine.get(skey(so.artist, so.song));
        if (!it && !so.artist) it = bySong.get(nk(so.song));
        if (it) {
          if (inList.has(it.id)) continue;
          (S.refs[name] = S.refs[name] || []).push(it.id); inList.add(it.id); placed++;
        } else {
          if (S.cloud.some(c => c.list === name && nk(c.song) === nk(so.song) && nk(c.artist) === nk(so.artist))) continue;
          const c = { id: 'nube:' + crypto.randomBytes(6).toString('hex'), song: so.song, artist: so.artist || '', video: so.video || null, cover: so.cover || (so.video ? `https://i.ytimg.com/vi/${so.video}/hqdefault.jpg` : null), secs: so.secs || 0, list: name, added: Date.now() };
          S.cloud.push(c); added++;
          mine.set(skey(c.artist, c.song), { ...c, cloud: true });
        }
      }
    }
    // escuchas: se suman a la canción de aquí que se llame igual
    const t = (o.history && o.history.t) || {};
    const recent = [];
    for (const [k, a] of Object.entries(t)) {
      const so = songs[k]; if (!so) continue;
      const it = mine.get(skey(so.artist, so.song)); if (!it) continue;
      S.plays[it.id] = (S.plays[it.id] || 0) + (Array.isArray(a) ? (a[0] || 0) : 0);
      if (Array.isArray(a) && a[1]) recent.push([it.id, a[1]]);
    }
    recent.sort((x, y) => y[1] - x[1]);
    S.recent = [...new Set([...S.recent, ...recent.map(x => x[0])])].slice(0, 60);
    saveState(); changed();
    return { lists: nLists, placed, added };
  });

  ipcMain.handle('dl:start', (_, o) => { startDownload(o); return true; });
  ipcMain.handle('dl:jobs', () => [...jobs.values()]);

  ipcMain.handle('yt:search', async (_, q) => { try { return await yt.search(q); } catch { return []; } });
  ipcMain.handle('yt:find', async (_, title, artist) => { try { return await yt.find(title, artist); } catch { return null; } });
  ipcMain.handle('yt:alt', async (_, q, not) => { try { return await yt.alternative(q, not); } catch { return null; } });
  ipcMain.handle('yt:warm', async (_, video) => { try { await yt.link(video); return true; } catch { return false; } });
  ipcMain.handle('yt:forget', (_, video) => { yt.forget(video); return true; });

  ipcMain.handle('http:json', async (_, url) => {
    try {
      const r = await net.fetch(url, { headers: { 'User-Agent': 'Surco/1.0 (app personal de musica)' } });
      if (r.status !== 200) return null;
      return await r.json();
    } catch { return null; }
  });

  // audio de una canción en un archivo (para los acordes)
  let tmpAudio = { key: null, file: null };
  ipcMain.handle('audio:local', async (e, o) => {
    if (o.path && fs.existsSync(o.path)) return o.path;
    if (!o.video) return null;
    if (tmpAudio.key === o.video && tmpAudio.file && fs.existsSync(tmpAudio.file)) return tmpAudio.file;
    if (tmpAudio.file) { try { fs.unlinkSync(tmpAudio.file); } catch {} }
    const f = path.join(app.getPath('temp'), 'surco-audio-' + o.video + '.m4a');
    try {
      const l = await yt.link(o.video);
      await yt.fetchToFile(l.url, l.ua, f, p => { try { e.sender.send('audio:progress', p); } catch {} });
      tmpAudio = { key: o.video, file: f };
      return f;
    } catch { return null; }
  });

  createWindow();
});

app.on('window-all-closed', () => app.quit());
