import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/admin/api': {
        target: 'http://localhost:17001',
        changeOrigin: true,
      },
    },
  },
})
