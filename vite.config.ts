/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';

// HTTPS=1 enables a self-signed certificate so the iPhone can use the
// microphone over the local network (getUserMedia requires a secure context).
const https = process.env.HTTPS === '1';

// Production only: the dev server injects inline scripts that this policy would block.
// Everything is same-origin; the app makes no network calls. 'unsafe-inline' styles: React style attributes.
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "media-src 'self' blob:", "connect-src 'self'",
  "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'none'",
].join('; ');
const securityHeaders = {
  name: 'soulwave-security-meta',
  apply: 'build' as const,
  transformIndexHtml: (html: string) =>
    html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta name="referrer" content="no-referrer" />`),
};

export default defineConfig({
  base: './',
  plugins: [
    react(),
    securityHeaders,
    ...(https ? [basicSsl()] : []),
    VitePWA({
      // 'prompt': never reload mid-practice; the app shows a "new version" banner instead.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/icon.svg', 'worklets/*.js'],
      manifest: {
        name: 'Soulwave',
        short_name: 'Soulwave',
        description: 'Discover. Liberate. Express. — a private voice & guitar practice space.',
        theme_color: '#1f1b18',
        background_color: '#1f1b18',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
