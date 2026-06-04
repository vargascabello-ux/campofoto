<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/auth.php';

check_setup();
requerir_login();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Location: index.php');
    exit;
}

validar_csrf();

$gasto_id    = (int)($_POST['gasto_id'] ?? 0);
$rendicion_id = (int)($_POST['rendicion_id'] ?? 0);
$user = usuario_actual();

$gasto = db_row("SELECT g.*, r.usuario_id, r.estado FROM gastos g JOIN rendiciones r ON r.id=g.rendicion_id WHERE g.id=?", [$gasto_id]);

if (!$gasto || $gasto['rendicion_id'] != $rendicion_id) {
    header("Location: index.php");
    exit;
}

if (!es_admin() && $gasto['usuario_id'] != $user['id']) {
    header("Location: index.php");
    exit;
}

if ($gasto['estado'] !== 'abierta' && !es_admin()) {
    flash_set('err', 'No se puede modificar una rendición que ya fue enviada.');
    header("Location: rendicion.php?id=$rendicion_id");
    exit;
}

// Delete file from disk
if ($gasto['boleta_archivo']) {
    $path = UPLOAD_DIR . $gasto['boleta_archivo'];
    if (file_exists($path)) unlink($path);
}

db_execute("DELETE FROM gastos WHERE id=?", [$gasto_id]);
recalcular_total($rendicion_id);

flash_set('ok', 'Gasto eliminado.');
header("Location: rendicion.php?id=$rendicion_id");
exit;
