import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// /api goes to the server part (scripts/dev.mjs starts both). The Host header is kept, so the
// server's «same site» check works from the laptop and from a phone on the home Wi-Fi
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8788', changeOrigin: false } } },
})
