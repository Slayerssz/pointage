import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // La version de ce poste, pour l'assistant (« quels postes ne sont pas à jour ? ») :
  // le commit chez Vercel, sinon le jour de la construction.
  define: {
    __VERSION_APP__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7)
      || new Date().toISOString().slice(0, 10)),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // « prompt » et non plus « autoUpdate » (22 déc. 2026) : une nouvelle
      // version ne recharge plus la page toute seule, elle est proposée
      // par l'avis en bas à gauche (src/lib/miseAJourSite.ts).
      registerType: 'prompt',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Pointage',
        short_name: 'Pointage',
        description: 'Système de pointage du personnel',
        lang: 'fr',
        start_url: '/',
        display: 'standalone',
        background_color: '#0f172a',
        theme_color: '#0f172a',
        // Idée 270 de l'assistant : un appui long sur l'icône ouvre l'assistant.
        shortcuts: [{ name: 'Assistant', short_name: 'Assistant', url: '/?assistant=1', icons: [{ src: '/pwa-192.png', sizes: '192x192' }] }],
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell only — data (Supabase) always goes to the network.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        runtimeCaching: [
          /* LES DICTIONNAIRES DE L'O.C.R. — 2,3 Mo. Ils ne sont PAS
             dans le préchargement : les faire descendre à l'ouverture
             punirait le superviseur qui ne lira jamais un scan, sur un
             téléphone et en 3G. Ils descendent la première fois qu'on
             s'en sert, et restent ensuite — l'O.C.R. marche alors sans
             réseau, ce qui compte dans un bureau dont la ligne tombe.
             Ces fichiers ne changent jamais : on les garde un an. */
          {
            urlPattern: /\/ocr\/.*\.traineddata\.gz$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ocr-dictionnaires',
              expiration: { maxEntries: 8, maxAgeSeconds: 365 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
})
