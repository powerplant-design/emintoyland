<?php

// Production-only overrides — applies when Kirby runs at
// content.emintoyland.com (MyHost). Local dev keeps the loose
// settings in config.php (kql.auth off, allowInsecure on).

return [
    'debug' => false,

    'api' => [
        'basicAuth' => true
        // no allowInsecure: Basic Auth only over HTTPS
    ],

    'kql' => [
        'auth' => true
    ],

    'panel' => [
        'theme' => 'light',
        'css' => 'assets/css/panel.css',
        'install' => true
    ],

    'content' => [
        'salt' => '30871fc62c00bb2bdf11f18ea95800c53bc84ad4a4eebe2633832c6cde193942'
    ],

    'cookie' => [
        'key' => '7d604e427ffb6177c81bc57b7f420f352f84dfdce496e76fd85702fa01d0d169'
    ],

    // POSTed by the netlify-hook plugin on every Panel content save
    'powerplant' => [
        'deployHook' => 'https://api.netlify.com/build_hooks/6b19a901d1fb6befdb0c2060'
    ]
];
