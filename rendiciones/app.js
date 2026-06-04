/* =============================================================
   Rendiciones · Urbanizate  —  app.js
   Google Sheets (datos) + Google Drive (boletas)
   ============================================================= */

'use strict';

// ─── Constantes de columnas ─────────────────────────────────
const REND_COLS = ['id','email','nombre','titulo','descripcion','periodo','estado','monto_total','created_at','updated_at'];
const GASTO_COLS = ['id','rendicion_id','fecha','categoria','descripcion','monto','boleta_drive_id','boleta_nombre','created_at'];
const SHEET_REND  = 'Rendiciones';
const SHEET_GASTO = 'Gastos';
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file profile email';

const CATEGORIAS = [
  'Combustible','Alimentación','Transporte','Alojamiento',
  'Materiales','Herramientas','Comunicaciones','Peajes',
  'Estacionamiento','Otros',
];

// ─── Estado global ───────────────────────────────────────────
const S = {
  user: null,          // { email, name, picture }
  token: null,         // OAuth access token
  isAdmin: false,
  rendiciones: [],     // filas en memoria
  gastos: [],          // gastos de la rendicion actual
  currentId: null,     // id de rendicion activa
  sheetMeta: null,     // { rendSheetId, gastoSheetId } (numeric IDs)
  driveFolderId: null,
  loading: false,
};

// ─── Helpers ─────────────────────────────────────────────────
const uid    = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc    = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const clp    = n => '$' + Number(n || 0).toLocaleString('es-CL');
const fmtDate = s => s ? new Date(s + 'T12:00:00').toLocaleDateString('es-CL') : '—';
const rowToObj = (cols, row) => Object.fromEntries(cols.map((c,i) => [c, row[i] ?? '']));
const objToRow = (cols, obj) => cols.map(c => obj[c] ?? '');

function badgeEstado(e) {
  return `<span class="badge badge-${esc(e)}">${esc(e.charAt(0).toUpperCase()+e.slice(1))}</span>`;
}

// ─── Toast notifications ─────────────────────────────────────
function toast(msg, type = 'success') {
  const c = document.getElementById('toast-container');
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span class="toast-msg">${esc(msg)}</span><button class="toast-close" onclick="this.parentNode.remove()">×</button>`;
  c.appendChild(t);
  setTimeout(() => t.remove(), 5000);
}

// ─── Loading overlay ─────────────────────────────────────────
function setLoading(on) {
  document.getElementById('loading-overlay').style.display = on ? 'flex' : 'none';
}

// ─── Show / hide screens ─────────────────────────────────────
function showScreen(id) {
  ['screen-login','screen-setup','screen-app'].forEach(s => {
    const el = document.getElementById(s);
    if (el) el.style.display = s === id ? '' : 'none';
  });
}

// ─── Google OAuth (GIS) ─────────────────────────────────────
let tokenClient = null;

function initAuth() {
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CONFIG.CLIENT_ID,
    scope: SCOPES,
    callback: async (resp) => {
      if (resp.error) { toast('Error de autenticación: ' + resp.error, 'error'); return; }
      S.token = resp.access_token;
      await onTokenReceived();
    },
  });
}

function signIn() {
  tokenClient.requestAccessToken({ prompt: 'consent' });
}

function signOut() {
  google.accounts.oauth2.revoke(S.token, () => {});
  S.token = null; S.user = null; S.isAdmin = false;
  showScreen('screen-login');
}

async function onTokenReceived() {
  setLoading(true);
  try {
    await fetchUserInfo();
    S.isAdmin = CONFIG.ADMIN_EMAILS.includes(S.user.email);

    if (!CONFIG.SPREADSHEET_ID || CONFIG.SPREADSHEET_ID === 'ID_DE_TU_HOJA_DE_CALCULO') {
      showScreen('screen-setup');
      setLoading(false);
      return;
    }

    await initSheets();
    await loadRendiciones();
    renderNavbar();
    renderDashboard();
    showScreen('screen-app');
  } catch(e) {
    toast('Error al iniciar: ' + e.message, 'error');
    console.error(e);
  } finally {
    setLoading(false);
  }
}

async function fetchUserInfo() {
  const r = await gFetch('https://www.googleapis.com/oauth2/v2/userinfo');
  S.user = { email: r.email, name: r.name, picture: r.picture };
}

// ─── Generic Google API fetch ─────────────────────────────────
async function gFetch(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { Authorization: 'Bearer ' + S.token, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `HTTP ${res.status}`);
  }
  return res.json();
}

// ─── Sheets API helpers ───────────────────────────────────────
const SHEETS = `https://sheets.googleapis.com/v4/spreadsheets/${CONFIG.SPREADSHEET_ID}`;

async function sheetsRead(range) {
  const r = await gFetch(`${SHEETS}/values/${encodeURIComponent(range)}`);
  return r.values || [];
}

async function sheetsAppend(sheetName, row) {
  await gFetch(`${SHEETS}/values/${encodeURIComponent(sheetName + '!A:Z')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ values: [row] }),
  });
}

async function sheetsUpdate(range, row) {
  await gFetch(`${SHEETS}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`, {
    method: 'PUT',
    body: JSON.stringify({ values: [row] }),
  });
}

async function sheetsDeleteRow(sheetId, rowIndex) {
  await gFetch(`${SHEETS}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [{ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: rowIndex, endIndex: rowIndex + 1 } } }],
    }),
  });
}

