<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/layout.php';

check_setup();
requerir_admin();

$error = '';
$ok    = flash_get('ok');

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    validar_csrf();
    $action = $_POST['action'] ?? '';

    if ($action === 'crear') {
        $nombre   = trim($_POST['nombre'] ?? '');
        $email    = strtolower(trim($_POST['email'] ?? ''));
        $rol      = in_array($_POST['rol'] ?? '', ['admin','usuario']) ? $_POST['rol'] : 'usuario';
        $password = $_POST['password'] ?? '';

        if (!$nombre || !$email || !$password) {
            $error = 'Todos los campos son obligatorios.';
        } elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $error = 'Correo inválido.';
        } elseif (strlen($password) < 8) {
            $error = 'La contraseña debe tener mínimo 8 caracteres.';
        } elseif (db_row("SELECT id FROM usuarios WHERE email=?", [$email])) {
            $error = 'Ya existe un usuario con ese correo.';
        } else {
            db_execute(
                "INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES (?,?,?,?)",
                [$nombre, $email, password_hash($password, PASSWORD_DEFAULT), $rol]
            );
            flash_set('ok', "Usuario $nombre creado correctamente.");
            header('Location: admin_usuarios.php');
            exit;
        }
    } elseif ($action === 'toggle_activo') {
        $uid = (int)($_POST['uid'] ?? 0);
        $me  = usuario_actual()['id'];
        if ($uid && $uid !== $me) {
            $u = db_row("SELECT activo FROM usuarios WHERE id=?", [$uid]);
            if ($u) {
                db_execute("UPDATE usuarios SET activo=? WHERE id=?", [($u['activo'] ? 0 : 1), $uid]);
                flash_set('ok', 'Estado del usuario actualizado.');
                header('Location: admin_usuarios.php');
                exit;
            }
        }
    } elseif ($action === 'cambiar_rol') {
        $uid  = (int)($_POST['uid'] ?? 0);
        $rol  = in_array($_POST['rol'] ?? '', ['admin','usuario']) ? $_POST['rol'] : 'usuario';
        $me   = usuario_actual()['id'];
        if ($uid && $uid !== $me) {
            db_execute("UPDATE usuarios SET rol=? WHERE id=?", [$rol, $uid]);
            flash_set('ok', 'Rol actualizado.');
            header('Location: admin_usuarios.php');
            exit;
        }
    } elseif ($action === 'reset_password') {
        $uid  = (int)($_POST['uid'] ?? 0);
        $pass = $_POST['new_password'] ?? '';
        if ($uid && strlen($pass) >= 8) {
            db_execute("UPDATE usuarios SET password_hash=? WHERE id=?", [password_hash($pass, PASSWORD_DEFAULT), $uid]);
            flash_set('ok', 'Contraseña restablecida.');
            header('Location: admin_usuarios.php');
            exit;
        } else {
            $error = 'La contraseña debe tener al menos 8 caracteres.';
        }
    }
}

$usuarios = db_query("SELECT id, nombre, email, rol, activo, created_at FROM usuarios ORDER BY nombre ASC");

page_open('Administrar Usuarios');
?>

<?php if ($ok): ?><?= alerta($ok) ?><?php endif; ?>
<?php if ($error): ?><?= alerta($error, 'danger') ?><?php endif; ?>

<div class="d-flex justify-content-between align-items-center mb-4">
  <h2 class="fw-bold mb-0"><i class="bi bi-people-fill text-primary"></i> Usuarios</h2>
  <button class="btn btn-primary" data-bs-toggle="modal" data-bs-target="#nuevoModal">
    <i class="bi bi-person-plus-fill"></i> Nuevo usuario
  </button>
</div>

