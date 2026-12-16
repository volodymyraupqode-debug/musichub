<?php
// PHP side: json_decode as a Laravel endpoint would use it (associative arrays and objects) and
// json_encode back with default flags and with the flags a byte-preserving server would need.
// Input: the hex cases of cases.mjs (read through Node to keep one source of truth).
declare(strict_types=1);
$cases = json_decode((string) shell_exec('node -e "import(\'./cases.mjs\').then(m=>console.log(JSON.stringify(m.CASES)))"'), true, 512, JSON_THROW_ON_ERROR);
$flags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION;
foreach ($cases as [$name, $hex]) {
    $bytes = hex2bin($hex);
    $parts = [];
    foreach (['assoc' => true, 'object' => false] as $mode => $assoc) {
        $value = json_decode($bytes, $assoc);
        if (json_last_error() !== JSON_ERROR_NONE) {
            $parts[] = "$mode error: " . json_last_error_msg();
            continue;
        }
        $default = json_encode($value);
        $preserving = json_encode($value, $flags);
        $short = fn (string|false $s) => $s === false ? 'encode-failed' : (strlen($s) > 60 ? substr($s, 0, 57) . '...' : $s);
        $parts[] = "$mode ok " . $short($default) . ($preserving !== $default ? ' | flags ' . $short($preserving) : '');
    }
    printf("%-36s %s\n", $name, implode(' ;; ', $parts));
}
