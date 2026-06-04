<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/layout.php';

check_setup();
requerir_login();

$user  = usuario_actual();
$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    validar_csrf();
    $titulo      = trim($_POST['titulo'] ?? '');
    $descripcion = trim($_POST['descripcion'] ?? '');
    $periodo     = trim($_POST['periodo'] ?? '');

    if (!$titulo) {
        $error = 'El título es obligatorio.';
    } else {
        $id = db_execute(
            "INSERT INTO rendiciones (usuario_id, titulo, descripcion, periodo) VALUES (?,?,?,?)",
            [$user['id'], $titulo, $descripcion, $periodo]
        );
        flash_set('ok', 'Rendición creada. Ahora puedes agregar gastos.');
        header("Location: rendicion.php?id=$id");
        exit;
    }
}

$meses = [
    'Enero','Febrero','Marzo','Abril','Mayo','Junio',
    'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre',
];
$anio_actual = (int)date('Y');

page_open('Nueva Rendición');
?>

<div class="row justify-content-center">
  <div class="col-md-7 col-lg-6">
    <h2 class="fw-bold mb-4"><i class="bi bi-plus-circle-fill text-primary"></i> Nueva Rendición</h2>

    <?php if ($error): ?><?= alerta($error, 'danger') ?><?php endif; ?>

    <div class="card shadow-sm">
      <div class="card-body p-4">
        <form method="post">
          <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">

          <div class="mb-3">
            <label class="form-label fw-semibold">Título <span class="text-danger">*</span></label>
            <input type="text" name="titulo" class="form-control" required autofocus
                   value="<?= h($_POST['titulo'] ?? '') ?>"
                   placeholder="Ej: Visita terreno Los Andes mayo 2025">
          </div>

          <div class="mb-3">
            <label class="form-label fw-semibold">Período</label>
            <div class="input-group">
              <select name="periodo" class="form-select">
                <option value="">— Sin período —</option>
                <?php foreach ($meses as $i => $mes):
                    $val = $mes . ' ' . $anio_actual;
                    $sel = (($_POST['periodo'] ?? '') === $val) ? 'selected' : '';
                ?>
                  <option value="<?= h($val) ?>" <?= $sel ?>><?= $mes ?> <?= $anio_actual ?></option>
                <?php endforeach; ?>
                <?php foreach ($meses as $i => $mes):
                    $val = $mes . ' ' . ($anio_actual - 1);
                    $sel = (($_POST['periodo'] ?? '') === $val) ? 'selected' : '';
                ?>
                  <option value="<?= h($val) ?>" <?= $sel ?>><?= $mes ?> <?= ($anio_actual - 1) ?></option>
                <?php endforeach; ?>
              </select>
            </div>
            <div class="form-text">Mes y año al que corresponden los gastos.</div>
          </div>

          <div class="mb-4">
            <label class="form-label fw-semibold">Descripción</label>
            <textarea name="descripcion" class="form-control" rows="3"
                      placeholder="Notas u observaciones (opcional)"><?= h($_POST['descripcion'] ?? '') ?></textarea>
          </div>

          <div class="d-flex gap-2">
            <button type="submit" class="btn btn-primary flex-grow-1 py-2">
              <i class="bi bi-check-circle-fill"></i> Crear Rendición
            </button>
            <a href="index.php" class="btn btn-outline-secondary">Cancelar</a>
          </div>
        </form>
      </div>
    </div>
  </div>
</div>

<?php page_close(); ?>
