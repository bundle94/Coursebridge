import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // 5173 by default; honours PORT so several checkouts can run side by side.
    port: Number(process.env.PORT ?? 5173),
  },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Keep the PDF engine and the realtime stack out of the initial bundle.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          pdf: ['react-pdf', 'pdfjs-dist'],
          realtime: ['@microsoft/signalr'],
          motion: ['framer-motion'],
        },
      },
    },
  },
})
