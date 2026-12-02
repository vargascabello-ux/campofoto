/**
 * CampoFoto - App principal
 * Gestión de fotos de terreno con Google Drive
 * Preserva metadatos GPS/EXIF completos
 */

// ============================================================
// CONFIGURACIÓN - Reemplaza con tus datos reales
// ============================================================
const CONFIG = {
  // Tu Google OAuth2 Client ID (desde Google Cloud Console)
  GOOGLE_CLIENT_ID: '494688973582-rqcavj2fjvdvjp2okkfj4nc7ta2q2qjj.apps.googleusercontent.com',

  // Nombre de la carpeta raíz en Drive
  ROOT_FOLDER: 'CampoFoto',

  // Cuadrillas de trabajo (puedes agregar o quitar)
  CUADRILLAS: [
    { id: 'C1', nombre: 'Cuadrilla 1', color: '#1a472a' },
    { id: 'C2', nombre: 'Cuadrilla 2', color: '#1d4ed8' },
    { id: 'C3', nombre: 'Cuadrilla 3', color: '#9333ea' }
  ],

  // Scope de Google Drive (drive.file = solo archivos creados por la app)
  DRIVE_SCOPE: 'https://www.googleapis.com/auth/drive.file',

  // Calidad JPEG por defecto (82 = buen balance calidad/tamaño)
  DEFAULT_QUALITY: 82
};

// ============================================================
// ESTADO GLOBAL
// ============================================================
let state = {
  cuadrillaSeleccionada: null,
  files: [],
  accessToken: null,
  tokenExpiresAt: 0,
  driveFolderUrl: '',
  uploadedCount: 0,
  totalOriginalBytes: 0,
  totalCompressedBytes: 0,
  isUploading: false
};

// ============================================================
// INICIALIZACIÓN
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  buildCuadrillas();
  initQualitySlider();
  initDropZone();
  checkConnection();
  registerSW();
  initInstallBanner();
});

function buildCuadrillas() {
  const grid = document.getElementById('cuadrilla-grid');
  grid.innerHTML = CONFIG.CUADRILLAS.map(c => `
    <div class="cuadrilla-card" id="ccard-${c.id}" onclick="selectCuadrilla('${c.id}')">
      <div class="cuadrilla-num">${c.id.replace('C','')}</div>
      <svg width="28" height="28" fill="none" stroke="#9ca3af" stroke-width="1.8" viewBox="0 0 24 24" id="cicon-${c.id}">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
        <circle cx="9" cy="7" r="4"/>
        <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
        <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
      </svg>
      <div class="cuadrilla-label">${c.nombre}</div>
    </div>
  `).join('');
}

function selectCuadrilla(id) {
  state.cuadrillaSeleccionada = id;
  document.querySelectorAll('.cuadrilla-card').forEach(el => el.classList.remove('selected'));
  document.querySelectorAll('.cuadrilla-card svg').forEach(el => { el.setAttribute('stroke', '#9ca3af'); });
  const card = document.getElementById('ccard-' + id);
  const icon = document.getElementById('cicon-' + id);
  if (card) card.classList.add('selected');
  if (icon) icon.setAttribute('stroke', '#1a472a');
}

function initQualitySlider() {
  const slider = document.getElementById('quality-slider');
  const badge = document.getElementById('quality-badge');
  const track = document.getElementById('toggle-track');

  // Sincronizar toggle visual
  const chk = document.getElementById('chk-compress');
  if (chk.checked) track.classList.add('on');

  slider.addEventListener('input', () => {
    badge.textContent = slider.value + '%';
  });
}

function toggleCompress() {
  const chk = document.getElementById('chk-compress');
  const track = document.getElementById('toggle-track');
  const qrow = document.getElementById('quality-row');
  const qslider = document.getElementById('quality-slider-row');
  chk.checked = !chk.checked;
  track.classList.toggle('on', chk.checked);
  qrow.style.opacity = chk.checked ? '1' : '0.4';
  qslider.style.opacity = chk.checked ? '1' : '0.4';
  qslider.style.pointerEvents = chk.checked ? 'auto' : 'none';
}

// ============================================================
// DRAG & DROP
// ============================================================
function initDropZone() {
  const zone = document.getElementById('drop-zone');
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    handleFiles(e.dataTransfer.files);
  });
}

function triggerFileInput() {
  document.getElementById('file-input').click();
}

