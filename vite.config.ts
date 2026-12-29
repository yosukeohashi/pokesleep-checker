import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base: './' にしておくと、GitHub Pages のサブフォルダでもそのまま動く
export default defineConfig({
  plugins: [
    // React Compiler：再描画のむだを自動で減らす（useMemo を手で書かなくても速くなる）
    react({ compiler: true }),
    // PWA：ホーム画面に追加するとアプリのように開き、電波がなくても使える
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'ポケスリ個体値チェッカー',
        short_name: 'ポケスリ判定',
        description: 'ポケモンスリープの個体を、期待値と重み付けで判定するツール',
        lang: 'ja',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f4f6fb',
        theme_color: '#4f5bd5',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true
      }
    })
  ],
  base: './',
  // ビルドした日（＝毎日の自動確認でデータを確かめた日）
  define: { __BUILD_DATE__: JSON.stringify(new Date().toISOString()) },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 }
});
