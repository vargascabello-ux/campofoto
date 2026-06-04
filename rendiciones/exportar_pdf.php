<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/layout.php';

check_setup();
requerir_login();

$id   = (int)($_GET['id'] ?? 0);
$user = usuario_actual();
$rend = db_row("SELECT r.*, u.nombre AS usuario_nombre FROM rendiciones r JOIN usuarios u ON u.id=r.usuario_id WHERE r.id=?", [$id]);

if (!$rend || (!es_admin() && $rend['usuario_id'] != $user['id'])) {
    header('Location: index.php');
    exit;
}

$gastos = db_query("SELECT * FROM gastos WHERE rendicion_id=? ORDER BY fecha ASC, id ASC", [$id]);

// Group by category for summary
$por_categoria = [];
foreach ($gastos as $g) {
    $cat = $g['categoria'];
    $por_categoria[$cat] = ($por_categoria[$cat] ?? 0) + $g['monto'];
}
arsort($por_categoria);
?>
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Rendición — <?= h($rend['titulo']) ?></title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 11pt; color: #222; background: #fff; }

    @media screen {
      body { max-width: 900px; margin: 0 auto; padding: 20px; }
      .print-btn { position: fixed; top: 20px; right: 20px; background: #1a472a; color: #fff; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-size: 13pt; z-index: 999; }
    }
    @media print {
      .print-btn { display: none; }
      body { padding: 0; }
    }

    .header-band { background: #1a472a; color: white; padding: 18px 24px; border-radius: 6px 6px 0 0; }
    .header-band h1 { font-size: 16pt; margin-bottom: 4px; }
    .header-band .sub { font-size: 10pt; opacity: 0.85; }
    .meta-row { background: #f4f9f4; border: 1px solid #c8e6c9; padding: 10px 24px; display: flex; gap: 40px; flex-wrap: wrap; border-top: none; }
    .meta-row .item label { font-size: 9pt; text-transform: uppercase; color: #555; display: block; }
    .meta-row .item span { font-weight: bold; font-size: 11pt; }
    .section-title { margin: 20px 0 8px; font-size: 12pt; font-weight: bold; color: #1a472a; border-bottom: 2px solid #1a472a; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: #2d6a4f; color: white; padding: 7px 10px; font-size: 10pt; text-align: left; }
    td { padding: 6px 10px; border-bottom: 1px solid #eee; font-size: 10pt; }
    tr:nth-child(even) td { background: #f9fffe; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .total-row td { background: #1a472a !important; color: white; font-weight: bold; padding: 9px 10px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 9pt; }
    .badge-warning { background: #fff3cd; color: #856404; }
    .badge-info { background: #cff4fc; color: #0c5460; }
    .badge-success { background: #d1e7dd; color: #0f5132; }
    .resumen-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 20px; }
    @media (max-width: 600px) { .resumen-grid { grid-template-columns: 1fr; } }
    .firma-section { margin-top: 40px; display: flex; gap: 60px; }
    .firma-box { flex: 1; border-top: 1px solid #333; padding-top: 8px; text-align: center; font-size: 9pt; color: #555; }
    .footer-print { margin-top: 30px; font-size: 8pt; color: #999; text-align: center; }
  </style>
</head>
<body>

<button class="print-btn" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>

<!-- Cabecera del documento -->
<div class="header-band">
  <h1><?= h($rend['titulo']) ?></h1>
  <div class="sub">Sistema de Rendiciones · Urbanizate</div>
</div>
<div class="meta-row">
  <div class="item">
    <label>Responsable</label>
    <span><?= h($rend['usuario_nombre']) ?></span>
  </div>
  <div class="item">
    <label>Período</label>
    <span><?= h($rend['periodo'] ?: '—') ?></span>
  </div>
  <div class="item">
    <label>Estado</label>
    <span class="badge badge-<?= ['abierta'=>'warning','enviada'=>'info','cerrada'=>'success'][$rend['estado']]??'info' ?>">
      <?= ucfirst(h($rend['estado'])) ?>
    </span>
  </div>
  <div class="item">
    <label>Total</label>
    <span style="font-size:14pt;color:#1a472a"><?= fmt_clp($rend['monto_total']) ?></span>
  </div>
  <div class="item">
    <label>Fecha emisión</label>
    <span><?= date('d/m/Y H:i') ?></span>
  </div>
</div>

<?php if ($rend['descripcion']): ?>
<p style="margin:12px 0;padding:8px 12px;background:#fffde7;border-left:4px solid #f9a825;font-size:10pt">
  <?= h($rend['descripcion']) ?>
</p>
<?php endif; ?>

<!-- Detalle de gastos -->
<div class="section-title">Detalle de Gastos</div>
<?php if (!$gastos): ?>
  <p style="color:#888">Sin gastos registrados.</p>
<?php else: ?>
<table>
  <thead>
    <tr>
      <th style="width:32px">N°</th>
      <th style="width:88px">Fecha</th>
      <th style="width:110px">Categoría</th>
      <th>Descripción</th>
      <th class="text-right" style="width:120px">Monto CLP</th>
      <th class="text-center" style="width:60px">Boleta</th>
    </tr>
  </thead>
  <tbody>
  <?php $i = 1; foreach ($gastos as $g): ?>
    <tr>
      <td class="text-center"><?= $i ?></td>
      <td><?= h(date('d/m/Y', strtotime($g['fecha']))) ?></td>
      <td><?= h($g['categoria']) ?></td>
      <td><?= h($g['descripcion'] ?: '—') ?></td>
      <td class="text-right"><?= fmt_clp($g['monto']) ?></td>
      <td class="text-center"><?= $g['boleta_archivo'] ? '✓' : '—' ?></td>
    </tr>
  <?php $i++; endforeach; ?>
  </tbody>
  <tfoot>
    <tr class="total-row">
      <td colspan="4" class="text-right">TOTAL RENDICIÓN</td>
      <td class="text-right"><?= fmt_clp($rend['monto_total']) ?></td>
      <td></td>
    </tr>
  </tfoot>
</table>
<?php endif; ?>

<!-- Resumen por categoría -->
<?php if ($por_categoria): ?>
<div class="section-title">Resumen por Categoría</div>
<div class="resumen-grid">
  <table>
    <thead>
      <tr>
        <th>Categoría</th>
        <th class="text-right">Total CLP</th>
        <th class="text-right">%</th>
      </tr>
    </thead>
    <tbody>
    <?php foreach ($por_categoria as $cat => $monto): ?>
      <tr>
        <td><?= h($cat) ?></td>
        <td class="text-right"><?= fmt_clp($monto) ?></td>
        <td class="text-right">
          <?= $rend['monto_total'] > 0 ? number_format($monto / $rend['monto_total'] * 100, 1) : '0' ?>%
        </td>
      </tr>
    <?php endforeach; ?>
    </tbody>
    <tfoot>
      <tr class="total-row">
        <td>TOTAL</td>
        <td class="text-right"><?= fmt_clp($rend['monto_total']) ?></td>
        <td class="text-right">100%</td>
      </tr>
    </tfoot>
  </table>
</div>
<?php endif; ?>

<!-- Firmas -->
<div class="firma-section">
  <div class="firma-box">
    <?= h($rend['usuario_nombre']) ?><br>Responsable de la rendición
  </div>
  <div class="firma-box">
    &nbsp;<br>Jefatura / Aprobador
  </div>
  <div class="firma-box">
    &nbsp;<br>Contabilidad
  </div>
</div>

<div class="footer-print">
  Documento generado el <?= date('d/m/Y \a \l\a\s H:i') ?> por el Sistema de Rendiciones de Urbanizate.<br>
  Este documento es válido solo con firma del responsable y del aprobador correspondiente.
</div>

</body>
</html>
