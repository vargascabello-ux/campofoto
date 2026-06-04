<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/layout.php';

check_setup();
requerir_login();

$user  = usuario_actual();
$error = '';
$ok    = flash_get('ok');

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    validar_csrf();
    $actual   = $_POST['actual'] ?? '';
    $nuevo    = $_POST['nuevo'] ?? '';
    $confirma = $_POST['confirma'] ?? '';

    $u = db_row("SELECT * FROM usuarios WHERE id=?", [$user['id']]);

    if (!password_verify($actual, $u['password_hash'])) {
        $error = 'La contraseña actual es incorrecta.';
    } elseif (strlen($nuevo) < 8) {
        $error = 'La nueva contraseña debe tener al menos 8 caracteres.';
    } elseif ($nuevo !== $confirma) {
        $error = 'Las contraseñas nuevas no coinciden.';
    } else {
        db_execute("UPDATE usuarios SET password_hash=? WHERE id=?", [password_hash($nuevo, PASSWORD_DEFAULT), $user['id']]);
        flash_set('ok', 'Contraseña actualizada correctamente.');
        header('Location: perfil.php');
        exit;
    }
}

page_open('Mi perfil');
?>

<div class="row justify-content-center">
  <div class="col-md-5">
    <h2 class="fw-bold mb-4"><i class="bi bi-person-circle text-primary"></i> Mi perfil</h2>

    <div class="card mb-4">
      <div class="card-body">
        <p><strong>Nombre:</strong> <?= h($user['nombre']) ?></p>
        <p class="mb-0"><strong>Correo:</strong> <?= h($user['email']) ?></p>
      </div>
    </div>

    <?php if ($ok): ?><?= alerta($ok) ?><?php endif; ?>
    <?php if ($error): ?><?= alerta($error, 'danger') ?><?php endif; ?>

    <div class="card shadow-sm">
      <div class="card-header fw-semibold">
        <i class="bi bi-key-fill"></i> Cambiar contraseña
      </div>
      <div class="card-body p-4">
        <form method="post">
          <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
          <div class="mb-3">
            <label class="form-label fw-semibold">Contraseña actual</label>
            <input type="password" name="actual" class="form-control" required>
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Nueva contraseña</label>
            <input type="password" name="nuevo" class="form-control" required minlength="8">
          </div>
          <div class="mb-4">
            <label class="form-label fw-semibold">Confirmar nueva contraseña</label>
            <input type="password" name="confirma" class="form-control" required>
          </div>
          <button type="submit" class="btn btn-primary w-100">
            <i class="bi bi-check-circle-fill"></i> Actualizar contraseña
          </button>
        </form>
      </div>
    </div>
  </div>
</div>

<?php page_close(); ?>
