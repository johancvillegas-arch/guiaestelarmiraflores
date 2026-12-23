'use strict';

let map, placesData;
let activeCategory = 'all';
let activeZona     = 'miraflores';
let activeLang     = 'es';
let activeTour     = null;
let markerLayer = {};   // { id: { marker, place } }
let currentPlace = null; // lugar mostrado actualmente en el panel de detalle (si hay uno abierto)

const FAVORITES_KEY = 'guiaEstelarFavoritos';
let favorites = new Set();
try {
  favorites = new Set(JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]'));
} catch (e) { /* localStorage no disponible: seguimos sin favoritos guardados */ }

const USD_RATE = 3.75; // tipo de cambio aproximado S/. por US$ — actualizar periódicamente

const WHATSAPP_NUMBER = '51955151882';
const WHATSAPP_MESSAGE = 'Hola, estoy usando la Guía Estelar y tengo una consulta.';

const i18n = {
  es: {
    title:       'Mapa Turístico de Miraflores y Centro de Lima · Eco Estelar',
    subtitle:    'Miraflores · Lima, Perú',
    metaTitle:   'Mapa Turístico de Miraflores y Centro de Lima · Eco Estelar',
    description: 'Guía interactiva sostenible del Hotel Estelar Miraflores',
    searchPlaceholder: 'Buscar lugar…',
    allCategories: 'Todos',
    zonaTabs: { miraflores: 'Miraflores', centro: 'Centro Histórico', tours: 'Tours Lima' },
    pdfTab: 'Actividades del mes',
    getDirections: 'Cómo llegar',
    reserve: 'Reservar',
    receptionistTip: 'Consejo del Recepcionista',
    careTip: 'Cuida este lugar',
    includes: 'Incluye',
    favoritesLabel: 'Favoritos',
    share: 'Compartir',
    shareCopied: 'Enlace copiado',
    favAdded: 'Agregado a favoritos',
    favRemoved: 'Quitado de favoritos',
    categories: {
      estelar:        'Nuestros Hoteles',
      restaurantes:   'Restaurantes',
      cafes:          'Cafés',
      compras:        'Compras',
      parques:        'Parques',
      ecoestelar:     'EcoEstelar',
      bancos:         'Bancos / ATM',
      supermercados:  'Supermercados',
      turismo:        'Turismo',
      gastronomia:    'Gastronomía',
      cultura:        'Cultura',
      mercados:       'Mercados',
      hospitales:     'Hospitales',
      tours:          'Tours Lima',
    },
  },
  en: {
    title:       'Tourist Map of Miraflores & Downtown Lima · Eco Estelar',
    subtitle:    'Miraflores · Lima, Peru',
    metaTitle:   'Tourist Map of Miraflores & Downtown Lima · Eco Estelar',
    description: 'Sustainable interactive guide by Hotel Estelar Miraflores',
    searchPlaceholder: 'Search a place…',
    allCategories: 'All',
    zonaTabs: { miraflores: 'Miraflores', centro: 'Downtown', tours: 'Lima Tours' },
    pdfTab: 'Monthly Activities',
    getDirections: 'Get Directions',
    reserve: 'Book this tour',
    receptionistTip: "Receptionist's Tip",
    careTip: 'Help protect this place',
    includes: 'Includes',
    favoritesLabel: 'Favorites',
    share: 'Share',
    shareCopied: 'Link copied',
    favAdded: 'Added to favorites',
    favRemoved: 'Removed from favorites',
    categories: {
      estelar:        'Our Hotels',
      restaurantes:   'Restaurants',
      cafes:          'Cafés',
      compras:        'Shopping',
      parques:        'Parks',
      ecoestelar:     'EcoEstelar',
      bancos:         'Banks / ATM',
      supermercados:  'Supermarkets',
      turismo:        'Tourism',
      gastronomia:    'Cuisine',
      cultura:        'Culture',
      mercados:       'Markets',
      hospitales:     'Hospitals',
      tours:          'Lima Tours',
    },
  },
};

