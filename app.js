const $ = (s) => document.querySelector(s);
const views = [...document.querySelectorAll('.view')];
const audio = $('#audio');
let queue = [], currentIndex = -1, currentTrack = null;
let localTracks = [], searchTracks = [], deferredInstall = null;
let favorites = readJSON('blakii-favorites', []);
let playlists = readJSON('blakii-playlists', []);
let objectUrl = null;

function readJSON(key, fallback) {
  try { const value = JSON.parse(localStorage.getItem(key) || 'null'); return value ?? fallback; }
  catch { return fallback; }
}
const dbPromise = new Promise((resolve, reject) => {
  const request = indexedDB.open('BlakiiMusicDB', 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
function toast(message) {
  const el = $('#toast');
  el.textContent = message; el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2300);
}
function navigate(name) {
  views.forEach(v => v.classList.toggle('active', v.id === name));
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.go === name));
  if (name === 'library') renderLibrary();
  if (name === 'favorites') renderFavorites();
  if (name === 'playlists') renderPlaylists();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => navigate(b.dataset.go)));
function esc(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function fmt(n) {
  if (!Number.isFinite(n)) return '0:00';
  return `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
}
function saveFavorites() { localStorage.setItem('blakii-favorites', JSON.stringify(favorites)); }
function savePlaylists() { localStorage.setItem('blakii-playlists', JSON.stringify(playlists)); }
function trackKey(t) { return String(t.id); }
function isFav(t) { return favorites.includes(trackKey(t)); }
function toggleFavorite(t) {
  const key = trackKey(t);
  favorites = isFav(t) ? favorites.filter(x => x !== key) : [...favorites, key];
  saveFavorites(); renderLibrary(); renderFavorites(); renderSearch();
  $('#favoriteNow').textContent = currentTrack && isFav(currentTrack) ? '♥' : '♡';
  toast(isFav(t) ? 'Añadido a favoritos' : 'Quitado de favoritos');
}
function trackRow(t, source = 'preview') {
  const liked = isFav(t);
  const artwork = t.artwork ? `<img src="${esc(t.artwork)}" alt="" loading="lazy">` : '♫';
  const sourceLabel = source === 'local' ? 'Archivo local' : (t.album || 'Apple/iTunes preview');
  return `<div class="track-row">
    <div class="track-art">${artwork}</div>
    <div class="track-info"><b>${esc(t.title)}</b><small>${esc(t.artist)} · ${esc(sourceLabel)}</small></div>
    <div class="track-actions">
      <button class="${liked ? 'liked' : ''}" data-fav="${esc(trackKey(t))}" aria-label="Favorito">${liked ? '♥' : '♡'}</button>
      <button data-play="${esc(trackKey(t))}" aria-label="Reproducir" ${t.url || t.blob ? '' : 'disabled'}>▶</button>
    </div>
  </div>`;
}
function attachRowActions(container, items) {
  container.querySelectorAll('[data-fav]').forEach(button => button.addEventListener('click', () => {
    const track = items.find(x => trackKey(x) === button.dataset.fav);
    if (track) toggleFavorite(track);
  }));
  container.querySelectorAll('[data-play]').forEach(button => button.addEventListener('click', () => {
    const track = items.find(x => trackKey(x) === button.dataset.play);
    if (track) playTrack(track, items);
  }));
}
async function getLocalTracks() {
  const db = await dbPromise;
  return new Promise((resolve, reject) => {
    const request = db.transaction('tracks').objectStore('tracks').getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}
async function renderLibrary() {
  try {
    localTracks = await getLocalTracks();
    $('#libraryCount').textContent = `${localTracks.length} ${localTracks.length === 1 ? 'canción' : 'canciones'}`;
    const el = $('#libraryList');
    el.classList.toggle('empty-state', !localTracks.length);
    el.innerHTML = localTracks.length ? localTracks.map(t => trackRow(t, 'local')).join('') : 'Todavía no has añadido canciones.';
    attachRowActions(el, localTracks);
  } catch { toast('No se pudo abrir la biblioteca local'); }
}
async function renderFavorites() {
  const all = [...await getLocalTracks(), ...searchTracks, ...homeTracks];
  const unique = all.filter((t, i, arr) => favorites.includes(trackKey(t)) && arr.findIndex(x => trackKey(x) === trackKey(t)) === i);
  const el = $('#favoriteList');
  el.classList.toggle('empty-state', !unique.length);
  el.innerHTML = unique.length ? unique.map(t => trackRow(t, t.source === 'local' ? 'local' : 'preview')).join('') : 'Aún no tienes favoritos. Usa ♡ en una canción.';
  attachRowActions(el, unique);
}
function renderSearch() {
  const el = $('#searchResults');
  if (!searchTracks.length) { el.innerHTML = ''; return; }
  el.innerHTML = searchTracks.map(t => trackRow(t, 'preview')).join('');
  attachRowActions(el, searchTracks);
}
function normalizeTrack(item) {
  return {
    id: `itunes-${item.trackId}`,
    title: item.trackName || 'Sin título',
    artist: item.artistName || 'Artista desconocido',
    album: item.collectionName || 'Sencillo',
    artwork: (item.artworkUrl100 || '').replace('100x100', '300x300'),
    url: item.previewUrl || '',
    source: 'preview'
  };
}
async function searchApple(term, limit = 25) {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=${limit}&country=US`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('No se pudo consultar el catálogo');
  const data = await response.json();
  return (data.results || []).filter(item => item.previewUrl).map(normalizeTrack);
}
let homeTracks = [];
function uniqueTracks(tracks) {
  const seen = new Set();
  return tracks.filter(track => {
    if (seen.has(track.id)) return false;
    seen.add(track.id); return true;
  });
}
async function loadHomeSection(term, elementId, limit = 6) {
  const element = document.getElementById(elementId);
  try {
    const tracks = await searchApple(term, 20);
    const selected = tracks.slice(0, limit);
    homeTracks = uniqueTracks([...homeTracks, ...selected]);
    element.innerHTML = selected.length ? selected.map(t => trackRow(t, 'preview')).join('') : '<p class="muted status">No hay previews disponibles en esta búsqueda.</p>';
    attachRowActions(element, selected);
  } catch {
    element.innerHTML = '<p class="muted status">No se pudo cargar esta sección. Comprueba tu conexión.</p>';
  }
}
async function loadHome() {
  await Promise.all([
    loadHomeSection('reggaeton', 'reggaetonList', 6),
    loadHomeSection('latin trap', 'trapList', 6),
    loadHomeSection('pop hits', 'popList', 6)
  ]);
}
async function runSearch(query) {
  const term = query.trim();
  if (!term) return;
  navigate('search');
  $('#searchInput').value = term;
  $('#searchStatus').textContent = `Buscando “${term}”…`;
  $('#youtubeSearch').href = `https://www.youtube.com/results?search_query=${encodeURIComponent(term)}`;
  $('#searchResults').innerHTML = '';
  try {
    searchTracks = uniqueTracks(await searchApple(term, 50));
    $('#searchStatus').textContent = searchTracks.length
      ? `${searchTracks.length} resultados con fragmento de audio disponible.`
      : 'No se encontraron previews para esa búsqueda. Prueba con otro término.';
    renderSearch();
  } catch {
    $('#searchStatus').textContent = 'No se pudo conectar con el catálogo. Comprueba tu conexión e inténtalo de nuevo.';
    toast('Error al buscar música');
  }
}
$('#searchForm').addEventListener('submit', event => {
  event.preventDefault();
  runSearch($('#searchInput').value);
});
function getYouTubeId(value) {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') return url.pathname.split('/').filter(Boolean)[0] || '';
    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      if (url.pathname === '/watch') return url.searchParams.get('v') || '';
      const parts = url.pathname.split('/').filter(Boolean);
      if (['embed', 'shorts', 'live'].includes(parts[0])) return parts[1] || '';
    }
  } catch { return ''; }
  return '';
}
$('#youtubeForm').addEventListener('submit', event => {
  event.preventDefault();
  const value = $('#youtubeUrl').value.trim();
  const videoId = getYouTubeId(value);
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    $('#youtubeStatus').textContent = 'Enlace no reconocido. Pega un enlace normal de YouTube, Shorts o youtu.be.';
    toast('Enlace de YouTube no válido');
    return;
  }
  $('#youtubePlayer').src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1`;
  $('#youtubePlayerWrap').hidden = false;
  $('#youtubeStatus').textContent = 'Reproducción mediante el reproductor oficial de YouTube. Si el vídeo no permite inserción, ábrelo en YouTube.';
  $('#youtubePlayerWrap').scrollIntoView({ behavior: 'smooth', block: 'center' });
});
$('#youtubeSearch').addEventListener('click', () => {
  const term = $('#searchInput').value.trim();
  if (term) $('#youtubeSearch').href = `https://www.youtube.com/results?search_query=${encodeURIComponent(term)}`;
});
document.querySelectorAll('[data-query]').forEach(button => button.addEventListener('click', () => runSearch(button.dataset.query)));
$('#fileInput').addEventListener('change', async event => {
  const files = [...event.target.files];
  if (!files.length) return;
  try {
    const db = await dbPromise;
    const tx = db.transaction('tracks', 'readwrite');
    let added = 0;
    for (const file of files) {
      if (!file.type.startsWith('audio/')) continue;
      tx.objectStore('tracks').put({
        id: `local-${crypto.randomUUID()}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        artist: 'Archivo local',
        album: 'Mi dispositivo',
        mime: file.type,
        blob: file,
        source: 'local'
      });
      added++;
    }
    tx.oncomplete = () => { toast(`${added} archivo(s) añadido(s)`); renderLibrary(); };
    tx.onerror = () => toast('No se pudieron guardar los archivos');
  } catch { toast('No se pudo acceder al almacenamiento local'); }
  event.target.value = '';
});
function playTrack(track, list) {
  queue = list;
  currentIndex = list.findIndex(item => trackKey(item) === trackKey(track));
  loadTrack(track);
}
function loadTrack(track) {
  currentTrack = track;
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
  if (track.source === 'local' || track.blob) {
    objectUrl = URL.createObjectURL(track.blob);
    audio.src = objectUrl;
  } else audio.src = track.url;
  $('#nowTitle').textContent = track.title;
  $('#nowArtist').textContent = track.artist;
  $('#playerArt').innerHTML = track.artwork ? `<img src="${esc(track.artwork)}" alt="">` : '♫';
  $('#favoriteNow').textContent = isFav(track) ? '♥' : '♡';
  audio.play().catch(() => toast('Pulsa reproducir para iniciar el audio'));
}
$('#playBtn').addEventListener('click', () => {
  if (!audio.src) { toast('Selecciona una canción primero'); return; }
  if (audio.paused) audio.play().catch(() => toast('No se pudo reproducir este audio'));
  else audio.pause();
});
function moveQueue(step) {
  if (!queue.length) return;
  currentIndex = (currentIndex + step + queue.length) % queue.length;
  loadTrack(queue[currentIndex]);
}
$('#prevBtn').addEventListener('click', () => moveQueue(-1));
$('#nextBtn').addEventListener('click', () => moveQueue(1));
audio.addEventListener('ended', () => moveQueue(1));
audio.addEventListener('play', () => $('#playBtn').textContent = 'Ⅱ');
audio.addEventListener('pause', () => $('#playBtn').textContent = '▶');
audio.addEventListener('timeupdate', () => {
  $('#progress').value = audio.duration ? audio.currentTime / audio.duration * 100 : 0;
  $('#currentTime').textContent = fmt(audio.currentTime);
  $('#duration').textContent = fmt(audio.duration);
});
$('#progress').addEventListener('input', () => {
  if (audio.duration) audio.currentTime = Number($('#progress').value) / 100 * audio.duration;
});
$('#favoriteNow').addEventListener('click', () => currentTrack && toggleFavorite(currentTrack));
$('#playlistForm').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('#playlistName').value.trim();
  if (!name) return;
  playlists.push({ id: crypto.randomUUID(), name, tracks: [] });
  savePlaylists(); $('#playlistName').value = ''; renderPlaylists(); toast('Playlist creada');
});
function renderPlaylists() {
  const el = $('#playlistList');
  el.classList.toggle('empty-state', !playlists.length);
  el.innerHTML = playlists.length
    ? playlists.map(p => `<div class="playlist-card"><div><b>${esc(p.name)}</b><small>${(p.tracks || []).length} canciones · lista local</small></div><button data-delete="${esc(p.id)}">Eliminar</button></div>`).join('')
    : 'Todavía no has creado playlists.';
  el.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', () => {
    playlists = playlists.filter(p => p.id !== button.dataset.delete);
    savePlaylists(); renderPlaylists();
  }));
}
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault(); deferredInstall = event; $('#installBtn').hidden = false;
});
$('#installBtn').addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt(); await deferredInstall.userChoice;
  deferredInstall = null; $('#installBtn').hidden = true;
});
renderLibrary();
renderPlaylists();
loadHome();
