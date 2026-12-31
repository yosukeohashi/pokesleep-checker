import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';

// 最後に中身が変わった日（git の最後のコミット）。毎日の自動公開で中身が同じなら、ファイルも同じになり、
// 「新しいバージョンがあります」が毎日出たり、全部を読み直したりしない
const lastChange = (() => { try { return new Date(execSync('git log -1 --format=%cI', { encoding: 'utf8' }).trim()).toISOString(); } catch { return new Date().toISOString(); } })();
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
        id: './',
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
  define: { __BUILD_DATE__: JSON.stringify(lastChange) },
  worker: { format: 'es' },
  build: {
    target: 'es2022', chunkSizeWarningLimit: 900,
    // React と大きなデータは別のファイルに（どちらかだけ変わったとき、もう片方はキャッシュがそのまま効く）
    rolldownOptions: { output: { advancedChunks: { groups: [
      { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
      { name: 'data', test: /src[\\/]data[\\/]/ }
    ] } } }
  }
});
