import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // VitePWA({
    //   registerType: 'autoUpdate',
    //   workbox: {
    //     globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
    //     runtimeCaching: [
    //       {
    //         urlPattern: /^https:\/\/sg-tracker-backend-.+\.run\.app\/api\/.*/,
    //         handler: 'NetworkFirst',
    //         options: {
    //           cacheName: 'api-cache',
    //           expiration: {
    //             maxEntries: 100,
    //             maxAgeSeconds: 60 * 60 * 24, // 24 hours
    //           },
    //         },
    //       },
    //       {
    //         urlPattern: /^https:\/\/.*\.firebaseapp\.com\/__\/auth\/.*/,
    //         handler: 'NetworkOnly',
    //         options: {
    //           cacheName: 'firebase-auth',
    //         },
    //       },
    //     ],
    //   },
    //   includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'SGTan.png'],
    //   manifest: {
    //     name: 'SG Tracker',
    //     short_name: 'SG Tracker',
    //     description: 'Strokes Gained分析でゴルフの上達をサポート',
    //     theme_color: '#0f172a',
    //     background_color: '#ffffff',
    //     display: 'standalone',
    //     icons: [
    //       {
    //         src: 'SGTan.png',
    //         sizes: '192x192',
    //         type: 'image/png',
    //       },
    //       {
    //         src: 'SGTan.png',
    //         sizes: '512x512',
    //         type: 'image/png',
    //       },
    //     ],
    //   },
    // }),
  ],
  build: {
    // Source maps are disabled in production to reduce file size and download costs
    sourcemap: false,
    // Optimize chunk splitting
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore'],
        },
      },
    },
    // Reduce chunk size warnings threshold
    chunkSizeWarningLimit: 600,
  },
  server: {
    port: 5173,
  },
  // Copy privacy-policy.html and terms-of-service.html to dist on build
  publicDir: 'public',
  css: {
    modules: {
      // CSS Modules の設定
      localsConvention: 'camelCaseOnly',
      generateScopedName: '[name]__[local]___[hash:base64:5]',
    },
    postcss: {
      // CSS Cascade Layers のサポート
      // すべての CSS Modules は自動的に @layer components に配置されます
    },
  },
});