function applyLang() {
  const t = i18n[activeLang];
  document.getElementById('app-title').textContent    = t.title;
  document.getElementById('app-subtitle').textContent = t.subtitle;
  document.title = t.metaTitle;
  document.querySelector('meta[name="description"]').setAttribute('content', t.description);
  document.getElementById('lang-toggle').textContent  = activeLang === 'es' ? 'EN' : 'ES';
  document.getElementById('search-input').placeholder = t.searchPlaceholder;

  document.querySelectorAll('.zona-tab[data-zona]').forEach(tab => {
    const label = t.zonaTabs[tab.dataset.zona];
    if (label) tab.textContent = label;
  });

  const pdfTab = document.querySelector('.zona-tab--pdf');
  if (pdfTab) pdfTab.textContent = t.pdfTab;

  const allLabel = document.querySelector('[data-category="all"] .cat-label');
  if (allLabel) allLabel.textContent = t.allCategories;

  const favLabel = document.querySelector('#fav-filter-btn .cat-label');
  if (favLabel) favLabel.textContent = t.favoritesLabel;

  if (placesData && activeZona !== 'tours') buildSidebar();
  if (currentPlace) showDetail(currentPlace);
}

function toggleLang() {
  activeLang = activeLang === 'es' ? 'en' : 'es';
  applyLang();
}

// Devuelve el campo de un lugar en el idioma activo (con sufijo _en),
// cayendo al español si no existe traducción para ese campo.
function tField(place, field) {
  if (activeLang === 'en') {
    const enValue = place[field + '_en'];
    if (enValue !== undefined) return enValue;
  }
  return place[field];
}

// ── Favoritos ──────────────────────────────────────────────────
function isFavorite(id) {
  return favorites.has(id);
}

function saveFavorites() {
  try { localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites])); }
  catch (e) { /* localStorage no disponible */ }
}

function updateFavCount() {
  const el = document.getElementById('fav-count');
  if (el) el.textContent = favorites.size;
}

function toggleFavorite(id) {
  const t = i18n[activeLang];
  if (favorites.has(id)) {
    favorites.delete(id);
    showToast(t.favRemoved);
  } else {
    favorites.add(id);
    showToast(t.favAdded);
  }
  saveFavorites();
  updateFavCount();

  const btn = document.getElementById('fav-toggle-btn');
  if (btn) btn.textContent = favorites.has(id) ? '❤️' : '🤍';

  if (activeCategory === '__favorites__') filterMarkers();
}

// ── Compartir ──────────────────────────────────────────────────
function showToast(msg) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('visible');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove('visible'), 2200);
}

async function sharePlace(place) {
  const t = i18n[activeLang];
  const description = tField(place, 'description') || '';
  const url = `${location.origin}${location.pathname}?lugar=${place.id}`;
  const text = `${place.name}${place.address ? ' — ' + place.address : ''}\n${description}`.trim();

  if (navigator.share) {
    try { await navigator.share({ title: place.name, text, url }); }
    catch (e) { /* el usuario canceló el share */ }
    return;
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    showToast(t.shareCopied);
  } catch (e) { /* clipboard no disponible */ }
}

// ── Conversor de moneda (S/. → US$, aproximado) ─────────────────
function soles2usd(n) {
  const usd = Math.round((n / USD_RATE) * 2) / 2;
  return usd % 1 === 0 ? String(usd) : usd.toFixed(1);
}

function withUsd(text) {
  if (!text) return text;
  return text.replace(
    /S\/\.?\s?(\d+(?:\.\d+)?)(\s?[–-]\s?(?:S\/\.?\s?)?(\d+(?:\.\d+)?))?/g,
    (match, n1, range, n2) => {
      const usd1 = soles2usd(parseFloat(n1));
      if (n2) {
        const usd2 = soles2usd(parseFloat(n2));
        return `${match} (~US$${usd1}–${usd2})`;
      }
      return `${match} (~US$${usd1})`;
    }
  );
}

