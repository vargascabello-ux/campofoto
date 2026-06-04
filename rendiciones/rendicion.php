<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/layout.php';

check_setup();
requerir_login();

$user = usuario_actual();
$id   = (int)($_GET['id'] ?? 0);
$rend = db_row("SELECT r.*, u.nombre AS usuario_nombre FROM rendiciones r JOIN usuarios u ON u.id=r.usuario_id WHERE r.id=?", [$id]);

if (!$rend || (!es_admin() && $rend['usuario_id'] != $user['id'])) {
    header('Location: index.php');
    exit;
}

$error = '';
$ok    = flash_get('ok');
$err   = flash_get('err');

// Handle POST: add gasto or change status
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    validar_csrf();
    $action = $_POST['action'] ?? '';

    if ($action === 'add_gasto' && $rend['estado'] === 'abierta') {
        $fecha       = $_POST['fecha'] ?? '';
        $categoria   = $_POST['categoria'] ?? '';
        $descripcion = trim($_POST['descripcion'] ?? '');
        $monto_str   = str_replace(['.', ','], ['', '.'], $_POST['monto'] ?? '');
        $monto       = (float)$monto_str;

        if (!$fecha || !$categoria || $monto <= 0) {
            $error = 'Fecha, categoría y monto son obligatorios.';
        } else {
            $boleta_archivo = null;
            $boleta_nombre  = null;
            $boleta_mime    = null;

            if (!empty($_FILES['boleta']['name'])) {
                $file = $_FILES['boleta'];
                if ($file['error'] !== UPLOAD_ERR_OK) {
                    $error = 'Error al subir el archivo.';
                } elseif ($file['size'] > MAX_UPLOAD_BYTES) {
                    $error = 'El archivo supera el límite de ' . (MAX_UPLOAD_BYTES / 1024 / 1024) . ' MB.';
                } else {
                    $allowed_mime = ['image/jpeg','image/png','image/gif','image/webp','application/pdf'];
                    $mime = mime_content_type($file['tmp_name']);
                    if (!in_array($mime, $allowed_mime, true)) {
                        $error = 'Solo se permiten imágenes (JPG, PNG, WEBP) o PDF.';
                    } else {
                        $ext            = pathinfo($file['name'], PATHINFO_EXTENSION);
                        $boleta_archivo = uniqid('boleta_', true) . '.' . $ext;
                        $boleta_nombre  = $file['name'];
                        $boleta_mime    = $mime;
                        if (!move_uploaded_file($file['tmp_name'], UPLOAD_DIR . $boleta_archivo)) {
                            $error = 'No se pudo guardar el archivo.';
                            $boleta_archivo = null;
                        }
                    }
                }
            }

            if (!$error) {
                db_execute(
                    "INSERT INTO gastos (rendicion_id, fecha, categoria, descripcion, monto, boleta_archivo, boleta_nombre, boleta_mime)
                     VALUES (?,?,?,?,?,?,?,?)",
                    [$id, $fecha, $categoria, $descripcion, $monto, $boleta_archivo, $boleta_nombre, $boleta_mime]
                );
                recalcular_total($id);
                flash_set('ok', 'Gasto agregado correctamente.');
                header("Location: rendicion.php?id=$id");
                exit;
            }
        }
    } elseif ($action === 'cambiar_estado') {
        $nuevo = $_POST['nuevo_estado'] ?? '';
        $permitidos = es_admin()
            ? ['abierta','enviada','cerrada']
            : ['enviada'];
        if (in_array($nuevo, $permitidos, true)) {
            db_execute("UPDATE rendiciones SET estado=?, updated_at=datetime('now','localtime') WHERE id=?", [$nuevo, $id]);
            flash_set('ok', 'Estado actualizado.');
            header("Location: rendicion.php?id=$id");
            exit;
        }
    } elseif ($action === 'editar_rendicion' && (es_admin() || $rend['usuario_id'] == $user['id'])) {
        $titulo      = trim($_POST['titulo'] ?? '');
        $descripcion = trim($_POST['descripcion'] ?? '');
        $periodo     = trim($_POST['periodo'] ?? '');
        if ($titulo) {
            db_execute(
                "UPDATE rendiciones SET titulo=?, descripcion=?, periodo=?, updated_at=datetime('now','localtime') WHERE id=?",
                [$titulo, $descripcion, $periodo, $id]
            );
            flash_set('ok', 'Rendición actualizada.');
            header("Location: rendicion.php?id=$id");
            exit;
        }
    }
}

