<?php
function page_open(string $title, bool $print_mode = false): void {
    $app  = APP_NAME;
    $user = usuario_actual();
    $csrf = generar_csrf();
    $nav  = '';

    if ($user && !$print_mode) {
        $nombre = h($user['nombre']);
        $admin  = es_admin()
            ? '<li class="nav-item"><a class="nav-link" href="admin_usuarios.php"><i class="bi bi-people-fill"></i> Usuarios</a></li>'
            : '';
        $nav = <<<HTML
        <nav class="navbar navbar-expand-md navbar-dark bg-primary mb-0">
          <div class="container-fluid">
            <a class="navbar-brand fw-bold" href="index.php">
              <i class="bi bi-receipt-cutoff"></i> {$app}
            </a>
            <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#nav">
              <span class="navbar-toggler-icon"></span>
            </button>
            <div class="collapse navbar-collapse" id="nav">
              <ul class="navbar-nav me-auto">
                <li class="nav-item"><a class="nav-link" href="index.php"><i class="bi bi-house-fill"></i> Inicio</a></li>
                <li class="nav-item"><a class="nav-link" href="nueva.php"><i class="bi bi-plus-circle-fill"></i> Nueva</a></li>
                {$admin}
              </ul>
              <ul class="navbar-nav">
                <li class="nav-item dropdown">
                  <a class="nav-link dropdown-toggle" href="#" data-bs-toggle="dropdown">
                    <i class="bi bi-person-circle"></i> {$nombre}
                  </a>
                  <ul class="dropdown-menu dropdown-menu-end">
                    <li><a class="dropdown-item" href="perfil.php"><i class="bi bi-key"></i> Cambiar contraseña</a></li>
                    <li><hr class="dropdown-divider"></li>
                    <li><a class="dropdown-item text-danger" href="logout.php"><i class="bi bi-box-arrow-right"></i> Cerrar sesión</a></li>
                  </ul>
                </li>
              </ul>
            </div>
          </div>
        </nav>
        HTML;
    }

    echo <<<HTML
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>{$title} — {$app}</title>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">
      <link rel="stylesheet" href="assets/css/style.css">
    </head>
    <body>
    {$nav}
    <main class="container py-4">
    HTML;
}

function page_close(bool $print_mode = false): void {
    $scripts = $print_mode ? '' : '<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script><script src="assets/js/app.js"></script>';
    echo <<<HTML
    </main>
    {$scripts}
    </body>
    </html>
    HTML;
}

function alerta(string $msg, string $tipo = 'success'): string {
    return "<div class=\"alert alert-{$tipo} alert-dismissible fade show\" role=\"alert\">"
        . h($msg)
        . '<button type="button" class="btn-close" data-bs-dismiss="alert"></button></div>';
}

function flash_set(string $key, string $msg): void {
    $_SESSION['flash'][$key] = $msg;
}

function flash_get(string $key): string {
    $msg = $_SESSION['flash'][$key] ?? '';
    unset($_SESSION['flash'][$key]);
    return $msg;
}

function badge_estado(string $estado): string {
    $map = [
        'abierta'  => 'warning',
        'enviada'  => 'info',
        'cerrada'  => 'success',
    ];
    $color = $map[$estado] ?? 'secondary';
    $label = ucfirst($estado);
    return "<span class=\"badge bg-{$color}\">{$label}</span>";
}

function fmt_clp(float $monto): string {
    return '$' . number_format($monto, 0, ',', '.');
}