// ── Bootstrap ──────────────────────────────────────────────────
async function init() {
  console.log('[GuiaEstelar] init() start');

  // Diagnóstico: verificar que Leaflet esté disponible
  if (typeof L === 'undefined') {
    console.error('[GuiaEstelar] ERROR: Leaflet (L) no está definido. Revisa que el script de Leaflet se cargó correctamente.');
    showLoadError('Error: librería de mapa no disponible. Recarga la página.');
    return;
  }
  console.log('[GuiaEstelar] Leaflet OK, versión:', L.version);

  try {
    console.log('[GuiaEstelar] Cargando places.json…');
    const res = await fetch('./data/places.json');
    console.log('[GuiaEstelar] fetch status:', res.status, res.ok);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    placesData = await res.json();
    console.log('[GuiaEstelar] places.json cargado:', placesData.places.length, 'lugares,', placesData.categories.length, 'categorías');
  } catch (err) {
    console.error('[GuiaEstelar] ERROR al cargar places.json:', err);
    showLoadError('Error al cargar datos. Verifica tu conexión.');
    return;
  }

  try {
    console.log('[GuiaEstelar] Inicializando mapa…');
    initMap();
    console.log('[GuiaEstelar] Mapa OK');

    console.log('[GuiaEstelar] Construyendo sidebar…');
    buildSidebar();

    console.log('[GuiaEstelar] Añadiendo marcadores…');
    addMarkers();

    console.log('[GuiaEstelar] Enlazando eventos…');
    bindEvents();

    updateFavCount();
    applyLang();
    openDeepLink();
    hideLoading();
    console.log('[GuiaEstelar] Listo.');
  } catch (err) {
    console.error('[GuiaEstelar] ERROR durante la inicialización del mapa/UI:', err);
    showLoadError('Error al inicializar el mapa. Recarga la página.');
    return;
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function showLoadError(msg) {
  const p = document.querySelector('#loading p');
  if (p) p.textContent = msg;
}

// Abre directo la ficha de un lugar compartido vía ?lugar=ID
function openDeepLink() {
  const id = new URLSearchParams(location.search).get('lugar');
  if (!id) return;
  const place = placesData.places.find(p => String(p.id) === id);
  if (!place) return;

  const zona = place.zona || 'miraflores';
  if (zona !== activeZona) switchZona(zona);
  showDetail(place);
}

// ── Mapa ───────────────────────────────────────────────────────
function initMap() {
  const { lat, lng, name, address } = placesData.hotel;

  map = L.map('map', {
    center: [lat, lng],
    zoom: 15,
    zoomControl: false,
  });

  const vectorAttribution = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
  const rasterAttribution = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

  let rasterFallbackAdded = false;
  function addRasterFallback(reason) {
    if (rasterFallbackAdded) return;
    rasterFallbackAdded = true;
    console.warn('[GuiaEstelar] Usando teselas OSM estándar (respaldo). Motivo:', reason);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: rasterAttribution,
      subdomains: 'abc',
      maxZoom: 19,
    }).addTo(map);
  }

  if (typeof L.maplibreGL === 'function') {
    try {
      const vectorLayer = L.maplibreGL({
        style: 'https://tiles.openfreemap.org/styles/positron',
        attribution: vectorAttribution,
      }).addTo(map);

      // Si el mapa vectorial falla al cargar (teselas bloqueadas, outage del
      // proveedor, etc.), nos caemos a teselas OSM crudas en vez de dejar un
      // lienzo en blanco para siempre.
      const glMap = typeof vectorLayer.getMaplibreMap === 'function'
        ? vectorLayer.getMaplibreMap()
        : vectorLayer._glMap;

      if (glMap && typeof glMap.on === 'function') {
        glMap.on('error', (e) => {
          vectorLayer.remove();
          addRasterFallback(e && e.error ? e.error.message : 'error de MapLibre GL');
        });
      }

      // Red de seguridad: si tras unos segundos el estilo no ha terminado de
      // cargar, asumimos que está bloqueado/caído y usamos el respaldo.
      setTimeout(() => {
        const stillLoading = !glMap || typeof glMap.loaded !== 'function' || !glMap.loaded();
        if (stillLoading && !rasterFallbackAdded) {
          vectorLayer.remove();
          addRasterFallback('timeout esperando el mapa vectorial');
        }
      }, 6000);
    } catch (e) {
      console.warn('[GuiaEstelar] Error al iniciar MapLibre GL:', e);
      addRasterFallback('excepción al iniciar MapLibre GL');
    }
  } else {
    addRasterFallback('MapLibre GL no disponible (script no cargó)');
  }

  L.control.zoom({ position: 'topright' }).addTo(map);
}

