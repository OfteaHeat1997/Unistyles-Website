import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Use the same storefront API paths in Vite and production Nginx.
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:3000'
const DIRECTUS_URL = process.env.DIRECTUS_URL || 'http://localhost:8055'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/ws': { target: BACKEND_URL, ws: true, changeOrigin: true },
      '/api': {
        target: BACKEND_URL,
        changeOrigin: true,
        secure: false
      },
      // Directus REST/items endpoints, used when VITE_DIRECTUS_URL is empty
      // and the dev frontend wants to share the dev server origin.
      '/items': {
        target: DIRECTUS_URL,
        changeOrigin: true,
        secure: false
      },
      '/assets': {
        target: DIRECTUS_URL,
        changeOrigin: true,
        secure: false
      }
    }
  },
  build: {
    target: 'es2015',
    sourcemap: false,
    rollupOptions: {
      input: { main: "index.html", studio: "portada-directus.html" },
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'router': ['react-router-dom'],
          'query': ['@tanstack/react-query']
        }
      }
    }
  },
  resolve: {
    alias: {
      '@': '/src',
      '@components': '/src/components',
      '@pages': '/src/pages',
      '@styles': '/src/styles',
      '@assets': '/src/assets',
      '@config': '/src/config',
      '@stores': '/src/stores',
      '@utils': '/src/utils'
    }
  }
})
