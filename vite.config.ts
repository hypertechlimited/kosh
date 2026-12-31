import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const rawBase =
    process.env.VITE_BASE_PATH ||
    (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REPOSITORY
      ? `/${process.env.GITHUB_REPOSITORY.split('/')[1]}/`
      : '/');
  const basePath = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
        manifest: {
          id: basePath,
          name: 'Kosh — IRD Nepal Accounting',
          short_name: 'Kosh',
          description:
            'Offline-first IRD-compliant accounting, 13% VAT e-billing, Bikram Sambat ledger, and TDS management for Nepali businesses.',
          theme_color: '#0F172A',
          background_color: '#F8FAFC',
          display: 'standalone',
          start_url: basePath,
          scope: basePath,
          icons: [
            {
              src: `${basePath}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,webp,svg,woff,woff2}'],
          globIgnores: ['**/ocr/**'],
          cleanupOutdatedCaches: true,
          navigateFallback: `${basePath}index.html`,
          navigateFallbackDenylist: [/^\/api\//, /\/ocr\//],
          runtimeCaching: [
            {
              urlPattern: /\/ocr\/.+\.(?:js|wasm|gz|traineddata)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'kosh-offline-ocr-pack',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        // Dev SW registration relies on Vite HMR (import.meta.hot.send), which throws
        // SendBeforeConnectError in Vite 8 when HMR is disabled (server.ts / DISABLE_HMR).
        // Production builds still emit the full Workbox service worker and web manifest.
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    worker: {
      format: 'es' as const,
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'icons',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 20,
              },
              {
                name: 'plugins-engine',
                test: /[\\/]src[\\/]core[\\/]plugins[\\/]/,
                priority: 19,
              },
              {
                name: 'feature-engines',
                test: /[\\/]src[\\/]core[\\/](pdfWriter|posQuickGrid|posHotkeys|lowStockReorder|transferVoucherEngine|billSummaryLink|qrDecoder)/,
                priority: 18,
              },
              {
                name: 'core-engines',
                test: /[\\/]src[\\/]core[\\/](tallyImport|tallyExport|excelExport|auditPack|csvImport|shareTemplates|fyArchive|serverSync|printEngine|nepalTaxSuite|offlineComplianceEngine|automationEngine|crmEngine|dispatchEngine|procurementEngine|closeChecklist|bankCsvImport)/,
                priority: 15,
              },
              {
                name: 'kosh-core',
                test: /[\\/]src[\\/]core[\\/]/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