// ── Barra lateral ──────────────────────────────────────────────
function buildSidebar() {
  const container = document.getElementById('categories-list');
  container.innerHTML = '';

  if (activeZona === 'tours') {
    const tours = placesData.places.filter(p => p.zona === 'tours');
    tours.forEach(tour => {
      const btn = document.createElement('button');
      btn.className = 'category-btn tour-btn' + (activeTour === tour.id ? ' active' : '');
      btn.dataset.tourId = tour.id;
      btn.innerHTML = `
        <span class="cat-emoji">${tour.pinEmoji || '🎫'}</span>
        <span class="cat-label">${tour.name}</span>`;
      btn.addEventListener('click', () => selectTour(tour.id));
      container.appendChild(btn);
    });
    return;
  }

  placesData.categories.forEach(cat => {
    const count = placesData.places.filter(p =>
      p.category === cat.id && (p.zona || 'miraflores') === activeZona
    ).length;
    if (count === 0) return;

    const label = i18n[activeLang].categories[cat.id] || cat.label;
    const btn = document.createElement('button');
    btn.className = 'category-btn' + (activeCategory === cat.id ? ' active' : '');
    btn.dataset.category = cat.id;
    const iconHtml = cat.iconImg
      ? `<img src="${cat.iconImg}" class="cat-icon-img" alt="${label}">`
      : `<span class="cat-emoji">${cat.emoji}</span>`;
    btn.innerHTML = `
      ${iconHtml}
      <span class="cat-label">${label}</span>
      <span class="cat-count">${count}</span>`;
    btn.addEventListener('click', () => selectCategory(cat.id));
    container.appendChild(btn);
  });
}

function selectCategory(id) {
  activeCategory = id;
  document.querySelectorAll('.category-btn')
    .forEach(b => b.classList.toggle('active', b.dataset.category === id));
  filterMarkers();
  closePanel();
}

// ── Marcadores ─────────────────────────────────────────────────
function addMarkers() {
  placesData.places.forEach(place => {
    const cat = placesData.categories.find(c => c.id === place.category);
    if (!cat) return;

    const icon = place.iconUrl
      ? L.icon({
          iconUrl: place.iconUrl,
          iconSize: [60, 60],
          iconAnchor: [30, 60],
          popupAnchor: [0, -60],
        })
      : place.hotelPin
      ? L.divIcon({
          html: `<div class="hotel-pin" title="${place.name}">⭐</div>`,
          className: '',
          iconSize: [48, 48],
          iconAnchor: [24, 24],
        })
      : L.divIcon({
          html: `<div class="place-pin" style="--pin-color:${cat.color}">
                   <span class="pin-emoji">${place.pinEmoji || cat.emoji}</span>
                 </div>`,
          className: '',
          iconSize: [36, 44],
          iconAnchor: [18, 44],
        });

    const marker = L.marker([place.lat, place.lng], {
      icon,
      zIndexOffset: place.alwaysVisible ? 1000 : 0,
    }).on('click', () => showDetail(place));

    marker.addTo(map);
    markerLayer[place.id] = { marker, place, cat };
  });
}