// Reload after possible inline changes
$rend  = db_row("SELECT r.*, u.nombre AS usuario_nombre FROM rendiciones r JOIN usuarios u ON u.id=r.usuario_id WHERE r.id=?", [$id]);
$gastos = db_query("SELECT * FROM gastos WHERE rendicion_id=? ORDER BY fecha ASC, id ASC", [$id]);

page_open('Rendición: ' . $rend['titulo']);
?>

<?php if ($ok): ?><?= alerta($ok) ?><?php endif; ?>
<?php if ($err): ?><?= alerta($err, 'danger') ?><?php endif; ?>
<?php if ($error): ?><?= alerta($error, 'danger') ?><?php endif; ?>

<!-- Header de la rendición -->
<div class="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-4">
  <div>
    <nav aria-label="breadcrumb">
      <ol class="breadcrumb">
        <li class="breadcrumb-item"><a href="index.php">Inicio</a></li>
        <li class="breadcrumb-item active"><?= h($rend['titulo']) ?></li>
      </ol>
    </nav>
    <h2 class="fw-bold mb-1"><?= h($rend['titulo']) ?></h2>
    <div class="d-flex gap-2 align-items-center flex-wrap">
      <?= badge_estado($rend['estado']) ?>
      <?php if ($rend['periodo']): ?>
        <span class="badge bg-light text-dark border"><i class="bi bi-calendar3"></i> <?= h($rend['periodo']) ?></span>
      <?php endif; ?>
      <small class="text-muted">por <?= h($rend['usuario_nombre']) ?></small>
    </div>
    <?php if ($rend['descripcion']): ?>
      <p class="text-muted mt-2 mb-0"><?= h($rend['descripcion']) ?></p>
    <?php endif; ?>
  </div>
  <div class="text-end">
    <div class="fs-2 fw-bold text-primary"><?= fmt_clp($rend['monto_total']) ?></div>
    <div class="text-muted small">Total rendición</div>
  </div>
</div>

<!-- Acciones de estado -->
<div class="d-flex flex-wrap gap-2 mb-4">
  <?php if ($rend['estado'] === 'abierta' && ($rend['usuario_id'] == $user['id'] || es_admin())): ?>
    <form method="post" class="d-inline"
          onsubmit="return confirm('¿Enviar esta rendición para revisión? No podrás agregar más gastos.')">
      <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
      <input type="hidden" name="action" value="cambiar_estado">
      <input type="hidden" name="nuevo_estado" value="enviada">
      <button class="btn btn-info text-white">
        <i class="bi bi-send-fill"></i> Enviar para revisión
      </button>
    </form>
  <?php endif; ?>
  <?php if (es_admin() && $rend['estado'] !== 'cerrada'): ?>
    <form method="post" class="d-inline">
      <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
      <input type="hidden" name="action" value="cambiar_estado">
      <input type="hidden" name="nuevo_estado" value="cerrada">
      <button class="btn btn-success"><i class="bi bi-check2-all"></i> Cerrar rendición</button>
    </form>
    <?php if ($rend['estado'] !== 'abierta'): ?>
    <form method="post" class="d-inline">
      <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
      <input type="hidden" name="action" value="cambiar_estado">
      <input type="hidden" name="nuevo_estado" value="abierta">
      <button class="btn btn-outline-warning">
        <i class="bi bi-arrow-counterclockwise"></i> Reabrir
      </button>
    </form>
    <?php endif; ?>
  <?php endif; ?>
  <a href="exportar_excel.php?id=<?= $id ?>" class="btn btn-outline-success">
    <i class="bi bi-file-earmark-spreadsheet-fill"></i> Excel
  </a>
  <a href="exportar_pdf.php?id=<?= $id ?>" class="btn btn-outline-secondary" target="_blank">
    <i class="bi bi-file-earmark-pdf-fill"></i> PDF
  </a>
  <?php if (es_admin() || ($rend['estado'] === 'abierta' && $rend['usuario_id'] == $user['id'])): ?>
  <button class="btn btn-outline-secondary ms-auto" data-bs-toggle="modal" data-bs-target="#editModal">
    <i class="bi bi-pencil-fill"></i> Editar
  </button>
  <form method="post" class="d-inline"
        onsubmit="return confirm('¿Eliminar esta rendición y todos sus gastos? Esta acción no se puede deshacer.')">
    <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
    <input type="hidden" name="action" value="eliminar_rendicion">
    <button class="btn btn-outline-danger" formaction="eliminar_rendicion.php?id=<?= $id ?>">
      <i class="bi bi-trash3-fill"></i>
    </button>
  </form>
  <?php endif; ?>
