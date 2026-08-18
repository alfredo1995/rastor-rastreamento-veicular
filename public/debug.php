<?php
error_reporting(E_ALL);
ini_set('display_errors', 1);

$DEBUG_TOKEN = 'rastor2025debug';
if (!isset($_GET['token']) || $_GET['token'] !== $DEBUG_TOKEN) {
    http_response_code(403);
    die('Use: ?token=' . $DEBUG_TOKEN);
}

header('Content-Type: text/html; charset=utf-8');

echo '<pre>';
echo "=== RASTOR V1.0 - DEBUG ===\n";
echo "Data/Hora: " . date('Y-m-d H:i:s') . "\n\n";

// ---- PHP ----
echo "== PHP ==\n";
echo "Versao: " . PHP_VERSION . "\n";
echo "Compativel Laravel 12: " . (version_compare(PHP_VERSION, '8.2.0', '>=') ? 'SIM' : 'NAO - Precisa >= 8.2') . "\n";
echo "SAPI: " . PHP_SAPI . "\n";
echo "memory_limit: " . ini_get('memory_limit') . "\n";
echo "max_execution_time: " . ini_get('max_execution_time') . "\n";
echo "upload_max_filesize: " . ini_get('upload_max_filesize') . "\n";
echo "disable_functions: " . ini_get('disable_functions') . "\n\n";

// ---- Extensions ----
echo "== EXTENSOES PHP ==\n";
$exts = array('pdo_mysql','mbstring','openssl','json','curl','fileinfo','tokenizer','xml','gd','redis','bcmath','intl','sodium','zip');
foreach ($exts as $e) {
    echo "  " . str_pad($e, 15) . ": " . (extension_loaded($e) ? 'OK' : 'FALTA') . "\n";
}

// ---- PHP 8.2+ search ----
echo "\n== BUSCANDO PHP 8.2+ NO SERVIDOR ==\n";
$paths = array(
    '/usr/bin/php', '/usr/bin/php8.2', '/usr/bin/php8.3', '/usr/bin/php8.4',
    '/usr/local/bin/php8.2', '/usr/local/bin/php8.3', '/usr/local/bin/php8.4',
    '/opt/cpanel/ea-php82/root/usr/bin/php',
    '/opt/cpanel/ea-php83/root/usr/bin/php',
    '/opt/cpanel/ea-php84/root/usr/bin/php',
    '/opt/alt/php82/usr/bin/php',
    '/opt/alt/php83/usr/bin/php',
    '/opt/alt/php84/usr/bin/php'
);
$found82 = false;
foreach ($paths as $p) {
    if (@is_file($p)) {
        $ver = 'unknown';
        if (function_exists('shell_exec')) {
            $out = @shell_exec($p . ' -r "echo PHP_VERSION;" 2>/dev/null');
            if ($out) $ver = trim($out);
        }
        echo "  ENCONTRADO: " . $p . " (v" . $ver . ")";
        if (version_compare($ver, '8.2.0', '>=')) {
            echo " << COMPATIVEL!";
            $found82 = true;
        }
        echo "\n";
    }
}
if (!$found82) {
    echo "  Nenhum PHP 8.2+ encontrado nos caminhos conhecidos.\n";
    echo "  Verifique no cPanel > MultiPHP Manager ou solicite ao provedor.\n";
}

// ---- .env ----
echo "\n== .ENV ==\n";
$envFile = dirname(__FILE__) . '/../.env';
$env = array();
if (file_exists($envFile)) {
    echo "  Arquivo .env: ENCONTRADO\n";
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines) {
        foreach ($lines as $line) {
            $line = trim($line);
            if ($line === '' || $line[0] === '#') continue;
            $pos = strpos($line, '=');
            if ($pos === false) continue;
            $key = trim(substr($line, 0, $pos));
            $value = trim(substr($line, $pos + 1));
            $value = trim($value, '"\'');
            $env[$key] = $value;
        }
    }
    echo "  APP_ENV: " . (isset($env['APP_ENV']) ? $env['APP_ENV'] : 'N/A') . "\n";
    echo "  APP_DEBUG: " . (isset($env['APP_DEBUG']) ? $env['APP_DEBUG'] : 'N/A') . "\n";
    echo "  APP_URL: " . (isset($env['APP_URL']) ? $env['APP_URL'] : 'N/A') . "\n";
    echo "  DB_CONNECTION: " . (isset($env['DB_CONNECTION']) ? $env['DB_CONNECTION'] : 'N/A') . "\n";
    echo "  DB_HOST: " . (isset($env['DB_HOST']) ? $env['DB_HOST'] : 'N/A') . "\n";
    echo "  DB_DATABASE: " . (isset($env['DB_DATABASE']) ? $env['DB_DATABASE'] : 'N/A') . "\n";
    echo "  DB_USERNAME: " . (isset($env['DB_USERNAME']) ? $env['DB_USERNAME'] : 'N/A') . "\n";
    echo "  JWT_SECRET: " . (isset($env['JWT_SECRET']) && strlen($env['JWT_SECRET']) > 0 ? 'SET (' . strlen($env['JWT_SECRET']) . ' chars)' : 'MISSING') . "\n";
} else {
    echo "  Arquivo .env: NAO ENCONTRADO!\n";
    echo "  Path testado: " . $envFile . "\n";
}