async function initSheets() {
  // Get numeric sheetIds
  const meta = await gFetch(`${SHEETS}?fields=sheets.properties`);
  const sheets = meta.sheets || [];
  const find = name => sheets.find(s => s.properties.title === name)?.properties?.sheetId;
  S.sheetMeta = {
    rendSheetId:  find(SHEET_REND),
    gastoSheetId: find(SHEET_GASTO),
  };

  // Create sheets and headers if missing
  const requests = [];
  const existing = sheets.map(s => s.properties.title);

  if (!existing.includes(SHEET_REND)) {
    requests.push({ addSheet: { properties: { title: SHEET_REND } } });
  }
  if (!existing.includes(SHEET_GASTO)) {
    requests.push({ addSheet: { properties: { title: SHEET_GASTO } } });
  }
  if (requests.length) {
    const res = await gFetch(`${SHEETS}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ requests }),
    });
    // Update IDs from newly created sheets
    const replies = res.replies || [];
    replies.forEach(r => {
      if (!r.addSheet) return;
      const p = r.addSheet.properties;
      if (p.title === SHEET_REND)  S.sheetMeta.rendSheetId  = p.sheetId;
      if (p.title === SHEET_GASTO) S.sheetMeta.gastoSheetId = p.sheetId;
    });
    // Write headers
    if (!existing.includes(SHEET_REND)) {
      await sheetsAppend(SHEET_REND, REND_COLS);
    }
    if (!existing.includes(SHEET_GASTO)) {
      await sheetsAppend(SHEET_GASTO, GASTO_COLS);
    }
  }
}

// ─── Drive API helpers ────────────────────────────────────────
async function ensureDriveFolder() {
  if (S.driveFolderId) return S.driveFolderId;
  const q = `name='${CONFIG.DRIVE_FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const r = await gFetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)`);
  if (r.files && r.files.length > 0) {
    S.driveFolderId = r.files[0].id;
    return S.driveFolderId;
  }
  const created = await gFetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    body: JSON.stringify({ name: CONFIG.DRIVE_FOLDER, mimeType: 'application/vnd.google-apps.folder' }),
  });
  S.driveFolderId = created.id;
  return S.driveFolderId;
}

async function uploadBoleta(file) {
  const folderId = await ensureDriveFolder();
  const metadata = { name: file.name, parents: [folderId] };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', file);
  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + S.token },
    body: form,
  });
  if (!res.ok) throw new Error('Error al subir el archivo a Drive.');
  return res.json(); // { id, webViewLink }
}

// ─── Data layer ───────────────────────────────────────────────
async function loadRendiciones() {
  const rows = await sheetsRead(SHEET_REND + '!A2:J');
  let all = rows.map(r => rowToObj(REND_COLS, r));
  if (!S.isAdmin) all = all.filter(r => r.email === S.user.email);
  S.rendiciones = all;
  return all;
}

async function loadGastos(rendicionId) {
  const rows = await sheetsRead(SHEET_GASTO + '!A2:I');
  S.gastos = rows.map(r => rowToObj(GASTO_COLS, r)).filter(g => g.rendicion_id === rendicionId);
  return S.gastos;
}

async function createRendicion(data) {
  const id = uid();
  const now = new Date().toISOString();
  const row = objToRow(REND_COLS, { ...data, id, email: S.user.email, nombre: S.user.name, estado: 'abierta', monto_total: 0, created_at: now, updated_at: now });
  await sheetsAppend(SHEET_REND, row);
  return id;
}

async function updateRendicionField(rendId, fields) {
  const rows = await sheetsRead(SHEET_REND + '!A2:J');
  const idx = rows.findIndex(r => r[0] === rendId);
  if (idx < 0) throw new Error('Rendición no encontrada');
  const rowNum = idx + 2; // 1-based, +1 for header
  const current = rowToObj(REND_COLS, rows[idx]);
  const updated  = { ...current, ...fields, updated_at: new Date().toISOString() };
  await sheetsUpdate(`${SHEET_REND}!A${rowNum}:J${rowNum}`, objToRow(REND_COLS, updated));
}

async function deleteRendicion(rendId) {
  // Delete all gastos first
  await deleteAllGastos(rendId);
  // Delete rendicion row
  const rows = await sheetsRead(SHEET_REND + '!A2:A');
  const idx = rows.findIndex(r => r[0] === rendId);
  if (idx >= 0) await sheetsDeleteRow(S.sheetMeta.rendSheetId, idx + 1); // +1 for header
}

async function addGasto(data) {
  const id  = uid();
  const now = new Date().toISOString();
  const row = objToRow(GASTO_COLS, { ...data, id, created_at: now });
  await sheetsAppend(SHEET_GASTO, row);
  await recalcTotal(data.rendicion_id);
  return id;
}

