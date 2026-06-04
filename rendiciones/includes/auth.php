<?php
function usuario_actual(): ?array {
    return $_SESSION['usuario'] ?? null;
}

function requerir_login(string $redir = 'login.php'): void {
    if (!usuario_actual()) {
        header('Location: ' . $redir);
        exit;
    }
}

function requerir_admin(): void {
    requerir_login();
    if ((usuario_actual()['rol'] ?? '') !== 'admin') {
        header('Location: index.php');
        exit;
    }
}

function es_admin(): bool {
    return (usuario_actual()['rol'] ?? '') === 'admin';
}

function setup_necesario(): bool {
    try {
        $r = db_row("SELECT COUNT(*) as n FROM usuarios WHERE rol='admin'");
        return ((int)($r['n'] ?? 0)) === 0;
    } catch (Throwable) {
        return true;
    }
}

function check_setup(): void {
    if (setup_necesario() && basename($_SERVER['PHP_SELF']) !== 'setup.php') {
        header('Location: setup.php');
        exit;
    }
}

function intentar_login(string $email, string $password): bool {
    $u = db_row("SELECT * FROM usuarios WHERE email=? AND activo=1", [strtolower(trim($email))]);
    if (!$u || !password_verify($password, $u['password_hash'])) return false;
    unset($u['password_hash']);
    $_SESSION['usuario'] = $u;
    session_regenerate_id(true);
    return true;
}

function generar_csrf(): string {
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function validar_csrf(): void {
    $token = $_POST['csrf_token'] ?? '';
    if (!hash_equals($_SESSION['csrf_token'] ?? '', $token)) {
        http_response_code(403);
        die('Token de seguridad inválido. Vuelva atrás e intente de nuevo.');
    }
}

function h(mixed $v): string {
    return htmlspecialchars((string)$v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
