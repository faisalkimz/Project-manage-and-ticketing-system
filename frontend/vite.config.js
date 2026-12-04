import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // Backend the dev server proxies to. Override with VITE_BACKEND_ORIGIN from the
  // shell or frontend/.env.local when the API runs somewhere other than 8000.
  const env = loadEnv(mode, '.', '')
  const backend = process.env.VITE_BACKEND_ORIGIN || env.VITE_BACKEND_ORIGIN || 'http://127.0.0.1:8000'

  return {
    plugins: [react()],
    server: {
      proxy: {
        // Same-origin API + uploaded media: no CORS, and EventSource streams work.
        '/api': { target: backend, changeOrigin: true },
        '/media': { target: backend, changeOrigin: true },
        '/static': { target: backend, changeOrigin: true },
      },
    },
    build: {
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-ui': ['lucide-react'],
            'vendor-state': ['zustand', 'axios'],
          }
        }
      }
    }
  }
})
