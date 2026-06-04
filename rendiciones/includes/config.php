<?php
if (session_status() === PHP_SESSION_NONE) session_start();

define('DB_PATH',      __DIR__ . '/../data/rendiciones.db');
define('UPLOAD_DIR',   __DIR__ . '/../data/uploads/');
define('APP_NAME',     'Rendiciones · Urbanizate');
define('MAX_UPLOAD_BYTES', 10 * 1024 * 1024); // 10 MB

$GLOBALS['CATEGORIAS'] = [
    'Combustible', 'Alimentación', 'Transporte', 'Alojamiento',
    'Materiales', 'Herramientas', 'Comunicaciones', 'Peajes',
    'Estacionamiento', 'Otros',
];
