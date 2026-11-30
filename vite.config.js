
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig(({ mode }) => {
  const isOffline = mode === 'offline'

  return {
    plugins: [
      react(),
      tailwindcss(),

      ...(isOffline
        ? [
            viteSingleFile({
              outputFileName: 'MYR-Exchange-Rate-Explorer.html',
            }),
          ]
        : []),
    ],

    base: './',

    build: {
      target: 'esnext',

      outDir: isOffline ? 'dist-offline' : 'dist',

      emptyOutDir: true,

      ...(isOffline
        ? {
            cssCodeSplit: false,
            assetsInlineLimit: Infinity,
          }
        : {}),
    },
  }
})