async function deleteGasto(gastoId, rendId) {
  const rows = await sheetsRead(SHEET_GASTO + '!A2:A');
  const idx  = rows.findIndex(r => r[0] === gastoId);
  if (idx >= 0) await sheetsDeleteRow(S.sheetMeta.gastoSheetId, idx + 1);
  await recalcTotal(rendId);
}

async function deleteAllGastos(rendId) {
  const rows = await sheetsRead(SHEET_GASTO + '!A2:B');
  const idxs = rows.map((r,i) => r[1] === rendId ? i : -1).filter(i => i >= 0).reverse();
  for (const idx of idxs) {
    await sheetsDeleteRow(S.sheetMeta.gastoSheetId, idx + 1);
  }
}

async function recalcTotal(rendId) {
  const gastos = await loadGastos(rendId);
  const total  = gastos.reduce((s, g) => s + parseFloat(g.monto || 0), 0);
  await updateRendicionField(rendId, { monto_total: total });
}

// ─── Navbar ───────────────────────────────────────────────────
function renderNavbar() {
  document.getElementById('navbar').innerHTML = `
    <nav style="background:var(--verde);color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.15)">
      <div style="max-width:1060px;margin:0 auto;padding:0 16px;height:56px;display:flex;align-items:center;gap:16px">
        <a href="#" onclick="navigate('dashboard')" style="color:#fff;font-weight:700;font-size:1.1rem;text-decoration:none">
          🧾 ${esc(CONFIG.APP_NAME)}
        </a>
        <a href="#" onclick="navigate('dashboard')" class="nav-lnk">Inicio</a>
        <a href="#" onclick="navigate('nueva')" class="nav-lnk">+ Nueva</a>
        ${S.isAdmin ? `<a href="#" onclick="navigate('admin')" class="nav-lnk">Usuarios</a>` : ''}
        <div style="margin-left:auto;display:flex;align-items:center;gap:12px">
          ${S.user?.picture ? `<img src="${esc(S.user.picture)}" style="width:32px;height:32px;border-radius:50%;border:2px solid rgba(255,255,255,.5)">` : ''}
          <span style="font-size:.85rem;opacity:.9">${esc(S.user?.name || '')}</span>
          <button onclick="signOut()" class="btn btn-sm" style="background:rgba(255,255,255,.15);color:#fff;border-color:rgba(255,255,255,.3)">Salir</button>
        </div>
      </div>
    </nav>
    <style>.nav-lnk{color:rgba(255,255,255,.85);font-size:.9rem;text-decoration:none;padding:4px 6px;border-radius:5px}.nav-lnk:hover{color:#fff;background:rgba(255,255,255,.12);text-decoration:none}</style>
  `;
}

// ─── Router ───────────────────────────────────────────────────
function navigate(screen, id) {
  window.scrollTo(0, 0);
  if (screen === 'dashboard')  renderDashboard();
  else if (screen === 'nueva') renderNueva();
  else if (screen === 'rendicion') renderRendicion(id);
}

