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

$titulo_archivo = preg_replace('/[^a-zA-Z0-9_\-]/', '_', $rend['titulo']);
$filename       = "Rendicion_{$titulo_archivo}_" . date('Ymd') . ".xls";

header('Content-Type: application/vnd.ms-excel; charset=UTF-8');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Pragma: no-cache');
header('Expires: 0');

echo "\xEF\xBB\xBF"; // UTF-8 BOM para que Excel reconozca tildes
?>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="UTF-8">
  <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
    <x:Name>Rendicion</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
  </x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body>
<table border="1" style="border-collapse:collapse;font-family:Arial;font-size:11pt">
  <!-- Cabecera -->
  <tr>
    <td colspan="6" style="background:#1a472a;color:white;font-size:14pt;font-weight:bold;padding:8px">
      <?= htmlspecialchars($rend['titulo'], ENT_QUOTES, 'UTF-8') ?>
    </td>
  </tr>
  <tr>
    <td colspan="3" style="background:#f0f0f0;padding:4px"><b>Responsable:</b> <?= htmlspecialchars($rend['usuario_nombre'], ENT_QUOTES, 'UTF-8') ?></td>
    <td colspan="3" style="background:#f0f0f0;padding:4px"><b>Período:</b> <?= htmlspecialchars($rend['periodo'] ?: '—', ENT_QUOTES, 'UTF-8') ?></td>
  </tr>
  <tr>
    <td colspan="3" style="background:#f0f0f0;padding:4px"><b>Estado:</b> <?= htmlspecialchars(ucfirst($rend['estado']), ENT_QUOTES, 'UTF-8') ?></td>
    <td colspan="3" style="background:#f0f0f0;padding:4px"><b>Exportado:</b> <?= date('d/m/Y H:i') ?></td>
  </tr>
  <tr><td colspan="6"></td></tr>
  <!-- Encabezados de columnas -->
  <tr style="background:#2d6a4f;color:white;font-weight:bold">
    <td style="padding:6px">N°</td>
    <td style="padding:6px">Fecha</td>
    <td style="padding:6px">Categoría</td>
    <td style="padding:6px">Descripción</td>
    <td style="padding:6px;text-align:right">Monto (CLP)</td>
    <td style="padding:6px;text-align:center">Boleta</td>
  </tr>
  <!-- Gastos -->
  <?php $i = 1; foreach ($gastos as $g): ?>
  <tr style="background:<?= $i % 2 === 0 ? '#f9f9f9' : '#ffffff' ?>">
    <td style="padding:4px;text-align:center"><?= $i ?></td>
    <td style="padding:4px"><?= htmlspecialchars(date('d/m/Y', strtotime($g['fecha'])), ENT_QUOTES, 'UTF-8') ?></td>
    <td style="padding:4px"><?= htmlspecialchars($g['categoria'], ENT_QUOTES, 'UTF-8') ?></td>
    <td style="padding:4px"><?= htmlspecialchars($g['descripcion'] ?: '', ENT_QUOTES, 'UTF-8') ?></td>
    <td style="padding:4px;text-align:right" x:num><?= number_format($g['monto'], 0, ',', '.') ?></td>
    <td style="padding:4px;text-align:center"><?= $g['boleta_archivo'] ? 'Sí' : 'No' ?></td>
  </tr>
  <?php $i++; endforeach; ?>
  <!-- Total -->
  <tr style="background:#1a472a;color:white;font-weight:bold">
    <td colspan="4" style="padding:6px;text-align:right">TOTAL RENDICIÓN</td>
    <td style="padding:6px;text-align:right" x:num><?= number_format($rend['monto_total'], 0, ',', '.') ?></td>
    <td></td>
  </tr>
</table>
</body>
</html>