<div class="card shadow-sm">
  <div class="table-responsive">
    <table class="table table-hover align-middle mb-0">
      <thead class="table-light">
        <tr>
          <th>Nombre</th>
          <th>Correo</th>
          <th class="text-center">Rol</th>
          <th class="text-center">Estado</th>
          <th class="text-end">Acciones</th>
        </tr>
      </thead>
      <tbody>
      <?php foreach ($usuarios as $u):
          $es_yo = $u['id'] === usuario_actual()['id'];
      ?>
        <tr>
          <td class="fw-semibold">
            <?= h($u['nombre']) ?>
            <?php if ($es_yo): ?><span class="badge bg-secondary ms-1">Tú</span><?php endif; ?>
          </td>
          <td><?= h($u['email']) ?></td>
          <td class="text-center">
            <?php if (!$es_yo): ?>
            <form method="post" class="d-inline">
              <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
              <input type="hidden" name="action" value="cambiar_rol">
              <input type="hidden" name="uid" value="<?= $u['id'] ?>">
              <select name="rol" class="form-select form-select-sm d-inline w-auto" onchange="this.form.submit()">
                <option value="usuario" <?= $u['rol']==='usuario'?'selected':'' ?>>Usuario</option>
                <option value="admin"   <?= $u['rol']==='admin'  ?'selected':'' ?>>Admin</option>
              </select>
            </form>
            <?php else: ?>
              <span class="badge bg-primary">Admin</span>
            <?php endif; ?>
          </td>
          <td class="text-center">
            <?php if ($u['activo']): ?>
              <span class="badge bg-success">Activo</span>
            <?php else: ?>
              <span class="badge bg-danger">Inactivo</span>
            <?php endif; ?>
          </td>
          <td class="text-end">
            <?php if (!$es_yo): ?>
            <form method="post" class="d-inline">
              <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
              <input type="hidden" name="action" value="toggle_activo">
              <input type="hidden" name="uid" value="<?= $u['id'] ?>">
              <button class="btn btn-sm btn-outline-<?= $u['activo']?'warning':'success' ?>" title="<?= $u['activo']?'Desactivar':'Activar' ?>">
                <i class="bi bi-<?= $u['activo']?'person-dash':'person-check' ?>-fill"></i>
              </button>
            </form>
            <?php endif; ?>
            <button class="btn btn-sm btn-outline-secondary" title="Restablecer contraseña"
                    data-bs-toggle="modal" data-bs-target="#resetModal<?= $u['id'] ?>">
              <i class="bi bi-key-fill"></i>
            </button>
          </td>
        </tr>

        <!-- Modal reset password -->
        <div class="modal fade" id="resetModal<?= $u['id'] ?>" tabindex="-1">
          <div class="modal-dialog modal-sm">
            <div class="modal-content">
              <div class="modal-header">
                <h5 class="modal-title">Restablecer contraseña</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
              </div>
              <form method="post">
                <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
                <input type="hidden" name="action" value="reset_password">
                <input type="hidden" name="uid" value="<?= $u['id'] ?>">
                <div class="modal-body">
                  <p class="text-muted small">Nueva contraseña para <strong><?= h($u['nombre']) ?></strong></p>
                  <input type="password" name="new_password" class="form-control" required
                         minlength="8" placeholder="Mínimo 8 caracteres">
                </div>
                <div class="modal-footer">
                  <button type="button" class="btn btn-sm btn-outline-secondary" data-bs-dismiss="modal">Cancelar</button>
                  <button type="submit" class="btn btn-sm btn-primary">Guardar</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      <?php endforeach; ?>
      </tbody>
    </table>
  </div>
</div>

<!-- Modal nuevo usuario -->
<div class="modal fade" id="nuevoModal" tabindex="-1">
  <div class="modal-dialog">
    <div class="modal-content">
      <div class="modal-header">
        <h5 class="modal-title"><i class="bi bi-person-plus-fill"></i> Nuevo usuario</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
      </div>
      <form method="post">
        <input type="hidden" name="csrf_token" value="<?= h(generar_csrf()) ?>">
        <input type="hidden" name="action" value="crear">
        <div class="modal-body">
          <div class="mb-3">
            <label class="form-label fw-semibold">Nombre completo</label>
            <input type="text" name="nombre" class="form-control" required placeholder="Juan Pérez">
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Correo electrónico</label>
            <input type="email" name="email" class="form-control" required placeholder="usuario@empresa.cl">
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Contraseña</label>
            <input type="password" name="password" class="form-control" required minlength="8">
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Rol</label>
            <select name="rol" class="form-select">
              <option value="usuario">Usuario</option>
              <option value="admin">Administrador</option>
            </select>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancelar</button>
          <button type="submit" class="btn btn-primary">Crear usuario</button>
        </div>
      </form>
    </div>
  </div>
</div>

<?php page_close(); ?>