// ---- DATABASE ----
echo "\n== BANCO DE DADOS ==\n";
$dbHost = isset($env['DB_HOST']) ? $env['DB_HOST'] : 'localhost';
$dbPort = isset($env['DB_PORT']) ? $env['DB_PORT'] : '3306';
$dbName = isset($env['DB_DATABASE']) ? $env['DB_DATABASE'] : '';
$dbUser = isset($env['DB_USERNAME']) ? $env['DB_USERNAME'] : '';
$dbPass = isset($env['DB_PASSWORD']) ? $env['DB_PASSWORD'] : '';

$pdo = null;
try {
    $dsn = 'mysql:host=' . $dbHost . ';port=' . $dbPort . ';dbname=' . $dbName . ';charset=utf8mb4';
    $pdo = new PDO($dsn, $dbUser, $dbPass, array(
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ));
    $ver = $pdo->getAttribute(PDO::ATTR_SERVER_VERSION);
    echo "  Status: CONECTADO\n";
    echo "  Host: " . $dbHost . ":" . $dbPort . "\n";
    echo "  Database: " . $dbName . "\n";
    echo "  MySQL Version: " . $ver . "\n";

    // Tables
    echo "\n== TABELAS ==\n";
    $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    echo "  Total: " . count($tables) . " (esperado: ~42)\n\n";
    echo "  " . str_pad('TABELA', 30) . "REGISTROS\n";
    echo "  " . str_repeat('-', 45) . "\n";
    foreach ($tables as $t) {
        $c = $pdo->query('SELECT COUNT(*) FROM `' . $t . '`')->fetchColumn();
        echo "  " . str_pad($t, 30) . $c . "\n";
    }

    // Critical tables
    $critical = array('tenants','users','clients','vehicles','devices','plans','invoices','service_orders');
    $missing = array_diff($critical, $tables);
    if (!empty($missing)) {
        echo "\n  TABELAS CRITICAS FALTANDO: " . implode(', ', $missing) . "\n";
    }

    // Seeder
    echo "\n== SEEDER ==\n";
    $tc = $pdo->query('SELECT COUNT(*) FROM tenants')->fetchColumn();
    $uc = $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
    $pc = $pdo->query('SELECT COUNT(*) FROM plans')->fetchColumn();
    echo "  Tenants: " . $tc . "\n";
    echo "  Users: " . $uc . "\n";
    echo "  Plans: " . $pc . "\n";
    echo "  Status: " . (($tc > 0 && $uc > 0) ? 'OK - Dados encontrados' : 'VAZIO - Rode o seeder') . "\n";

    // Test login
    if (isset($_GET['test_login'])) {
        echo "\n== TESTE LOGIN ADMIN ==\n";
        $stmt = $pdo->prepare('SELECT id, name, email, password, tenant_id, perfil FROM users WHERE email = ? LIMIT 1');
        $stmt->execute(array('admin@rastor.com.br'));
        $admin = $stmt->fetch();
        if ($admin) {
            $passOk = password_verify('Admin@2025', $admin['password']);
            echo "  User: " . $admin['name'] . " (" . $admin['email'] . ")\n";
            echo "  Tenant ID: " . $admin['tenant_id'] . "\n";
            echo "  Perfil: " . $admin['perfil'] . "\n";
            echo "  Senha OK: " . ($passOk ? 'SIM' : 'NAO - Hash incompativel') . "\n";
        } else {
            echo "  admin@rastor.com.br NAO ENCONTRADO\n";
        }
    } else {
        echo "\n  Adicione &test_login=1 para testar credenciais\n";
    }

} catch (PDOException $e) {
    echo "  Status: FALHOU\n";
    echo "  Host: " . $dbHost . ":" . $dbPort . "\n";
    echo "  Database: " . $dbName . "\n";
    echo "  User: " . $dbUser . "\n";
    echo "  Erro: " . $e->getMessage() . "\n";
}