</div>

<!-- Tabla de gastos -->
<div class="card shadow-sm mb-4">
  <div class="card-header d-flex justify-content-between align-items-center">
    <span class="fw-semibold"><i class="bi bi-list-ul"></i> Gastos (<?= count($gastos) ?>)</span>
    <?php if ($rend['estado'] === 'abierta'): ?>
      <a href="#agregar-gasto" class="btn btn-sm btn-primary">
        <i class="bi bi-plus-lg"></i> Agregar gasto
      </a>
    <?php endif; ?>
  </div>
  <?php if (!$gastos): ?>
    <div class="card-body text-center text-muted py-5">
      <i class="bi bi-inbox fs-1 d-block mb-2"></i>
      No hay gastos. Agrega el primero abajo.
    </div>
  <?php else: ?>
  <div class="table-responsive">
    <table class="table table-hover align-middle mb-0">
      <thead class="table-light">
        <tr>
          <th>Fecha</th>
          <th>Categoría</th>
          <th>Descripción</th>
          <th class="text-end">Monto</th>
          <th class="text-center">Boleta</th>
          <?php if ($rend['estado'] === 'abierta'): ?><th></th><?php endif; ?>
        </tr>
      </thead>
      <tbody>
      <?php foreach ($gastos as $g): ?>
        <tr>
          <td class="text-nowrap"><?= h(date('d/m/Y', strtotime($g['fecha']))) ?></td>
          <td><span class="badge bg-secondary"><?= h($g['categoria']) ?></span></td>
          <td><?= h($g['descripcion'] ?: '—') ?></td>
          <td class="text-end fw-semibold"><?= fmt_clp($g['monto']) ?></td>
          <td class="text-center">
            <?php if ($g['boleta_archivo']): ?>
              <a href="view_boleta.php?id=<?= $g['id'] ?>" target="_blank"
                 class="btn btn-sm btn-outline-primary" title="<?= h($g['boleta_nombre']) ?>">
                <i class="bi bi-<?= str_contains($g['boleta_mime'] ?? '', 'pdf') ? 'file-earmark-pdf' : 'image' ?>"></i>
              </a>
            <?php else: ?>
              <span class="text-muted">—</span>
            <?php endif; ?>
          </td>
          <?php if ($rend['estado'] === 'abierta'): ?>
          <td>
            <form method="post" action="eliminar_gasto.php"
                  onsubmit="return confirm('¿Eliminar este gasto?')">
              <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
              <input type="hidden" name="gasto_id" value="<?= $g['id'] ?>">
              <input type="hidden" name="rendicion_id" value="<?= $id ?>">
              <button class="btn btn-sm btn-outline-danger">
                <i class="bi bi-trash3"></i>
              </button>
            </form>
          </td>
          <?php endif; ?>
        </tr>
      <?php endforeach; ?>
      </tbody>
      <tfoot class="table-light">
        <tr>
          <td colspan="<?= $rend['estado']==='abierta'?'3':'3' ?>" class="fw-bold text-end" colspan="3">TOTAL</td>
          <td class="text-end fw-bold fs-5 text-primary"><?= fmt_clp($rend['monto_total']) ?></td>
          <td><?php if ($rend['estado']==='abierta'): ?><td><?php endif; ?></td>
        </tr>
      </tfoot>
    </table>
  </div>
  <?php endif; ?>