// ─── Dashboard ────────────────────────────────────────────────
function renderDashboard() {
  const r = S.rendiciones;
  const total   = r.reduce((s,x) => s + parseFloat(x.monto_total||0), 0);
  const abiertas = r.filter(x => x.estado === 'abierta').length;
  const enviadas = r.filter(x => x.estado === 'enviada').length;

  document.getElementById('app-content').innerHTML = `
    <div class="d-flex justify-between align-center flex-wrap gap-2 mb-4">
      <h2 class="fw-bold">🧾 Mis Rendiciones</h2>
      <button class="btn btn-primary" onclick="navigate('nueva')">+ Nueva Rendición</button>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:24px">
      <div class="stat-card"><div class="stat-num">${r.length}</div><div class="stat-lbl">Rendiciones</div></div>
      <div class="stat-card"><div class="stat-num" style="color:#856404">${abiertas}</div><div class="stat-lbl">Abiertas</div></div>
      <div class="stat-card"><div class="stat-num" style="color:#055160">${enviadas}</div><div class="stat-lbl">Enviadas</div></div>
      <div class="stat-card"><div class="stat-num text-primary" style="font-size:1.4rem">${clp(total)}</div><div class="stat-lbl">Total acumulado</div></div>
    </div>

    ${r.length === 0
      ? `<div class="empty-state"><span class="icon">📭</span><p>No hay rendiciones.<br><a href="#" onclick="navigate('nueva')">Crear la primera →</a></p></div>`
      : `<div class="card">
          <div class="table-responsive">
            <table class="table">
              <thead><tr>
                <th>Título</th>
                ${S.isAdmin ? '<th class="hide-mobile">Usuario</th>' : ''}
                <th class="hide-mobile">Período</th>
                <th class="text-end">Total</th>
                <th class="text-center">Estado</th>
                <th class="text-end">Acciones</th>
              </tr></thead>
              <tbody>
              ${r.map(x => `
                <tr>
                  <td><a href="#" onclick="navigate('rendicion','${esc(x.id)}')" class="fw-semi">${esc(x.titulo)}</a></td>
                  ${S.isAdmin ? `<td class="hide-mobile"><small>${esc(x.nombre)}</small></td>` : ''}
                  <td class="hide-mobile text-muted small">${esc(x.periodo||'—')}</td>
                  <td class="text-end fw-bold">${clp(x.monto_total)}</td>
                  <td class="text-center">${badgeEstado(x.estado)}</td>
                  <td class="text-end">
                    <button class="btn btn-sm btn-outline-primary" onclick="navigate('rendicion','${esc(x.id)}')">Ver</button>
                    <button class="btn btn-sm btn-outline-success" onclick="exportExcel('${esc(x.id)}')" title="Excel">📊</button>
                    <button class="btn btn-sm btn-outline-secondary" onclick="exportPDF('${esc(x.id)}')" title="PDF">🖨️</button>
                  </td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`}
  `;
}

// ─── Nueva rendición ──────────────────────────────────────────
function renderNueva() {
  const anio = new Date().getFullYear();
  const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  const opsMeses = meses.flatMap(m => [`<option>${m} ${anio}</option>`, `<option>${m} ${anio-1}</option>`]).join('');

  document.getElementById('app-content').innerHTML = `
    <div style="max-width:560px;margin:0 auto">
      <p class="breadcrumb mb-2"><a href="#" onclick="navigate('dashboard')">Inicio</a> / Nueva Rendición</p>
      <h2 class="fw-bold mb-4">+ Nueva Rendición</h2>
      <div class="card">
        <div class="card-body">
          <form id="form-nueva" onsubmit="submitNueva(event)">
            <div class="mb-3">
              <label class="form-label">Título <span style="color:red">*</span></label>
              <input name="titulo" class="form-control" required autofocus placeholder="Ej: Visita terreno mayo 2025">
            </div>
            <div class="mb-3">
              <label class="form-label">Período</label>
              <select name="periodo" class="form-select">
                <option value="">— Sin período —</option>
                ${opsMeses}
              </select>
            </div>
            <div class="mb-4">
              <label class="form-label">Descripción</label>
              <textarea name="descripcion" class="form-control" rows="2" placeholder="Notas (opcional)"></textarea>
            </div>
            <div class="d-flex gap-2">
              <button type="submit" class="btn btn-primary w-100" id="btn-crear">Crear Rendición</button>
              <button type="button" class="btn btn-outline-secondary" onclick="navigate('dashboard')">Cancelar</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;
}

async function submitNueva(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-crear');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Creando…';
  try {
    const f = new FormData(e.target);
    const id = await createRendicion({ titulo: f.get('titulo'), descripcion: f.get('descripcion'), periodo: f.get('periodo') });
    await loadRendiciones();
    toast('Rendición creada. Agrega los gastos.');
    navigate('rendicion', id);
  } catch(err) {
    toast('Error: ' + err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Crear Rendición';
  }
}

// ─── Ver rendición ────────────────────────────────────────────
async function renderRendicion(id) {
  S.currentId = id;
  setLoading(true);
  try {
    await loadRendiciones();
    const rend = S.rendiciones.find(r => r.id === id) || (await reloadRendicionFromSheets(id));
    if (!rend) { navigate('dashboard'); return; }
    await loadGastos(id);
    _paintRendicion(rend);
  } catch(e) {
    toast('Error al cargar: ' + e.message, 'error');
  } finally {
    setLoading(false);
  }
}

async function reloadRendicionFromSheets(id) {
  const rows = await sheetsRead(SHEET_REND + '!A2:J');
  const row  = rows.find(r => r[0] === id);
  return row ? rowToObj(REND_COLS, row) : null;
}

function _paintRendicion(rend) {
  const editable = rend.estado === 'abierta';
  const myCat = CATEGORIAS.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');

  document.getElementById('app-content').innerHTML = `
    <p class="breadcrumb mb-2"><a href="#" onclick="navigate('dashboard')">Inicio</a> / ${esc(rend.titulo)}</p>

    <div class="d-flex justify-between align-center flex-wrap gap-2 mb-3">
      <div>
        <h2 class="fw-bold mb-1">${esc(rend.titulo)}</h2>
        <div class="d-flex gap-2 align-center flex-wrap">
          ${badgeEstado(rend.estado)}
          ${rend.periodo ? `<span class="badge badge-cat">📅 ${esc(rend.periodo)}</span>` : ''}
          ${S.isAdmin ? `<span class="text-muted small">por ${esc(rend.nombre)}</span>` : ''}
        </div>
        ${rend.descripcion ? `<p class="text-muted small mt-2">${esc(rend.descripcion)}</p>` : ''}
      </div>
      <div class="text-end">
        <div class="fw-bold text-primary" style="font-size:1.8rem">${clp(rend.monto_total)}</div>
        <div class="text-muted small">Total rendición</div>
      </div>
    </div>

    <!-- Acciones de estado -->
    <div class="d-flex flex-wrap gap-2 mb-4">
      ${editable && (S.isAdmin || rend.email === S.user.email) ? `
        <button class="btn btn-info" onclick="cambiarEstado('${esc(rend.id)}','enviada')"
                onclick2="if(!confirm('¿Enviar para revisión?'))return false">📤 Enviar para revisión</button>` : ''}
      ${S.isAdmin && rend.estado !== 'cerrada' ? `
        <button class="btn btn-success" onclick="cambiarEstado('${esc(rend.id)}','cerrada')">✅ Cerrar rendición</button>` : ''}
      ${S.isAdmin && rend.estado !== 'abierta' ? `
        <button class="btn btn-outline-secondary" onclick="cambiarEstado('${esc(rend.id)}','abierta')">↩ Reabrir</button>` : ''}
      <button class="btn btn-outline-success" onclick="exportExcel('${esc(rend.id)}')">📊 Excel</button>
      <button class="btn btn-outline-secondary" onclick="exportPDF('${esc(rend.id)}')">🖨️ PDF</button>
      ${editable || S.isAdmin ? `
        <button class="btn btn-outline-secondary ms-auto" onclick="showEditModal('${esc(rend.id)}')">✏️ Editar</button>
        <button class="btn btn-outline-danger" onclick="confirmDeleteRendicion('${esc(rend.id)}')">🗑</button>` : ''}
    </div>

    <!-- Tabla gastos -->
    <div class="card mb-4">
      <div class="card-header d-flex justify-between align-center">
        <span>💰 Gastos (${S.gastos.length})</span>
        ${editable ? `<button class="btn btn-sm btn-primary" onclick="document.getElementById('sec-add-gasto').scrollIntoView({behavior:'smooth'})">+ Agregar gasto</button>` : ''}
      </div>
      ${S.gastos.length === 0
        ? `<div class="empty-state"><span class="icon">📭</span><p>Sin gastos aún.</p></div>`
        : `<div class="table-responsive">
            <table class="table">
              <thead><tr>
                <th>Fecha</th><th>Categoría</th><th>Descripción</th>
                <th class="text-end">Monto</th><th class="text-center">Boleta</th>
                ${editable ? '<th></th>' : ''}
              </tr></thead>
              <tbody>
              ${S.gastos.map(g => `
                <tr>
                  <td class="text-nowrap">${fmtDate(g.fecha)}</td>
                  <td><span class="badge badge-cat">${esc(g.categoria)}</span></td>
                  <td>${esc(g.descripcion||'—')}</td>
                  <td class="text-end fw-semi">${clp(g.monto)}</td>
                  <td class="text-center">
                    ${g.boleta_drive_id
                      ? `<a href="https://drive.google.com/file/d/${esc(g.boleta_drive_id)}/view" target="_blank" class="btn btn-sm btn-outline-primary" title="${esc(g.boleta_nombre)}">📎</a>`
                      : '—'}
                  </td>
                  ${editable ? `<td><button class="btn btn-sm btn-outline-danger" onclick="confirmDeleteGasto('${esc(g.id)}','${esc(rend.id)}')">🗑</button></td>` : ''}
                </tr>`).join('')}
              </tbody>
              <tfoot><tr>
                <td colspan="${editable ? 3 : 3}" class="text-end fw-bold">TOTAL</td>
                <td class="text-end" style="font-size:1.1rem">${clp(rend.monto_total)}</td>
                <td></td>${editable ? '<td></td>' : ''}
              </tr></tfoot>
            </table>
          </div>`}
    </div>

    <!-- Formulario agregar gasto -->
    ${editable ? `
    <div class="card mb-4" id="sec-add-gasto">
      <div class="card-header" style="background:var(--verde);color:#fff">+ Agregar Gasto</div>
      <div class="card-body">
        <form id="form-gasto" onsubmit="submitGasto(event,'${esc(rend.id)}')">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px">
            <div>
              <label class="form-label">Fecha *</label>
              <input type="date" name="fecha" class="form-control" required value="${new Date().toISOString().slice(0,10)}">
            </div>
            <div>
              <label class="form-label">Categoría *</label>
              <select name="categoria" class="form-select" required>
                <option value="">— Seleccione —</option>${myCat}
              </select>
            </div>
            <div>
              <label class="form-label">Monto (CLP) *</label>
              <div class="input-group">
                <span class="input-group-text">$</span>
                <input type="text" name="monto" id="monto-input" class="form-control" required inputmode="numeric" placeholder="0">
              </div>
            </div>
            <div>
              <label class="form-label">Descripción</label>
              <input type="text" name="descripcion" class="form-control" placeholder="Detalle (opcional)">
            </div>
            <div style="grid-column:1/-1">
              <label class="form-label">Boleta / Comprobante</label>
              <input type="file" name="boleta" id="boleta-file" class="form-control" accept="image/*,application/pdf">
              <div class="form-text">JPG, PNG, WEBP o PDF. Se sube a Google Drive.</div>
              <img id="img-preview" src="" alt="preview">
            </div>
          </div>
          <div class="mt-3">
            <button type="submit" class="btn btn-primary" id="btn-add-gasto">Agregar Gasto</button>
          </div>
        </form>
      </div>
    </div>
    ` : ''}
  `;

  // Wire up image preview
  const fi = document.getElementById('boleta-file');
  const pi = document.getElementById('img-preview');
  if (fi && pi) {
    fi.addEventListener('change', () => {
      const f = fi.files[0];
      if (f && f.type.startsWith('image/')) {
        pi.src = URL.createObjectURL(f);
        pi.style.display = 'block';
      } else {
        pi.style.display = 'none';
      }
    });
  }

  // CLP formatter
  const mi = document.getElementById('monto-input');
  if (mi) {
    mi.addEventListener('blur', () => {
      const raw = parseInt(mi.value.replace(/\D/g,''), 10);
      if (!isNaN(raw)) mi.value = raw.toLocaleString('es-CL');
    });
  }
}

async function submitGasto(e, rendId) {
  e.preventDefault();
  const btn = document.getElementById('btn-add-gasto');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Subiendo…';

  try {
    const f = new FormData(e.target);
    const monto = parseFloat(String(f.get('monto')).replace(/\./g,'').replace(',','.'));
    if (isNaN(monto) || monto <= 0) throw new Error('Monto inválido.');

    let boleta_drive_id = '';
    let boleta_nombre   = '';
    const file = f.get('boleta');
    if (file && file.size > 0) {
      if (file.size > 15 * 1024 * 1024) throw new Error('El archivo supera 15 MB.');
      const uploaded = await uploadBoleta(file);
      boleta_drive_id = uploaded.id;
      boleta_nombre   = file.name;
    }

    await addGasto({
      rendicion_id: rendId,
      fecha: f.get('fecha'),
      categoria: f.get('categoria'),
      descripcion: f.get('descripcion'),
      monto,
      boleta_drive_id,
      boleta_nombre,
    });

    toast('Gasto agregado.');
    await renderRendicion(rendId);
  } catch(err) {
    toast('Error: ' + err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Agregar Gasto';
  }
}

async function cambiarEstado(rendId, estado) {
  if (estado === 'enviada' && !confirm('¿Enviar esta rendición para revisión? No podrás agregar más gastos.')) return;
  setLoading(true);
  try {
    await updateRendicionField(rendId, { estado });
    await loadRendiciones();
    toast('Estado actualizado a: ' + estado);
    await renderRendicion(rendId);
  } catch(e) {
    toast('Error: ' + e.message, 'error');
  } finally {
    setLoading(false);
  }
}

function confirmDeleteGasto(gastoId, rendId) {
  if (!confirm('¿Eliminar este gasto?')) return;
  setLoading(true);
  deleteGasto(gastoId, rendId)
    .then(() => { toast('Gasto eliminado.'); return renderRendicion(rendId); })
    .catch(e => toast('Error: ' + e.message, 'error'))
    .finally(() => setLoading(false));
}

function confirmDeleteRendicion(rendId) {
  if (!confirm('¿Eliminar esta rendición y todos sus gastos? No se puede deshacer.')) return;
  setLoading(true);
  deleteRendicion(rendId)
    .then(() => loadRendiciones())
    .then(() => { toast('Rendición eliminada.'); navigate('dashboard'); })
    .catch(e => toast('Error: ' + e.message, 'error'))
    .finally(() => setLoading(false));
}

// ─── Modal editar rendición ───────────────────────────────────
function showEditModal(rendId) {
  const rend = S.rendiciones.find(r => r.id === rendId);
  if (!rend) return;
  const anio = new Date().getFullYear();
  const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  const ops = [['','— Sin período —'], ...meses.flatMap(m => [[`${m} ${anio}`, `${m} ${anio}`],[`${m} ${anio-1}`, `${m} ${anio-1}`]])]
    .map(([v,l]) => `<option value="${esc(v)}" ${rend.periodo===v?'selected':''}>${esc(l)}</option>`).join('');

  showModal(`
    <div class="modal-header">
      <h5>✏️ Editar Rendición</h5>
      <button class="btn-close" onclick="closeModal()">×</button>
    </div>
    <form id="form-edit" onsubmit="submitEdit(event,'${esc(rendId)}')">
      <div class="modal-body">
        <div class="mb-3">
          <label class="form-label">Título</label>
          <input name="titulo" class="form-control" required value="${esc(rend.titulo)}">
        </div>
        <div class="mb-3">
          <label class="form-label">Período</label>
          <select name="periodo" class="form-select">${ops}</select>
        </div>
        <div class="mb-3">
          <label class="form-label">Descripción</label>
          <textarea name="descripcion" class="form-control" rows="2">${esc(rend.descripcion)}</textarea>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline-secondary" onclick="closeModal()">Cancelar</button>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </div>
    </form>
  `);
}

async function submitEdit(e, rendId) {
  e.preventDefault();
  const f = new FormData(e.target);
  setLoading(true);
  closeModal();
  try {
    await updateRendicionField(rendId, { titulo: f.get('titulo'), descripcion: f.get('descripcion'), periodo: f.get('periodo') });
    await loadRendiciones();
    toast('Rendición actualizada.');
    await renderRendicion(rendId);
  } catch(err) {
    toast('Error: ' + err.message, 'error');
  } finally {
    setLoading(false);
  }
}

// ─── Modal genérico ───────────────────────────────────────────
function showModal(html) {
  let bd = document.getElementById('modal-backdrop');
  if (!bd) {
    bd = document.createElement('div');
    bd.id = 'modal-backdrop';
    bd.className = 'modal-backdrop';
    bd.addEventListener('click', e => { if (e.target === bd) closeModal(); });
    document.body.appendChild(bd);
  }
  bd.innerHTML = `<div class="modal-box">${html}</div>`;
  bd.style.display = 'flex';
}

function closeModal() {
  const bd = document.getElementById('modal-backdrop');
  if (bd) bd.style.display = 'none';
}

// ─── Export Excel ─────────────────────────────────────────────
async function exportExcel(rendId) {
  setLoading(true);
  try {
    await loadRendiciones();
    const rend   = S.rendiciones.find(r => r.id === rendId);
    const gastos = await loadGastos(rendId);

    const esc2 = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;');
    const rows  = gastos.map((g,i) => `
      <tr style="background:${i%2?'#f9f9f9':'#fff'}">
        <td>${i+1}</td><td>${fmtDate(g.fecha)}</td><td>${esc2(g.categoria)}</td>
        <td>${esc2(g.descripcion||'')}</td>
        <td align="right" x:num>${parseFloat(g.monto||0).toFixed(0)}</td>
        <td align="center">${g.boleta_drive_id?'Sí':'No'}</td>
      </tr>`).join('');

    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8">
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Rendicion</x:Name></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head><body>
<table border="1" style="border-collapse:collapse;font-family:Arial;font-size:11pt">
  <tr><td colspan="6" style="background:#1a472a;color:white;font-size:13pt;font-weight:bold;padding:8px">${esc2(rend?.titulo||'Rendición')}</td></tr>
  <tr><td colspan="3" style="background:#f0f0f0;padding:4px"><b>Responsable:</b> ${esc2(rend?.nombre||'')}</td>
      <td colspan="3" style="background:#f0f0f0;padding:4px"><b>Período:</b> ${esc2(rend?.periodo||'—')}</td></tr>
  <tr><td colspan="3" style="background:#f0f0f0;padding:4px"><b>Estado:</b> ${esc2(rend?.estado||'')}</td>
      <td colspan="3" style="background:#f0f0f0;padding:4px"><b>Exportado:</b> ${new Date().toLocaleString('es-CL')}</td></tr>
  <tr><td colspan="6"></td></tr>
  <tr style="background:#2d6a4f;color:white;font-weight:bold">
    <td>N°</td><td>Fecha</td><td>Categoría</td><td>Descripción</td><td align="right">Monto CLP</td><td align="center">Boleta</td>
  </tr>
  ${rows}
  <tr style="background:#1a472a;color:white;font-weight:bold">
    <td colspan="4" align="right">TOTAL RENDICIÓN</td>
    <td align="right" x:num>${parseFloat(rend?.monto_total||0).toFixed(0)}</td><td></td>
  </tr>
</table></body></html>`;

    const blob = new Blob(['﻿' + html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Rendicion_${(rend?.titulo||'export').replace(/[^a-zA-Z0-9]/g,'_')}_${new Date().toISOString().slice(0,10)}.xls`;
    a.click();
  } catch(e) {
    toast('Error al exportar: ' + e.message, 'error');
  } finally {
    setLoading(false);
  }
}

// ─── Export PDF (ventana de impresión) ───────────────────────
async function exportPDF(rendId) {
  setLoading(true);
  try {
    await loadRendiciones();
    const rend   = S.rendiciones.find(r => r.id === rendId);
    const gastos = await loadGastos(rendId);

    // Resumen por categoría
    const porCat = {};
    gastos.forEach(g => { porCat[g.categoria] = (porCat[g.categoria]||0) + parseFloat(g.monto||0); });
    const catRows = Object.entries(porCat).sort((a,b)=>b[1]-a[1])
      .map(([c,m]) => `<tr><td>${esc(c)}</td><td style="text-align:right">${clp(m)}</td><td style="text-align:right">${rend.monto_total>0?(m/parseFloat(rend.monto_total)*100).toFixed(1):'0'}%</td></tr>`).join('');

    const gastoRows = gastos.map((g,i) => `
      <tr style="background:${i%2?'#f9fffe':'#fff'}">
        <td style="text-align:center">${i+1}</td>
        <td>${fmtDate(g.fecha)}</td><td>${esc(g.categoria)}</td>
        <td>${esc(g.descripcion||'—')}</td>
        <td style="text-align:right">${clp(g.monto)}</td>
        <td style="text-align:center">${g.boleta_drive_id?'✓':'—'}</td>
      </tr>`).join('');

    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<title>Rendición — ${esc(rend?.titulo||'')}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;font-size:10pt;color:#222;background:#fff}
.header{background:#1a472a;color:#fff;padding:16px 20px;border-radius:6px 6px 0 0}
.header h1{font-size:14pt;margin-bottom:4px}.meta{background:#f0f7f0;border:1px solid #c8e6c9;border-top:none;padding:10px 20px;display:flex;flex-wrap:wrap;gap:24px}
.meta .it label{font-size:8pt;text-transform:uppercase;color:#555;display:block}.meta .it span{font-weight:700;font-size:11pt}
h2{margin:16px 0 6px;font-size:11pt;color:#1a472a;border-bottom:2px solid #1a472a;padding-bottom:3px}
table{width:100%;border-collapse:collapse;margin-bottom:16px}
th{background:#2d6a4f;color:#fff;padding:6px 8px;font-size:9pt;text-align:left}
td{padding:5px 8px;border-bottom:1px solid #eee;font-size:9pt}
.tot td{background:#1a472a!important;color:#fff;font-weight:700}
.firmas{margin-top:32px;display:flex;gap:40px}
.firma{flex:1;border-top:1px solid #333;padding-top:6px;text-align:center;font-size:8pt;color:#666}
.footer{margin-top:20px;font-size:7pt;color:#aaa;text-align:center}
@media print{.no-print{display:none}}
</style></head><body>
<button class="no-print" onclick="window.print()" style="position:fixed;top:16px;right:16px;background:#1a472a;color:#fff;border:none;padding:10px 20px;border-radius:6px;cursor:pointer;font-size:13pt">🖨️ Imprimir / PDF</button>
<div class="header"><h1>${esc(rend?.titulo||'Rendición')}</h1><div style="font-size:9pt;opacity:.85">${esc(CONFIG.APP_NAME)}</div></div>
<div class="meta">
  <div class="it"><label>Responsable</label><span>${esc(rend?.nombre||'')}</span></div>
  <div class="it"><label>Período</label><span>${esc(rend?.periodo||'—')}</span></div>
  <div class="it"><label>Estado</label><span>${esc((rend?.estado||'').charAt(0).toUpperCase()+(rend?.estado||'').slice(1))}</span></div>
  <div class="it"><label>Total</label><span style="font-size:14pt;color:#1a472a">${clp(rend?.monto_total)}</span></div>
  <div class="it"><label>Emisión</label><span>${new Date().toLocaleDateString('es-CL')}</span></div>
</div>
${rend?.descripcion ? `<p style="margin:10px 0;padding:8px 12px;background:#fffde7;border-left:4px solid #f9a825;font-size:9pt">${esc(rend.descripcion)}</p>` : ''}
<h2>Detalle de Gastos</h2>
<table><thead><tr><th>N°</th><th>Fecha</th><th>Categoría</th><th>Descripción</th><th style="text-align:right">Monto CLP</th><th style="text-align:center">Boleta</th></tr></thead>
<tbody>${gastoRows}</tbody>
<tfoot><tr class="tot"><td colspan="4" style="text-align:right">TOTAL</td><td style="text-align:right">${clp(rend?.monto_total)}</td><td></td></tr></tfoot></table>
${Object.keys(porCat).length ? `<h2>Resumen por Categoría</h2><table style="max-width:420px"><thead><tr><th>Categoría</th><th style="text-align:right">Total</th><th style="text-align:right">%</th></tr></thead><tbody>${catRows}</tbody><tfoot><tr class="tot"><td>TOTAL</td><td style="text-align:right">${clp(rend?.monto_total)}</td><td style="text-align:right">100%</td></tr></tfoot></table>` : ''}
<div class="firmas">
  <div class="firma">${esc(rend?.nombre||'')}<br>Responsable</div>
  <div class="firma">&nbsp;<br>Jefatura / Aprobador</div>
  <div class="firma">&nbsp;<br>Contabilidad</div>
</div>
<div class="footer">Generado el ${new Date().toLocaleString('es-CL')} · ${esc(CONFIG.APP_NAME)}</div>
</body></html>`);
    win.document.close();
  } catch(e) {
    toast('Error al generar PDF: ' + e.message, 'error');
  } finally {
    setLoading(false);
  }
}

// ─── Setup screen (primera vez) ───────────────────────────────
function renderSetupScreen() {
  document.getElementById('screen-setup').innerHTML = `
    <div class="setup-card">
      <div class="setup-header">
        <h2 style="font-size:1.2rem;font-weight:700">⚙️ Configuración inicial</h2>
        <p style="font-size:.85rem;opacity:.85;margin-top:4px">El SPREADSHEET_ID no está configurado en config.js</p>
      </div>
      <div class="card-body" style="padding:24px">
        <p class="mb-3">Para comenzar necesitas:</p>
        <ol style="padding-left:20px;line-height:2">
          <li>Crear una <strong>Hoja de cálculo de Google</strong></li>
          <li>Compartirla con todos los usuarios del equipo (Editor)</li>
          <li>Copiar el ID de la URL: <code>docs.google.com/spreadsheets/d/<strong>[ESTE_ID]</strong>/edit</code></li>
          <li>Pegarlo en <code>config.js</code> como <code>SPREADSHEET_ID</code></li>
          <li>También configura tu <code>CLIENT_ID</code> de Google Cloud Console</li>
        </ol>
        <p class="mt-3 text-muted small">Habilita las APIs: Google Sheets API y Google Drive API en tu proyecto de Google Cloud.</p>
        <button class="btn btn-outline-secondary mt-3" onclick="signOut()">← Volver al login</button>
      </div>
    </div>
  `;
}

// ─── Init ─────────────────────────────────────────────────────
window.addEventListener('load', () => {
  showScreen('screen-login');
  renderSetupScreen();
  google.accounts.id.initialize({ client_id: CONFIG.CLIENT_ID, callback: () => {} });
  initAuth();
});
