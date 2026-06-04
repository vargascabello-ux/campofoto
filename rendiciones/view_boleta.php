<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/auth.php';

check_setup();
requerir_login();

$id   = (int)($_GET['id'] ?? 0);
$user = usuario_actual();

$gasto = db_row(
    "SELECT g.*, r.usuario_id FROM gastos g JOIN rendiciones r ON r.id=g.rendicion_id WHERE g.id=?",
    [$id]
);

if (!$gasto || !$gasto['boleta_archivo']) {
    http_response_code(404);
    exit('Archivo no encontrado.');
}

if (!es_admin() && $gasto['usuario_id'] != $user['id']) {
    http_response_code(403);
    exit('Sin permiso.');
}

$path = UPLOAD_DIR . basename($gasto['boleta_archivo']);
if (!file_exists($path)) {
    http_response_code(404);
    exit('Archivo no encontrado en disco.');
}

$mime = $gasto['boleta_mime'] ?: mime_content_type($path);
$name = $gasto['boleta_nombre'] ?: $gasto['boleta_archivo'];

header('Content-Type: ' . $mime);
header('Content-Disposition: inline; filename="' . addslashes($name) . '"');
header('Content-Length: ' . filesize($path));
header('Cache-Control: private, max-age=3600');
readfile($path);
exit;
