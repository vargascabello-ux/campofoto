<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/layout.php';

// Block if admin already exists
if (!setup_necesario()) {
    header('Location: login.php');
    exit;
}

$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $nombre   = trim($_POST['nombre'] ?? '');
    $email    = strtolower(trim($_POST['email'] ?? ''));
    $password = $_POST['password'] ?? '';
    $confirm  = $_POST['confirm'] ?? '';

    if (!$nombre || !$email || !$password) {
        $error = 'Todos los campos son obligatorios.';
    } elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $error = 'El correo no es válido.';
    } elseif (strlen($password) < 8) {
        $error = 'La contraseña debe tener al menos 8 caracteres.';
    } elseif ($password !== $confirm) {
        $error = 'Las contraseñas no coinciden.';
    } else {
        db_execute(
            "INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES (?,?,?,'admin')",
            [$nombre, $email, password_hash($password, PASSWORD_DEFAULT)]
        );
        flash_set('ok', '¡Cuenta de administrador creada! Inicia sesión para continuar.');
        header('Location: login.php');
        exit;
    }
}
?>
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Configuración inicial — <?= APP_NAME ?></title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">
  <link rel="stylesheet" href="assets/css/style.css">
</head>
<body class="bg-light d-flex align-items-center min-vh-100">
<div class="container" style="max-width:460px">
  <div class="card shadow">
    <div class="card-header bg-primary text-white text-center py-4">
      <i class="bi bi-shield-lock-fill fs-1"></i>
      <h4 class="mt-2 mb-0">Configuración inicial</h4>
      <small><?= APP_NAME ?></small>
    </div>
    <div class="card-body p-4">
      <p class="text-muted mb-4">Crea la cuenta de administrador para comenzar a usar el sistema.</p>
      <?php if ($error): ?>
        <div class="alert alert-danger"><?= h($error) ?></div>
      <?php endif; ?>
      <form method="post">
        <div class="mb-3">
          <label class="form-label fw-semibold">Nombre completo</label>
          <input type="text" name="nombre" class="form-control" required
                 value="<?= h($_POST['nombre'] ?? '') ?>" placeholder="Juan Pérez">
        </div>
        <div class="mb-3">
          <label class="form-label fw-semibold">Correo electrónico</label>
          <input type="email" name="email" class="form-control" required
                 value="<?= h($_POST['email'] ?? '') ?>" placeholder="admin@urbanizate.cl">
        </div>
        <div class="mb-3">
          <label class="form-label fw-semibold">Contraseña</label>
          <input type="password" name="password" class="form-control" required minlength="8">
          <div class="form-text">Mínimo 8 caracteres.</div>
        </div>
        <div class="mb-4">
          <label class="form-label fw-semibold">Confirmar contraseña</label>
          <input type="password" name="confirm" class="form-control" required>
        </div>
        <button type="submit" class="btn btn-primary w-100 py-2">
          <i class="bi bi-check-circle-fill"></i> Crear cuenta administrador
        </button>
      </form>
    </div>
  </div>
</div>
</body>
</html>
