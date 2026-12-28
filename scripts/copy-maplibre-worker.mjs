#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'node_modules', 'maplibre-gl', 'dist');
const out = path.join(root, 'public', 'maplibre');

const files = ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs'];

fs.mkdirSync(out, { recursive: true });
for (const f of files) {
  const src = path.join(dist, f);
  if (!fs.existsSync(src)) {
    console.error(`[copy-maplibre-worker] missing ${src}`);
    process.exit(1);
  }
  fs.copyFileSync(src, path.join(out, f));
}
console.log('[copy-maplibre-worker] copied', files.join(', '), '→ public/maplibre/');