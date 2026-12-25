import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

const MAPS = 'https://tiles.openfreemap.org https://tile.openstreetmap.org';
/** wasm-unsafe-eval and data: in connect-src are needed by the PDF writer, inline styles by Mantine and MapLibre. */
export const POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${MAPS}`,
  "font-src 'self' data:",
  `connect-src 'self' data: blob: ${MAPS} https://nominatim.openstreetmap.org https://overpass-api.de https://tiles.mapterhorn.com`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Only in the build: the development server needs inline scripts. */
export function securityPolicy(): Plugin {
  return {
    name: 'sunny-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY },
        injectTo: 'head-prepend',
      },
      {
        tag: 'meta',
        attrs: { name: 'referrer', content: 'strict-origin-when-cross-origin' },
        injectTo: 'head-prepend',
      },
    ],
  };
}

/** Writes a service worker that keeps the files of this version. Map tiles are not stored: the tile servers do not allow it. */
export function offline(): Plugin {
  return {
    name: 'sunny-offline',
    apply: 'build',
    generateBundle(_o, bundle) {
      const files = Object.keys(bundle)
        .filter((f) => !f.endsWith('.map') && f !== 'index.html')
        .sort();
      const hash = createHash('sha256');
      for (const f of Object.keys(bundle).sort()) {
        const x = bundle[f]!;
        hash.update(f).update(x.type === 'chunk' ? x.code : x.source);
      }
      const list = JSON.stringify([
        './',
        ...files.map((f) => `./${f}`),
        './icon.svg',
        './manifest.webmanifest',
      ]);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = 'sunny-${hash.digest('hex').slice(0, 12)}';
const FILES = ${list};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) =>
  Promise.all(keys.filter((k) => k.startsWith('sunny-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true, ignoreVary: true })).then((r) => r ?? fetch(e.request)));
});
`,
      });
    },
  };
}