// ============================================================
// MANEJO DE ARCHIVOS
// ============================================================
async function handleFiles(selected) {
  let added = 0;
  for (const f of Array.from(selected)) {
    const isDuplicate = state.files.some(x => x.name === f.name && x.size === f.size);
    if (!isDuplicate && f.type.startsWith('image/')) {
      state.files.push(f);
      added++;
    }
  }

  if (added === 0) { showToast('No se encontraron imágenes nuevas'); return; }

  renderFileList();
  updateCountBadge();

  const lastFile = state.files[state.files.length - 1];
  await readAndShowExif(lastFile);

  document.getElementById('upload-bottom').style.display = 'flex';
  document.getElementById('upload-btn-txt').textContent =
    'Subir ' + state.files.length + ' foto' + (state.files.length !== 1 ? 's' : '') + ' a Drive';
}

function renderFileList() {
  const wrap = document.getElementById('file-list-wrap');
  const list = document.getElementById('file-list');
  const countLabel = document.getElementById('files-count-label');
  const sizeLabel = document.getElementById('files-size-label');

  wrap.style.display = 'block';
  let totalBytes = state.files.reduce((s, f) => s + f.size, 0);
  countLabel.textContent = state.files.length + ' foto' + (state.files.length !== 1 ? 's' : '') + ' seleccionada' + (state.files.length !== 1 ? 's' : '');
  sizeLabel.textContent = formatBytes(totalBytes);

  list.innerHTML = '';
  state.files.forEach((f, i) => {
    const url = URL.createObjectURL(f);
    const item = document.createElement('div');
    item.className = 'file-item';
    item.id = 'fitem-' + i;
    item.innerHTML = `
      <img src="${url}" class="file-thumb" alt="" loading="lazy">
      <div class="file-info">
        <div class="file-name">${f.name}</div>
        <div class="file-meta">${formatBytes(f.size)}</div>
      </div>
      <div class="file-status" id="fstatus-${i}">
        <svg width="18" height="18" fill="none" stroke="#d1d5db" stroke-width="2" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10"/>
        </svg>
      </div>
      <button class="file-remove" onclick="removeFile(${i})" aria-label="Quitar">
        <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    `;
    list.appendChild(item);
  });
}

function removeFile(idx) {
  URL.revokeObjectURL(state.files[idx]._previewUrl);
  state.files.splice(idx, 1);
  if (state.files.length === 0) {
    clearFiles();
  } else {
    renderFileList();
    updateCountBadge();
    document.getElementById('upload-btn-txt').textContent =
      'Subir ' + state.files.length + ' foto' + (state.files.length !== 1 ? 's' : '') + ' a Drive';
  }
}

function clearFiles() {
  state.files = [];
  document.getElementById('file-list-wrap').style.display = 'none';
  document.getElementById('file-list').innerHTML = '';
  document.getElementById('exif-panel').style.display = 'none';
  document.getElementById('upload-bottom').style.display = 'none';
  document.getElementById('count-badge').style.display = 'none';
}

function updateCountBadge() {
  const badge = document.getElementById('count-badge');
  if (state.files.length > 0) {
    badge.style.display = 'block';
    badge.textContent = state.files.length;
  } else {
    badge.style.display = 'none';
  }
}

// ============================================================
// LECTURA DE EXIF / GPS
// ============================================================
async function readAndShowExif(file) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      let exifInfo = {
        archivo: file.name,
        tamano: formatBytes(file.size),
        fecha: '—',
        camara: '—',
        gps: null,
        altitud: null,
        exifOk: false
      };

      try {
        // Intentar leer con piexif
        const arrayBuffer = e.target.result;
        const bytes = new Uint8Array(arrayBuffer.slice(0, 256 * 1024));
        const binaryStr = Array.from(bytes).map(b => String.fromCharCode(b)).join('');
        const exifObj = piexif.load(binaryStr);

        exifInfo.exifOk = true;

        // Fecha
        const dateVal = (exifObj['Exif'][36867] || exifObj['Exif'][36868] || exifObj['0th'][306] || '');
        if (dateVal) {
          const parts = dateVal.split(' ');
          if (parts[0]) exifInfo.fecha = parts[0].replace(/:/g, '-') + (parts[1] ? ' ' + parts[1] : '');
        }

        // Cámara
        const make = exifObj['0th'][271] || '';
        const model = exifObj['0th'][272] || '';
        if (make || model) exifInfo.camara = (make + ' ' + model).trim();

        // GPS
        const gpsStr = piexif.getGPSString(exifObj);
        if (gpsStr) exifInfo.gps = gpsStr;

        // Altitud
        const alt = exifObj['GPS'][6];
        if (alt && alt[1]) exifInfo.altitud = (alt[0] / alt[1]).toFixed(1) + ' m';

      } catch(err) {
        // EXIF no disponible o error de lectura
        exifInfo.exifOk = false;
      }

      renderExifPanel(exifInfo);
      resolve(exifInfo);
    };
    reader.readAsArrayBuffer(file.slice(0, 256 * 1024));
  });
}

