<?php
function get_db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;

    $dir = dirname(DB_PATH);
    if (!is_dir($dir)) mkdir($dir, 0755, true);
    if (!is_dir(UPLOAD_DIR)) mkdir(UPLOAD_DIR, 0755, true);

    $pdo = new PDO('sqlite:' . DB_PATH);
    $pdo->setAttribute(PDO::ATTR_ERRMODE,            PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec('PRAGMA journal_mode=WAL');
    $pdo->exec('PRAGMA foreign_keys=ON');

    _init_schema($pdo);
    return $pdo;
}

function _init_schema(PDO $pdo): void {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS usuarios (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre       TEXT NOT NULL,
            email        TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            rol          TEXT NOT NULL DEFAULT 'usuario',
            activo       INTEGER NOT NULL DEFAULT 1,
            created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime'))
        );
        CREATE TABLE IF NOT EXISTS rendiciones (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            usuario_id   INTEGER NOT NULL,
            titulo       TEXT NOT NULL,
            descripcion  TEXT,
            periodo      TEXT,
            estado       TEXT NOT NULL DEFAULT 'abierta',
            monto_total  REAL NOT NULL DEFAULT 0,
            created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime')),
            updated_at   TEXT NOT NULL DEFAULT (datetime('now','localtime')),
            FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
        );
        CREATE TABLE IF NOT EXISTS gastos (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            rendicion_id  INTEGER NOT NULL,
            fecha         TEXT NOT NULL,
            categoria     TEXT NOT NULL,
            descripcion   TEXT,
            monto         REAL NOT NULL,
            boleta_nombre TEXT,
            boleta_archivo TEXT,
            boleta_mime   TEXT,
            created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
            FOREIGN KEY (rendicion_id) REFERENCES rendiciones(id)
        );
    ");
}

function db_query(string $sql, array $params = []): array {
    $stmt = get_db()->prepare($sql);
    $stmt->execute($params);
    return $stmt->fetchAll();
}

function db_row(string $sql, array $params = []): ?array {
    $r = db_query($sql, $params);
    return $r[0] ?? null;
}

function db_execute(string $sql, array $params = []): int {
    $db = get_db();
    $db->prepare($sql)->execute($params);
    return (int) $db->lastInsertId();
}

function recalcular_total(int $rid): void {
    db_execute(
        "UPDATE rendiciones SET
            monto_total = (SELECT COALESCE(SUM(monto),0) FROM gastos WHERE rendicion_id=?),
            updated_at  = datetime('now','localtime')
         WHERE id=?",
        [$rid, $rid]
    );
}
