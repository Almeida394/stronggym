<?php
/*
 * Configuração da ligação ao MySQL.
 * Os valores de origem servem para o WampServer/XAMPP: MySQL em 127.0.0.1:3306, utilizador root sem palavra-passe.
 *
 * Para mudar algum valor sem alterar este ficheiro, cria backend/config.local.php (não vai para o GitHub)
 * a devolver só as chaves a substituir, por exemplo:
 *     <?php return ['db_pass' => 'a-minha-palavra-passe'];
 * Também se podem usar as variáveis de ambiente STRONGGYM_DB_HOST, _PORT, _NAME, _USER e _PASS.
 */
$config = [
    'db_host' => getenv('STRONGGYM_DB_HOST') ?: '127.0.0.1',
    'db_port' => (int) (getenv('STRONGGYM_DB_PORT') ?: 3306),
    'db_name' => getenv('STRONGGYM_DB_NAME') ?: 'stronggym',
    'db_user' => getenv('STRONGGYM_DB_USER') ?: 'root',
    'db_pass' => getenv('STRONGGYM_DB_PASS') ?: '',
    // true só quando o site é servido por HTTPS.
    'secure_cookie' => false,
    // Planos, desafios e lotação iniciais (os mesmos da versão online).
    'seed_file' => __DIR__ . '/../frontend/demo-seed.json',
    // Pasta do site, para o recarregamento automático quando um ficheiro muda.
    'frontend_dir' => __DIR__ . '/../frontend',
    // Leitor de comida: chave da API da Anthropic (Claude) para reconhecer a comida pela fotografia.
    // Põe-na em config.local.php (não vai para o GitHub). Vazia = o cliente escreve os ingredientes, como antes.
    'anthropic_api_key' => getenv('ANTHROPIC_API_KEY') ?: '',
    // Só se o PHP não validar o HTTPS (erro de certificado): caminho para o ficheiro cacert.pem.
    'curl_ca_file' => '',
];
$local = __DIR__ . '/config.local.php';
if (is_file($local)) {
    $config = array_merge($config, require $local);
}
return $config;