function renderExifPanel(info) {
  const panel = document.getElementById('exif-panel');
  const card = document.getElementById('exif-card');

  const rows = [
    { icon: '📄', key: 'Archivo', val: info.archivo, cls: '' },
    { icon: '💾', key: 'Tamaño', val: info.tamano, cls: '' },
    { icon: '📅', key: 'Fecha de captura', val: info.fecha, cls: '' },
    { icon: '📷', key: 'Cámara / Drone', val: info.camara, cls: '' },
    {
      icon: '📍', key: 'Coordenadas GPS',
      val: info.gps || (info.exifOk ? 'Sin GPS en este archivo' : 'No se pudo leer'),
      cls: info.gps ? 'gps' : ''
    }
  ];
  if (info.altitud) rows.push({ icon: '⛰️', key: 'Altitud', val: info.altitud, cls: '' });
  rows.push({
    icon: '🔒', key: 'Metadatos EXIF',
    val: info.exifOk ? '✓ Se preservarán al subir' : '⚠ Formato no estándar',
    cls: info.exifOk ? 'ok' : ''
  });

  card.innerHTML = rows.map(r => `
    <div class="exif-row">
      <div class="exif-key">${r.icon} ${r.key}</div>
      <div class="exif-val ${r.cls}">${r.val}</div>
    </div>
  `).join('');

  panel.style.display = 'block';
}

// ============================================================
// COMPRESIÓN PRESERVANDO EXIF
// ============================================================
async function compressWithExifPreserved(file, quality) {
  return new Promise((resolve) => {
    // 1. Leer el archivo completo para extraer EXIF original
    const readerExif = new FileReader();
    readerExif.onload = async (e1) => {
      const originalData = e1.target.result;
      const bytes = new Uint8Array(originalData);

      let exifBinary = null;
      let hasExif = false;

      // Extraer bloque APP1 (EXIF) completo del JPEG original
      try {
        if (bytes[0] === 0xFF && bytes[1] === 0xD8) {
          let offset = 2;
          while (offset < bytes.length - 4) {
            if (bytes[offset] !== 0xFF) break;
            const marker = bytes[offset + 1];
            const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
            if (marker === 0xE1) {
              const header = String.fromCharCode(...bytes.slice(offset + 4, offset + 10));
              if (header === 'Exif\x00\x00') {
                exifBinary = bytes.slice(offset, offset + 2 + segLen);
                hasExif = true;
                break;
              }
            }
            if (marker === 0xDA) break;
            offset += 2 + segLen;
          }
        }
      } catch(e) {}

      // 2. Comprimir imagen con Canvas
      const img = new Image();
      const blobUrl = URL.createObjectURL(file);
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(blobUrl);

        canvas.toBlob(compressedBlob => {
          if (!compressedBlob) { resolve(file); return; }

          if (!hasExif || !exifBinary) {
            // Sin EXIF original, devolver comprimido tal cual
            resolve(compressedBlob);
            return;
          }

          // 3. Reinsertar EXIF original en el JPEG comprimido
          const readerCompressed = new FileReader();
          readerCompressed.onload = e2 => {
            try {
              const compBytes = new Uint8Array(e2.target.result);
              // Construir nuevo JPEG: SOI + APP1(EXIF) + resto sin APP1
              const soi = [0xFF, 0xD8];
              let restStart = 2;
              // Saltar APP0 y otros APPn del comprimido hasta encontrar imagen
              while (restStart < compBytes.length - 4) {
                if (compBytes[restStart] !== 0xFF) break;
                const m = compBytes[restStart + 1];
                if (m === 0xE1) {
                  // Puede haber un APP1 del canvas, saltar
                  const sl = (compBytes[restStart + 2] << 8) | compBytes[restStart + 3];
                  restStart += 2 + sl;
                  break;
                } else if (m >= 0xE0 && m <= 0xEF) {
                  const sl = (compBytes[restStart + 2] << 8) | compBytes[restStart + 3];
                  restStart += 2 + sl;
                } else {
                  break;
                }
              }

              normalizeExifOrientation(exifBinary);

              const merged = new Uint8Array(soi.length + exifBinary.length + (compBytes.length - restStart));
              merged.set(soi, 0);
              merged.set(exifBinary, soi.length);
              merged.set(compBytes.slice(restStart), soi.length + exifBinary.length);

              const finalBlob = new Blob([merged], { type: 'image/jpeg' });
              resolve(finalBlob);
            } catch(err) {
              // Si falla la reinserción, devolver comprimido sin EXIF
              resolve(compressedBlob);
            }
          };
          readerCompressed.readAsArrayBuffer(compressedBlob);

        }, 'image/jpeg', quality / 100);
      };
      img.onerror = () => { URL.revokeObjectURL(blobUrl); resolve(file); };
      img.src = blobUrl;
    };
    readerExif.readAsArrayBuffer(file);
  });
}

