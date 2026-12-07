<?php

namespace KirbyAuthor;

use Kirby\Cms\App;
use Kirby\Http\Response;

// Serve file content directly via /media-proxy/{uuid-or-filename}
// Bypasses Kirby's media hashing for headless/static build use cases
App::plugin('author/media-proxy', [
    'routes' => [
        [
            'pattern' => 'media-proxy/(:all)',
            'method'  => 'GET',
            'action'  => function ($path) {
                $kirby = App::instance();
                $file = null;

                // Recolour SVGs on the fly: /media-proxy/logo.svg?fill=FC47B3
                $fill = get('fill');

                // Try by UUID first (file://xxx-xxx-xxx format encoded)
                if (str_starts_with($path, 'file-')) {
                    $uuid = 'file://' . str_replace('file-', '', $path, 1);
                    try {
                        $file = $kirby->file($uuid);
                    } catch (\Throwable $e) {}
                }

                // Fallback: filename lookup on site files
                if (!$file) {
                    $file = $kirby->site()->file($path);
                }

                // Fallback: search all pages
                if (!$file) {
                    foreach ($kirby->site()->index() as $page) {
                        if ($f = $page->file($path)) {
                            $file = $f;
                            break;
                        }
                    }
                }

                if (!$file) {
                    return new Response('File not found: ' . $path, 'text/plain', 404);
                }

                $root = $file->root();
                if (!file_exists($root)) {
                    return new Response('File missing on disk', 'text/plain', 404);
                }

                // SVG recolouring: replace existing fills/strokes and
                // inject the colour on the root element
                if ($fill && str_ends_with($root, '.svg')) {
                    $hex = preg_replace('/[^0-9a-fA-F]/', '', $fill);
                    $content = file_get_contents($root);
                    $content = preg_replace('/\sfill="[^"]*"/i', '', $content);
                    $content = preg_replace('/\sstroke="[^"]*"/i', '', $content);
                    $content = preg_replace('/fill:\s*[^;"\'}]+/i', 'fill:#' . $hex, $content);
                    $content = preg_replace('/stroke:\s*[^;"\'}]+/i', 'stroke:#' . $hex, $content);
                    $content = str_replace('<svg ', '<svg fill="#' . $hex . '" stroke="#' . $hex . '" ', $content);
                    return new Response($content, 'image/svg+xml');
                }

                return Response::file($root);
            }
        ]
    ]
]);