// ---- STORAGE ----
echo "\n== STORAGE / PERMISSOES ==\n";
$base = realpath(dirname(__FILE__) . '/..');
$dirs = array('storage/app','storage/logs','storage/framework/cache','storage/framework/sessions','storage/framework/views','bootstrap/cache');
foreach ($dirs as $d) {
    $full = $base . '/' . $d;
    $exists = is_dir($full);
    $writable = $exists ? is_writable($full) : false;
    $status = !$exists ? 'NAO EXISTE' : ($writable ? 'OK' : 'SEM PERMISSAO');
    echo "  " . str_pad($d, 35) . $status . "\n";
}
$testFile = $base . '/storage/app/_debug_' . time() . '.tmp';
$ok = @file_put_contents($testFile, 'test');
@unlink($testFile);
echo "  " . str_pad('Teste de escrita', 35) . (($ok !== false) ? 'OK' : 'FALHOU - chmod -R 775 storage/ bootstrap/cache/') . "\n";

// ---- FILES ----
echo "\n== ARQUIVOS CHAVE ==\n";
$files = array(
    '.env' => $base . '/.env',
    '.htaccess (raiz)' => $base . '/.htaccess',
    'public/.htaccess' => $base . '/public/.htaccess',
    'public/index.php' => $base . '/public/index.php',
    'vendor/autoload.php' => $base . '/vendor/autoload.php',
    'artisan' => $base . '/artisan',
    'composer.json' => $base . '/composer.json',
    'composer.lock' => $base . '/composer.lock',
);
foreach ($files as $label => $path) {
    echo "  " . str_pad($label, 25) . (file_exists($path) ? 'OK' : 'FALTA') . "\n";
}

// ---- CONNECTIVITY ----
echo "\n== CONECTIVIDADE EXTERNA ==\n";
if (function_exists('curl_init')) {
    $urls = array(
        'Internet (Google)' => 'https://www.google.com',
        'Asaas API' => 'https://api.asaas.com/v3',
        'Asaas Sandbox' => 'https://sandbox.asaas.com/api/v3',
        'MercadoPago API' => 'https://api.mercadopago.com',
    );
    foreach ($urls as $name => $url) {
        $ch = curl_init();
        curl_setopt($ch, CURLOPT_URL, $url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_TIMEOUT, 8);
        curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
        curl_setopt($ch, CURLOPT_NOBODY, true);
        curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $time = round(curl_getinfo($ch, CURLINFO_TOTAL_TIME), 2);
        $err = curl_error($ch);
        curl_close($ch);
        $status = $code > 0 ? 'OK (HTTP ' . $code . ', ' . $time . 's)' : 'FALHOU - ' . $err;
        echo "  " . str_pad($name, 22) . $status . "\n";
    }
} else {
    echo "  curl nao disponivel!\n";
}

// ---- SUMMARY ----
echo "\n" . str_repeat('=', 50) . "\n";
echo "RESUMO\n";
echo str_repeat('=', 50) . "\n";
$phpOk = version_compare(PHP_VERSION, '8.2.0', '>=');
echo "PHP " . PHP_VERSION . ": " . ($phpOk ? 'COMPATIVEL' : 'INCOMPATIVEL - Precisa >= 8.2') . "\n";
echo "Banco: " . ($pdo ? 'CONECTADO' : 'FALHOU') . "\n";
echo "JWT: " . (isset($env['JWT_SECRET']) && strlen($env['JWT_SECRET']) > 0 ? 'OK' : 'FALTA') . "\n";
echo "vendor/: " . (file_exists($base . '/vendor/autoload.php') ? 'OK' : 'FALTA') . "\n";

if (!$phpOk) {
    echo "\n>>> ACAO NECESSARIA: Alterar versao PHP para 8.2+ <<<\n";
    echo ">>> cPanel > MultiPHP Manager > Selecione o dominio > PHP 8.2 <<<\n";
}

echo '</pre>';