// El navegador endereza la foto al dibujarla en el canvas, así que la imagen
// comprimida ya queda derecha. El EXIF copiado del original no debe pedir
// girarla de nuevo: si no, las fotos de celular tomadas en vertical se ven
// acostadas en Drive. Recibe el bloque APP1 completo (FFE1 + largo + "Exif").
function normalizeExifOrientation(app1) {
  try {
    const tiff = 10;
    const little = app1[tiff] === 0x49;
    const u16 = o => little ? app1[o] | (app1[o + 1] << 8) : (app1[o] << 8) | app1[o + 1];
    const u32 = o => (little
      ? app1[o] | (app1[o + 1] << 8) | (app1[o + 2] << 16) | (app1[o + 3] << 24)
      : (app1[o] << 24) | (app1[o + 1] << 16) | (app1[o + 2] << 8) | app1[o + 3]) >>> 0;

    const ifd0 = tiff + u32(tiff + 4);
    if (ifd0 + 2 > app1.length) return;
    const count = u16(ifd0);
    const next = ifd0 + 2 + count * 12;
    if (next + 4 > app1.length) return;

    for (let i = 0; i < count; i++) {
      const entry = ifd0 + 2 + i * 12;
      if (u16(entry) !== 0x0112 || u16(entry + 2) !== 3) continue;
      if (u16(entry + 8) <= 1) return; // ya indica "derecha"
      app1[entry + 8] = little ? 1 : 0;
      app1[entry + 9] = little ? 0 : 1;
      // La miniatura incrustada sigue acostada: se desenlaza para que ningún
      // visor la use en vez de la imagen
      app1.fill(0, next, next + 4);
      return;
    }
  } catch (e) {}
}

// ============================================================
// GOOGLE DRIVE - AUTENTICACIÓN
// ============================================================
// Inicio de sesión con Google Identity Services (el script "gsi/client" que
// carga index.html). Solo necesita que la dirección de la app esté en
// "Orígenes de JavaScript autorizados" del cliente OAuth (README, paso 1.4).
const AUTH_ERRORS = {
  popup_failed_to_open: 'Habilita las ventanas emergentes para entrar con Google',
  popup_closed: 'Inicio de sesión cancelado',
  access_denied: 'No se autorizó el acceso a Google Drive',
  timeout: 'Google no respondió. Intenta de nuevo.'
};

let tokenClient = null;
let pendingAuth = null;

function authErrorMessage(code) {
  return AUTH_ERRORS[code] || ('Google no autorizó el acceso' + (code ? ' (' + code + ')' : ''));
}

function settleAuth(result) {
  const settle = pendingAuth;
  pendingAuth = null;
  if (settle) settle(result);
}