function filterMarkers() {
  if (activeZona === 'tours') {
    const routeIds = activeTour
      ? new Set(placesData.places.find(p => p.id === activeTour)?.ruta || [])
      : null;

    Object.values(markerLayer).forEach(({ marker, place }) => {
      const show = routeIds
        ? routeIds.has(place.id)
        : place.zona === 'tours';
      if (show) marker.addTo(map); else marker.remove();
    });
    return;
  }

  const term = document.getElementById('search-input').value.toLowerCase().trim();

  Object.values(markerLayer).forEach(({ marker, place }) => {
    const matchZona = (place.zona || 'miraflores') === activeZona;
    const matchCat  = activeCategory === '__favorites__'
      ? favorites.has(place.id)
      : (activeCategory === 'all' || place.category === activeCategory);
    const matchText = !term
      || place.name.toLowerCase().includes(term)
      || (place.description || '').toLowerCase().includes(term)
      || (place.address || '').toLowerCase().includes(term);

    if (matchZona && (place.alwaysVisible || (matchCat && matchText))) {
      marker.addTo(map);
    } else {
      marker.remove();
    }
  });
}

// ── Panel de detalle ───────────────────────────────────────────
function showDetail(place) {
  currentPlace = place;
  clearTimeout(closePanelTimeout);
  const cat   = placesData.categories.find(c => c.id === place.category);
  const dist  = haversine(
    placesData.hotel.lat, placesData.hotel.lng,
    place.lat, place.lng
  );
  const walk  = Math.max(1, Math.round(dist / 80));   // ~80 m/min caminando
  const distTxt = dist < 1000
    ? `${dist} m`
    : `${(dist / 1000).toFixed(1)} km`;

  const stars = buildStars(place.rating);
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${placesData.hotel.lat},${placesData.hotel.lng}&destination=${place.lat},${place.lng}&travelmode=walking`;
  const reserveUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Deseo reservar el tour: ${place.name}`)}`;

  const c2 = cat.colorAlt || cat.color + 'AA';
  const t = i18n[activeLang];
  const catLabel   = t.categories[cat.id] || cat.label;
  const favActive  = isFavorite(place.id);
  // Las fichas de nuestros propios hoteles (categoría "estelar") usan la foto
  // como fondo a pantalla completa, con el nombre y los datos encima.
  const isHero = cat.id === 'estelar' && !!place.foto;
  // Las fichas de tours no tienen distancia/favoritos (no aplican) ni
  // "Cómo llegar"/"Compartir": en su lugar llevan un botón de reserva.
  const isTour = place.zona === 'tours';

  const metaBadges = `
    <span class="panel-badge" style="background:${cat.color}">${cat.emoji} ${catLabel}</span>
    ${!place.alwaysVisible && !isTour ? `<span class="panel-distance">🚶 ${distTxt} · ~${walk} min</span>` : ''}
    ${stars ? `<span class="panel-rating">${stars} ${place.rating}</span>` : ''}
    ${!isTour ? `<button type="button" class="fav-btn" id="fav-toggle-btn" aria-label="${t.favoritesLabel}">${favActive ? '❤️' : '🤍'}</button>` : ''}`;

  let photoHtml;
  let nameMetaHtml = '';
  if (isHero) {
    photoHtml = `
      <div class="panel-photo panel-photo--hero">
        <img src="${place.foto}" alt="${place.name}">
        <div class="panel-hero-gradient"></div>
        <div class="panel-hero-text">
          <div class="panel-name">${place.name}</div>
          <div class="panel-meta">${metaBadges}</div>
        </div>
      </div>`;
  } else if (place.fotos && place.fotos.length > 0) {
    const slots = place.fotos.map((f, i) => f
      ? `<div class="gallery-slot"><img src="${f}" alt="foto ${i + 1}"></div>`
      : `<div class="gallery-slot gallery-slot--placeholder" style="background:linear-gradient(135deg,${cat.color} 0%,${c2} 100%)">
           <span>${place.pinEmoji || cat.emoji}</span>
         </div>`
    ).join('');
    photoHtml = `<div class="panel-gallery">${slots}</div>`;
    nameMetaHtml = `
      <div class="panel-name">${place.name}</div>
      <div class="panel-meta">${metaBadges}</div>`;
  } else {
    photoHtml = place.foto
      ? `<div class="panel-photo"><img src="${place.foto}" alt="${place.name}"></div>`
      : `<div class="panel-photo panel-photo--placeholder" style="background:linear-gradient(135deg,${cat.color} 0%,${c2} 100%)">
           <span class="panel-photo-emoji">${place.pinEmoji || cat.emoji}</span>
         </div>`;
    nameMetaHtml = `
      <div class="panel-name">${place.name}</div>
      <div class="panel-meta">${metaBadges}</div>`;
  }

  const hours      = withUsd(tField(place, 'hours'));
  const normativa  = withUsd(tField(place, 'normativa'));
  const description = withUsd(tField(place, 'description'));
  const tip        = withUsd(tField(place, 'tip'));
  const nota       = withUsd(tField(place, 'nota'));
  const cuidado    = tField(place, 'cuidado');
  const incluye    = (activeLang === 'en' && place.incluye_en) ? place.incluye_en : place.incluye;

  document.getElementById('panel-content').innerHTML = `
    ${photoHtml}
    ${nameMetaHtml}
    ${place.address  ? `<div class="panel-row">📍 <span>${place.address}</span></div>`  : ''}
    ${hours    ? `<div class="panel-row">🕐 <span>${hours}</span></div>`    : ''}
    ${normativa ? `<div class="panel-row panel-normativa">⚖️ <span>${normativa}</span></div>` : ''}
    ${description ? `<p class="panel-desc">${description}</p>` : ''}
    ${tip ? `
      <div class="panel-tip">
        <div class="tip-label">💬 ${t.receptionistTip}</div>
        <div class="tip-text">${tip}</div>
      </div>` : ''}
    ${cuidado ? `
      <div class="panel-tip panel-cuidado">
        <div class="tip-label">🌱 ${t.careTip}</div>
        <div class="tip-text">${cuidado}</div>
      </div>` : ''}
    ${incluye && incluye.length ? `
      <div class="panel-incluye">
        <div class="incluye-label">✅ ${t.includes}</div>
        <ul class="incluye-list">
          ${incluye.map(item => `<li>${withUsd(item)}</li>`).join('')}
        </ul>
      </div>` : ''}
    ${nota ? `<div class="panel-nota">* ${nota}</div>` : ''}
    <div class="panel-actions">
      ${isTour ? `
        <a href="${reserveUrl}" target="_blank" rel="noopener" class="btn-maps">
          📅 ${t.reserve}
        </a>` : `
        <a href="${mapsUrl}" target="_blank" rel="noopener" class="btn-maps">
          🚶 ${t.getDirections}
        </a>
        <button type="button" class="btn-maps btn-secondary" id="share-btn">
          📤 ${t.share}
        </button>`}
    </div>`;

  document.getElementById('fav-toggle-btn')?.addEventListener('click', () => toggleFavorite(place.id));
  document.getElementById('share-btn')?.addEventListener('click', () => sharePlace(place));

  const panel   = document.getElementById('detail-panel');
  const overlay = document.getElementById('overlay');

  panel.classList.remove('hidden');
  overlay.classList.remove('hidden');
  document.getElementById('whatsapp-fab')?.classList.add('fab-hidden');

  // Doble rAF para activar la transición CSS después de remove('hidden')
  requestAnimationFrame(() =>
    requestAnimationFrame(() => panel.classList.add('visible'))
  );

  map.panTo([place.lat, place.lng], { animate: true, duration: 0.5 });
}

let closePanelTimeout = null;

function closePanel() {
  currentPlace = null;
  const panel   = document.getElementById('detail-panel');
  const overlay = document.getElementById('overlay');
  panel.classList.remove('visible');
  overlay.classList.add('hidden');
  document.getElementById('whatsapp-fab')?.classList.remove('fab-hidden');
  clearTimeout(closePanelTimeout);
  closePanelTimeout = setTimeout(() => panel.classList.add('hidden'), 320);
}

// ── Tours ──────────────────────────────────────────────────────
function selectTour(id) {
  activeTour = activeTour === id ? null : id;

  document.querySelectorAll('.tour-btn')
    .forEach(b => b.classList.toggle('active', +b.dataset.tourId === activeTour));

  filterMarkers();

  if (activeTour) {
    const tour = placesData.places.find(p => p.id === activeTour);
    if (tour?.ruta?.length) {
      const waypoints = tour.ruta
        .map(rid => placesData.places.find(p => p.id === rid))
        .filter(Boolean);
      const bounds = L.latLngBounds(waypoints.map(p => [p.lat, p.lng]));
      map.flyToBounds(bounds, { padding: [50, 50], animate: true, duration: 1.2 });
    }
    showDetail(tour);
  } else {
    map.flyTo([-12.0800, -77.0300], 12, { animate: true, duration: 1.0 });
    closePanel();
  }
}

// ── Zonas ──────────────────────────────────────────────────────
function switchZona(zona) {
  activeZona     = zona;
  activeCategory = 'all';
  activeTour     = null;

  document.querySelectorAll('.zona-tab')
    .forEach(t => t.classList.toggle('active', t.dataset.zona === zona));

  document.querySelectorAll('.category-btn')
    .forEach(b => b.classList.toggle('active', b.dataset.category === 'all'));

  const centers = {
    miraflores: { latlng: [-12.1219, -77.0282], zoom: 15 },
    centro:     { latlng: [-12.0464, -77.0328], zoom: 15 },
    tours:      { latlng: [-12.0800, -77.0300], zoom: 12 },
  };
  const c = centers[zona];
  map.flyTo(c.latlng, c.zoom, { animate: true, duration: 1.2 });

  buildSidebar();
  filterMarkers();
  closePanel();
}

// ── Eventos ────────────────────────────────────────────────────
function bindEvents() {
  document.getElementById('lang-toggle').addEventListener('click', toggleLang);

  const fab = document.getElementById('whatsapp-fab');
  if (fab) {
    fab.href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`;
  }

  document.querySelectorAll('.zona-tab[data-zona]')
    .forEach(t => t.addEventListener('click', () => switchZona(t.dataset.zona)));

  document.querySelector('[data-category="all"]').addEventListener('click', () => selectCategory('all'));
  document.getElementById('fav-filter-btn').addEventListener('click', () => selectCategory('__favorites__'));

  document.getElementById('panel-close').addEventListener('click', closePanel);
  document.getElementById('overlay').addEventListener('click', closePanel);
  map.on('click', closePanel);

  const input = document.getElementById('search-input');
  const clear = document.getElementById('search-clear');

  input.addEventListener('input', () => {
    const hasVal = input.value.length > 0;
    clear.classList.toggle('hidden', !hasVal);

    // Al buscar, muestra todos los marcadores (ignora filtro de categoría)
    if (hasVal && activeCategory !== 'all') {
      activeCategory = 'all';
      document.querySelectorAll('.category-btn')
        .forEach(b => b.classList.toggle('active', b.dataset.category === 'all'));
    }

    filterMarkers();
  });

  clear.addEventListener('click', () => {
    input.value = '';
    clear.classList.add('hidden');
    filterMarkers();
    input.focus();
  });
}

// ── Utilidades ─────────────────────────────────────────────────
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = x => x * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
          + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function buildStars(rating) {
  if (!rating) return '';
  const full  = Math.round(rating);
  const empty = 5 - full;
  return '★'.repeat(full) + '☆'.repeat(empty);
}

function hideLoading() {
  const el = document.getElementById('loading');
  el.style.opacity = '0';
  el.style.pointerEvents = 'none';
  setTimeout(() => el.style.display = 'none', 400);
}

// ── Arranque ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
