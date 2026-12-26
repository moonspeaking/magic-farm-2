import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import assetsManifest from "./public/data/assets_manifest.json" with { type: "json" };

// Ядро фермы из манифеста ассетов (tools/asset_manifest.py) добавляем в precache SW,
// чтобы игра открывалась офлайн без предварительного визита на ферму.
const corePrecacheAssets = assetsManifest.precache;

// base: "./" — пути относительные, сборка работает и в подпапке GitHub Pages
export default defineConfig({
  base: "./",
  server: { host: true, port: 5173 },
  build: { target: "es2022", assetsInlineLimit: 0 },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      manifest: false, // свой public/manifest.webmanifest
      // ядро фермы (анимации, иконки, помощник) — в precache, чтобы игра запускалась офлайн
      includeAssets: corePrecacheAssets,
      workbox: {
        // В precache — только оболочка и мелкое UI/данные; тяжёлые ассеты и звук
        // кэшируются по мере загрузки экранов (runtimeCaching ниже) и дальше работают офлайн.
        globPatterns: [
          "**/*.{js,css,html,webmanifest}",
          "data/**/*.json",
          "fonts/**/*",
          "ui/**/*",
          "cursors/**/*",
          "favicon.png",
          "icon-*.png",
        ],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /\/assets\/.*\.(?:webp|json|png)$/i,
            handler: "CacheFirst",
            options: {
              cacheName: "farm-assets",
              expiration: { maxEntries: 4000, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\/audio\/.*\.ogg$/i,
            handler: "CacheFirst",
            options: {
              cacheName: "farm-audio",
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