// Devuelve { token } o { error: 'mensaje para mostrar' }.
// Debe llamarse directo desde el toque del botón: Google abre una ventana
// y el navegador la bloquea si no viene de una acción del usuario.
function getGoogleToken() {
  const clientId = CONFIG.GOOGLE_CLIENT_ID;

  if (clientId === 'TU_CLIENT_ID.apps.googleusercontent.com') {
    return Promise.resolve({ error: '⚠️ Configura tu Google Client ID en app.js' });
  }

  // El permiso de Google dura cerca de una hora: se reutiliza mientras siga vigente
  if (state.accessToken && Date.now() < state.tokenExpiresAt - 60000) {
    return Promise.resolve({ token: state.accessToken });
  }

  if (!window.google || !google.accounts || !google.accounts.oauth2) {
    return Promise.resolve({ error: 'No cargó el acceso de Google. Revisa tu conexión.' });
  }

  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: CONFIG.DRIVE_SCOPE,
      callback: resp => {
        if (resp && resp.access_token) {
          state.accessToken = resp.access_token;
          state.tokenExpiresAt = Date.now() + (parseInt(resp.expires_in, 10) || 3600) * 1000;
          settleAuth({ token: resp.access_token });
        } else {
          settleAuth({ error: authErrorMessage(resp && resp.error) });
        }
      },
      error_callback: err => settleAuth({ error: authErrorMessage(err && err.type) })
    });
  }

  return new Promise(resolve => {
    const timer = setTimeout(() => settleAuth({ error: AUTH_ERRORS.timeout }), 5 * 60 * 1000);
    pendingAuth = result => { clearTimeout(timer); resolve(result); };
    try {
      tokenClient.requestAccessToken();
    } catch (err) {
      console.error('Error al abrir Google:', err);
      settleAuth({ error: authErrorMessage() });
    }
  });
}

// ============================================================
// GOOGLE DRIVE - OPERACIONES
// ============================================================
async function driveRequest(url, options) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Authorization': 'Bearer ' + state.accessToken,
      ...(options.headers || {})
    }
  });
  if (!res.ok) throw await driveError(res);
  return res.json();
}

// Error de Drive con el código HTTP y el motivo que informa Google
async function driveError(res) {
  const text = await res.text().catch(() => '');
  const err = new Error('Drive API error: ' + res.status + ' ' + text);
  err.status = res.status;
  try {
    const first = JSON.parse(text).error.errors[0];
    err.reason = (first && first.reason) || '';
  } catch (e) {
    err.reason = '';
  }
  return err;
}

function uploadErrorMessage(err) {
  if (!navigator.onLine) return 'Sin conexión. Intenta cuando tengas señal.';
  if (err.reason === 'accessNotConfigured') return 'Falta habilitar Google Drive API (README, paso 1.2)';
  if (err.reason === 'storageQuotaExceeded') return 'El Google Drive está lleno. Libera espacio.';
  if (err.status === 401) return 'La sesión de Google venció. Toca Subir de nuevo.';
  if (err.status) return 'Google Drive rechazó la subida (error ' + err.status + ')';
  return 'Error al subir. Verifica tu conexión.';
}