</div>

<!-- Formulario agregar gasto -->
<?php if ($rend['estado'] === 'abierta'): ?>
<div id="agregar-gasto" class="card shadow-sm mb-4">
  <div class="card-header bg-primary text-white">
    <i class="bi bi-plus-circle-fill"></i> Agregar Gasto
  </div>
  <div class="card-body p-4">
    <form method="post" enctype="multipart/form-data">
      <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
      <input type="hidden" name="action" value="add_gasto">

      <div class="row g-3">
        <div class="col-sm-6 col-md-4">
          <label class="form-label fw-semibold">Fecha <span class="text-danger">*</span></label>
          <input type="date" name="fecha" class="form-control" required
                 value="<?= h($_POST['fecha'] ?? date('Y-m-d')) ?>">
        </div>
        <div class="col-sm-6 col-md-4">
          <label class="form-label fw-semibold">Categoría <span class="text-danger">*</span></label>
          <select name="categoria" class="form-select" required>
            <option value="">— Seleccione —</option>
            <?php foreach ($GLOBALS['CATEGORIAS'] as $cat): ?>
              <option value="<?= h($cat) ?>" <?= (($_POST['categoria']??'')===$cat)?'selected':'' ?>>
                <?= h($cat) ?>
              </option>
            <?php endforeach; ?>
          </select>
        </div>
        <div class="col-sm-6 col-md-4">
          <label class="form-label fw-semibold">Monto (CLP) <span class="text-danger">*</span></label>
          <div class="input-group">
            <span class="input-group-text">$</span>
            <input type="text" name="monto" class="form-control" required
                   id="monto-input" inputmode="numeric"
                   value="<?= h($_POST['monto'] ?? '') ?>" placeholder="0">
          </div>
        </div>
        <div class="col-sm-6 col-md-6">
          <label class="form-label fw-semibold">Descripción</label>
          <input type="text" name="descripcion" class="form-control"
                 value="<?= h($_POST['descripcion'] ?? '') ?>"
                 placeholder="Detalle del gasto (opcional)">
        </div>
        <div class="col-sm-12 col-md-6">
          <label class="form-label fw-semibold">Boleta / Comprobante</label>
          <input type="file" name="boleta" class="form-control" id="boleta-file"
                 accept="image/jpeg,image/png,image/webp,image/gif,application/pdf">
          <div class="form-text">JPG, PNG, WEBP o PDF. Máx <?= MAX_UPLOAD_BYTES/1024/1024 ?> MB.</div>
        </div>
      </div>

      <!-- Preview de imagen -->
      <div id="preview-container" class="mt-3 d-none">
        <img id="preview-img" src="" alt="Preview" class="img-thumbnail" style="max-height:200px">
      </div>

      <div class="mt-4">
        <button type="submit" class="btn btn-primary px-4">
          <i class="bi bi-plus-circle-fill"></i> Agregar Gasto
        </button>
      </div>
    </form>
  </div>
</div>
<?php endif; ?>

<!-- Modal editar rendición -->
<div class="modal fade" id="editModal" tabindex="-1">
  <div class="modal-dialog">
    <div class="modal-content">
      <div class="modal-header">
        <h5 class="modal-title"><i class="bi bi-pencil-fill"></i> Editar Rendición</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
      </div>
      <form method="post">
        <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
        <input type="hidden" name="action" value="editar_rendicion">
        <div class="modal-body">
          <div class="mb-3">
            <label class="form-label fw-semibold">Título</label>
            <input type="text" name="titulo" class="form-control" required value="<?= h($rend['titulo']) ?>">
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Período</label>
            <input type="text" name="periodo" class="form-control" value="<?= h($rend['periodo']) ?>">
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Descripción</label>
            <textarea name="descripcion" class="form-control" rows="3"><?= h($rend['descripcion']) ?></textarea>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancelar</button>
          <button type="submit" class="btn btn-primary">Guardar cambios</button>
        </div>
      </form>
    </div>
  </div>
</div>

<?php page_close(); ?>
