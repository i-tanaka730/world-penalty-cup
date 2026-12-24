import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  base: './', build: { target: 'es2022', chunkSizeWarningLimit: 4000, rollupOptions: { output: { manualChunks: (id: string) => (id.includes('rapier') ? 'rapier' : id.includes('node_modules/three') ? 'three' : undefined) } } },
  plugins: [VitePWA({
    registerType: 'prompt', includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
    manifest: { name: 'WORLD PENALTY CUP', short_name: 'WPC', description: '本格3D PKゲーム', lang: 'ja', display: 'fullscreen', orientation: 'landscape', start_url: './', scope: './', background_color: '#070b1c', theme_color: '#070b1c', categories: ['games', 'sports'], icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] },
    workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webp,glb,bin,json,woff2,wasm}'], maximumFileSizeToCacheInBytes: 6e6, cleanupOutdatedCaches: true, navigateFallback: 'index.html' },
  })],
});