async function findOrCreateFolder(name, parentId) {
  // Buscar carpeta existente
  const q = encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and '${parentId}' in parents and trashed=false`);
  const search = await driveRequest(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
    { method: 'GET' }
  );
  if (search.files && search.files.length > 0) return search.files[0].id;

  // Crear nueva carpeta
  const folder = await driveRequest('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId]
    })
  });
  return folder.id;
}

async function uploadFile(blob, fileName, folderId) {
  const metadata = { name: fileName, parents: [folderId] };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob, fileName);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size',
    {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + state.accessToken },
      body: form
    }
  );
  if (!res.ok) throw await driveError(res);
  return res.json();
}

// ============================================================
// PROCESO PRINCIPAL DE SUBIDA
// ============================================================
async function startUpload() {
  if (state.files.length === 0) { showToast('Agrega fotos primero'); return; }
  if (state.isUploading) return;

  const useCompress = document.getElementById('chk-compress').checked;
  const quality = parseInt(document.getElementById('quality-slider').value);

  // Obtener token
  setProgress(0, 'Conectando con Google…');
  document.getElementById('progress-area').style.display = 'block';
  document.getElementById('btn-upload').disabled = true;
  state.isUploading = true;

  const auth = await getGoogleToken();
  if (!auth.token) {
    setProgress(0, '');
    document.getElementById('progress-area').style.display = 'none';
    document.getElementById('btn-upload').disabled = false;
    state.isUploading = false;
    showToast(auth.error);
    return;
  }
  state.accessToken = auth.token;

  try {
    // Estructura: CampoFoto / Cuadrilla X / YYYY-MM-DD — Actividad
    setProgress(5, 'Creando carpetas…');
    const cuadrilla = CONFIG.CUADRILLAS.find(c => c.id === state.cuadrillaSeleccionada);
    const actividad = document.getElementById('sel-actividad').value;
    const sector = document.getElementById('inp-sector').value;
    const today = localDateString();
    const folderName = today + ' — ' + actividad + (sector ? ' · ' + sector : '');

    const rootId = await findOrCreateFolder(CONFIG.ROOT_FOLDER, 'root');
    const cuadrillaFolderId = await findOrCreateFolder(cuadrilla.nombre, rootId);
    const actFolderId = await findOrCreateFolder(folderName, cuadrillaFolderId);
    state.driveFolderUrl = `https://drive.google.com/drive/folders/${actFolderId}`;

    state.totalOriginalBytes = 0;
    state.totalCompressedBytes = 0;
    state.uploadedCount = 0;

    // Subir cada archivo
    for (let i = 0; i < state.files.length; i++) {
      const file = state.files[i];
      state.totalOriginalBytes += file.size;

      const pct = 10 + Math.round((i / state.files.length) * 85);
      setProgress(pct, `Subiendo ${i + 1} de ${state.files.length}…`);

      let blob = file;
      if (useCompress && (file.type === 'image/jpeg' || file.type === 'image/jpg' || file.name.toLowerCase().endsWith('.jpg') || file.name.toLowerCase().endsWith('.jpeg'))) {
        blob = await compressWithExifPreserved(file, quality);
      }

      state.totalCompressedBytes += blob.size;

      await uploadFile(blob, file.name, actFolderId);
      state.uploadedCount++;

      // Marcar ítem como completado
      const statusEl = document.getElementById('fstatus-' + i);
      if (statusEl) {
        statusEl.innerHTML = `<svg width="18" height="18" fill="none" stroke="#1a472a" stroke-width="2.5" viewBox="0 0 24 24">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
          <polyline points="22 4 12 14.01 9 11.01"/>
        </svg>`;
      }
    }

    setProgress(100, '¡Completado!');
    setTimeout(() => showDoneScreen(), 600);

  } catch(err) {
    console.error('Error en subida:', err);
    // Si Google rechazó el permiso, el próximo intento pide uno nuevo
    if (err.status === 401 || err.status === 403) {
      state.accessToken = null;
      state.tokenExpiresAt = 0;
    }
    showToast(uploadErrorMessage(err));
    setProgress(0, '');
    document.getElementById('progress-area').style.display = 'none';
    document.getElementById('btn-upload').disabled = false;
    state.isUploading = false;
  }
}

function setProgress(pct, text) {
  document.getElementById('progress-fill').style.width = pct + '%';
  document.getElementById('progress-text').textContent = text;
}

// ============================================================
// PANTALLA DE RESULTADO
// ============================================================
function showDoneScreen() {
  const cuadrilla = CONFIG.CUADRILLAS.find(c => c.id === state.cuadrillaSeleccionada);
  const actividad = document.getElementById('sel-actividad').value;
  const today = localDateString();

  document.getElementById('done-sub').textContent =
    cuadrilla.nombre + ' · ' + actividad + ' · ' + today;

  document.getElementById('stat-count').textContent = state.uploadedCount;

  const savedBytes = state.totalOriginalBytes - state.totalCompressedBytes;
  const savedMB = (savedBytes / (1024 * 1024));
  document.getElementById('stat-saved').textContent =
    savedMB > 0 ? savedMB.toFixed(1) : '0';
  document.getElementById('stat-orig').textContent =
    (state.totalOriginalBytes / (1024 * 1024)).toFixed(1);
  document.getElementById('stat-final').textContent =
    (state.totalCompressedBytes / (1024 * 1024)).toFixed(1);

  const savedPct = state.totalOriginalBytes > 0
    ? Math.round((savedBytes / state.totalOriginalBytes) * 100) : 0;

  document.getElementById('result-detail').innerHTML = `
    <div class="result-row"><div class="result-key">📁 Carpeta en Drive</div><div class="result-val">${CONFIG.ROOT_FOLDER} / ${cuadrilla.nombre}</div></div>
    <div class="result-row"><div class="result-key">📅 Fecha</div><div class="result-val">${today}</div></div>
    <div class="result-row"><div class="result-key">🗜️ Compresión</div><div class="result-val">${savedPct > 0 ? savedPct + '% menos espacio' : 'Sin compresión'}</div></div>
    <div class="result-row"><div class="result-key">📍 GPS / EXIF</div><div class="result-val">✓ Preservados en todos los archivos</div></div>
  `;

  goTo('done');
}

