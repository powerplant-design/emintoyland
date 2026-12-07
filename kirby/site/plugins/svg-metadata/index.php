<?php

use Kirby\Sane\Svg;

Kirby::plugin('emintoyland/svg-metadata', [
	// Designer-exported SVGs (Inkscape / Illustrator) ship inert metadata
	// blocks — Dublin Core / Creative Commons / RDF / editor settings.
	// Kirby's strict SVG sanitizer rejects their namespaces and tags.
	// Extend the allowlists so publication logos upload cleanly while
	// script/handler protections stay untouched.
	'loaded' => function () {
		Svg::$allowedNamespaces += [
			'dc'       => 'http://purl.org/dc/elements/1.1/',
			'cc'       => 'http://creativecommons.org/ns#',
			'rdf'      => 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
			'sodipodi' => 'http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd',
			'inkscape' => 'http://www.inkscape.org/namespaces/inkscape',
		];

		Svg::$allowedAttrPrefixes[] = 'rdf:';
		Svg::$allowedAttrPrefixes[] = 'cc:';
		Svg::$allowedAttrPrefixes[] = 'dc:';
		Svg::$allowedAttrPrefixes[] = 'sodipodi:';
		Svg::$allowedAttrPrefixes[] = 'inkscape:';

		Svg::$allowedTags += [
			'metadata'            => true,
			'rdf:RDF'             => true,
			'cc:Work'             => true,
			'dc:format'           => true,
			'dc:type'             => true,
			'dc:title'            => true,
			'dc:date'             => true,
			'dc:creator'          => true,
			'sodipodi:namedview'  => true,
		];
	},
]);
