// src/viteOutDir.test.js — the build plugins write into the RESOLVED outDir (dec12). `vite build --outDir dist-x` used to
// write the route shells (longshot.html, daily/index.html …) and sitemap.xml into dist/ anyway, so a preview of dist-x served
// dist's stale shell, whose hashed index-*.js no longer existed (the page hung on the loader).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { outDirOf, pageMetaPlugin, sitemapPlugin, PAGE_METAS } from '../vite.config.js';

const SHELL = `<!doctype html><html><head><title>x</title>
<meta name="description" content="d"><link rel="canonical" href="c">
<meta property="og:title" content="t"><meta property="og:description" content="d"><meta property="og:url" content="u">
<meta property="og:image" content="i"><meta property="og:image:type" content="image/png"><meta property="og:image:alt" content="a">
<meta name="twitter:title" content="t"><meta name="twitter:description" content="d">
<meta name="twitter:image" content="i"><meta name="twitter:image:alt" content="a">
<script type="module" src="/assets/index-NEW.js"></script></head><body></body></html>`;

test('outDirOf: the resolved build.outDir (relative to root), else the fallback', () => {
  assert.equal(outDirOf({ root: '/proj', build: { outDir: 'dist-sweep' } }, 'dist'), resolve('/proj', 'dist-sweep'));
  assert.equal(outDirOf({ root: '/proj', build: {} }, 'dist'), 'dist');
  assert.equal(outDirOf(undefined, 'dist'), 'dist');
});

test('pageMetaPlugin writes every route shell into the --outDir folder, not the default dist/', () => {
  const root = mkdtempSync(join(tmpdir(), 'outdir-'));
  try {
    const out = join(root, 'dist-other');
    const def = join(root, 'dist');
    const p = pageMetaPlugin(def);
    p.configResolved({ root, build: { outDir: 'dist-other' } });
    // the build wrote its shell into the resolved folder
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'index.html'), SHELL);
    p.closeBundle();
    for (const m of PAGE_METAS) {
      assert.ok(existsSync(join(out, m.file)), `${m.file} is in the outDir`);
      assert.ok(!existsSync(join(def, m.file)), `${m.file} is NOT written to the default dist/`);
      assert.match(readFileSync(join(out, m.file), 'utf8'), /index-NEW\.js/, `${m.file} points at this build's assets`);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('sitemapPlugin writes sitemap.xml into the --outDir folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'outdir-'));
  try {
    const p = sitemapPlugin(join(root, 'dist'));
    p.configResolved({ root, build: { outDir: 'dist-other' } });
    mkdirSync(join(root, 'dist-other'), { recursive: true });
    p.writeBundle();
    assert.ok(existsSync(join(root, 'dist-other', 'sitemap.xml')));
    assert.ok(!existsSync(join(root, 'dist', 'sitemap.xml')));
  } finally { rmSync(root, { recursive: true, force: true }); }
});