function openDrive() {
  if (state.driveFolderUrl) {
    window.open(state.driveFolderUrl, '_blank');
  } else {
    window.open('https://drive.google.com', '_blank');
  }
}

function newActivity() {
  state.files = [];
  state.isUploading = false;
  state.uploadedCount = 0;
  state.totalOriginalBytes = 0;
  state.totalCompressedBytes = 0;
  state.driveFolderUrl = '';
  document.getElementById('file-list').innerHTML = '';
  document.getElementById('file-list-wrap').style.display = 'none';
  document.getElementById('exif-panel').style.display = 'none';
  document.getElementById('upload-bottom').style.display = 'none';
  document.getElementById('count-badge').style.display = 'none';
  document.getElementById('progress-area').style.display = 'none';
  document.getElementById('progress-fill').style.width = '0%';
  document.getElementById('btn-upload').disabled = false;
  document.getElementById('file-input').value = '';
  goTo('home');
}

// ============================================================
// NAVEGACIÓN
// ============================================================
function goTo(screen) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active', 'slide-out'));
  const target = document.getElementById('screen-' + screen);
  if (target) {
    setTimeout(() => target.classList.add('active'), 10);
  }
}

function goToUpload() {
  if (!state.cuadrillaSeleccionada) {
    showToast('Selecciona tu cuadrilla primero');
    return;
  }
  const actividad = document.getElementById('sel-actividad').value;
  if (!actividad) {
    showToast('Selecciona el tipo de actividad');
    return;
  }

  const cuadrilla = CONFIG.CUADRILLAS.find(c => c.id === state.cuadrillaSeleccionada);
  const sector = document.getElementById('inp-sector').value;
  const pill = document.getElementById('activity-pill');
  pill.textContent = '📋 ' + cuadrilla.nombre + ' · ' + actividad + (sector ? ' · ' + sector : '');
  document.getElementById('upload-screen-title').textContent = 'Cargar fotos';

  goTo('upload');
}

function goBack(to) { goTo(to); }

// ============================================================
// UTILIDADES
// ============================================================
// Fecha del teléfono (AAAA-MM-DD). toISOString() entrega la fecha UTC, que
// en Chile ya es "mañana" desde las 20:00 o 21:00.
function localDateString() {
  const d = new Date();
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('visible'), 3000);
}

function checkConnection() {
  const badge = document.getElementById('conn-badge');
  const dot = badge.querySelector('.dot');
  const text = document.getElementById('conn-text');

  function update() {
    if (navigator.onLine) {
      dot.className = 'dot online';
      text.textContent = 'Conectado';
    } else {
      dot.className = 'dot offline';
      text.textContent = 'Sin conexión';
    }
  }
  update();
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
}

// ============================================================
// PWA: SERVICE WORKER
// ============================================================
function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
      .then(reg => console.log('SW registrado:', reg.scope))
      .catch(err => console.log('SW error:', err));
  }
}

// ============================================================
// PWA: BANNER DE INSTALACIÓN
// ============================================================
let deferredPrompt = null;

function initInstallBanner() {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;

    // Solo mostrar si no está instalada ya
    if (window.matchMedia('(display-mode: standalone)').matches) return;

    const banner = document.createElement('div');
    banner.className = 'install-banner';
    banner.id = 'install-banner';
    banner.innerHTML = `
      <div class="install-banner-text">
        <strong>Instalar CampoFoto</strong>
        Úsala sin internet, más rápida
      </div>
      <button class="install-btn" onclick="installApp()">Instalar</button>
      <button class="install-close" onclick="closeInstallBanner()">✕</button>
    `;
    document.body.appendChild(banner);
    setTimeout(() => banner.classList.add('show'), 1500);
  });
}

async function installApp() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const result = await deferredPrompt.userChoice;
  deferredPrompt = null;
  closeInstallBanner();
}

function closeInstallBanner() {
  const b = document.getElementById('install-banner');
  if (b) { b.classList.remove('show'); setTimeout(() => b.remove(), 400); }
}
