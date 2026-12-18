import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    rolldownOptions: {
      transform: { target: 'es2020' },
    } as never,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true as unknown as string[],
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true as unknown as string[],
  },
  build: {
    target: ['es2020', 'chrome92'],
    chunkSizeWarningLimit: 2000,
  },
})
