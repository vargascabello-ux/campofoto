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

$id   = (int)($_GET['id'] ?? 0);
$user = usuario_actual();
$rend = db_row("SELECT * FROM rendiciones WHERE id=?", [$id]);

if (!$rend || (!es_admin() && $rend['usuario_id'] != $user['id'])) {
    header('Location: index.php');
    exit;
}

// Delete all associated boleta files
$gastos = db_query("SELECT boleta_archivo FROM gastos WHERE rendicion_id=? AND boleta_archivo IS NOT NULL", [$id]);
foreach ($gastos as $g) {
    $path = UPLOAD_DIR . $g['boleta_archivo'];
    if (file_exists($path)) unlink($path);
}

db_execute("DELETE FROM gastos WHERE rendicion_id=?", [$id]);
db_execute("DELETE FROM rendiciones WHERE id=?", [$id]);

flash_set('ok', 'Rendición eliminada correctamente.');
header('Location: index.php');
exit;
