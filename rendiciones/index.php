<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/layout.php';

check_setup();
requerir_login();

$user = usuario_actual();
$ok   = flash_get('ok');
$err  = flash_get('err');

// Admin ve todas; usuario ve las propias
if (es_admin()) {
    $rendiciones = db_query("
        SELECT r.*, u.nombre AS usuario_nombre
        FROM rendiciones r
        JOIN usuarios u ON u.id = r.usuario_id
        ORDER BY r.updated_at DESC
    ");
} else {
    $rendiciones = db_query("
        SELECT r.*, u.nombre AS usuario_nombre
        FROM rendiciones r
        JOIN usuarios u ON u.id = r.usuario_id
        WHERE r.usuario_id = ?
        ORDER BY r.updated_at DESC
    ", [$user['id']]);
}

// Stats
$total_monto  = array_sum(array_column($rendiciones, 'monto_total'));
$total_count  = count($rendiciones);
$abiertas     = count(array_filter($rendiciones, fn($r) => $r['estado'] === 'abierta'));
$enviadas     = count(array_filter($rendiciones, fn($r) => $r['estado'] === 'enviada'));

page_open('Inicio');
?>

<?php if ($ok): ?><?= alerta($ok) ?><?php endif; ?>
<?php if ($err): ?><?= alerta($err, 'danger') ?><?php endif; ?>

<div class="d-flex justify-content-between align-items-center mb-4">
  <h2 class="fw-bold mb-0"><i class="bi bi-receipt-cutoff text-primary"></i> Mis Rendiciones</h2>
  <a href="nueva.php" class="btn btn-primary">
    <i class="bi bi-plus-circle-fill"></i> Nueva Rendición
  </a>
</div>

<!-- Stats row -->
<div class="row g-3 mb-4">
  <div class="col-6 col-md-3">
    <div class="card stat-card h-100">
      <div class="card-body text-center">
        <div class="stat-number"><?= $total_count ?></div>
        <div class="stat-label">Rendiciones</div>
      </div>
    </div>
  </div>
  <div class="col-6 col-md-3">
    <div class="card stat-card h-100">
      <div class="card-body text-center">
        <div class="stat-number text-warning"><?= $abiertas ?></div>
        <div class="stat-label">Abiertas</div>
      </div>
    </div>
  </div>
  <div class="col-6 col-md-3">
    <div class="card stat-card h-100">
      <div class="card-body text-center">
        <div class="stat-number text-info"><?= $enviadas ?></div>
        <div class="stat-label">Enviadas</div>
      </div>
    </div>
  </div>
  <div class="col-6 col-md-3">
    <div class="card stat-card h-100">
      <div class="card-body text-center">
        <div class="stat-number text-primary"><?= fmt_clp($total_monto) ?></div>
        <div class="stat-label">Total acumulado</div>
      </div>
    </div>
  </div>
</div>

<?php if (!$rendiciones): ?>
  <div class="text-center py-5 text-muted">
    <i class="bi bi-inbox fs-1 d-block mb-3"></i>
    <p>No hay rendiciones aún.<br>
       <a href="nueva.php">Crear la primera rendición &rarr;</a></p>
  </div>
<?php else: ?>
  <div class="card shadow-sm">
    <div class="table-responsive">
      <table class="table table-hover align-middle mb-0">
        <thead class="table-light">
          <tr>
            <th>Título</th>
            <?php if (es_admin()): ?><th>Usuario</th><?php endif; ?>
            <th>Período</th>
            <th class="text-end">Total</th>
            <th class="text-center">Estado</th>
            <th class="text-center">Gastos</th>
            <th class="text-end">Acciones</th>
          </tr>
        </thead>
        <tbody>
        <?php foreach ($rendiciones as $r):
            $ng = db_row("SELECT COUNT(*) n FROM gastos WHERE rendicion_id=?", [$r['id']]);
        ?>
          <tr>
            <td>
              <a href="rendicion.php?id=<?= $r['id'] ?>" class="fw-semibold text-decoration-none">
                <?= h($r['titulo']) ?>
              </a>
              <?php if ($r['descripcion']): ?>
                <br><small class="text-muted"><?= h($r['descripcion']) ?></small>
              <?php endif; ?>
            </td>
            <?php if (es_admin()): ?>
              <td><small><?= h($r['usuario_nombre']) ?></small></td>
            <?php endif; ?>
            <td><?= h($r['periodo'] ?: '—') ?></td>
            <td class="text-end fw-bold"><?= fmt_clp($r['monto_total']) ?></td>
            <td class="text-center"><?= badge_estado($r['estado']) ?></td>
            <td class="text-center"><span class="badge bg-secondary"><?= $ng['n'] ?></span></td>
            <td class="text-end">
              <a href="rendicion.php?id=<?= $r['id'] ?>" class="btn btn-sm btn-outline-primary">
                <i class="bi bi-eye"></i>
              </a>
              <a href="exportar_excel.php?id=<?= $r['id'] ?>" class="btn btn-sm btn-outline-success" title="Exportar Excel">
                <i class="bi bi-file-earmark-spreadsheet"></i>
              </a>
              <a href="exportar_pdf.php?id=<?= $r['id'] ?>" class="btn btn-sm btn-outline-secondary" title="Exportar PDF" target="_blank">
                <i class="bi bi-file-earmark-pdf"></i>
              </a>
            </td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    </div>
  </div>
<?php endif; ?>

<?php page_close(); ?>
