import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createApi } from './server/api.js'

const project = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'local-skills',
    configureServer(server) {
      server.middlewares.use(createApi())
    },
    configurePreviewServer(server) {
      server.middlewares.use(createApi())
    },
  }],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    host: '127.0.0.1', port: 4173, strictPort: true, cors: false,
    fs: { allow: [project], deny: ['.env', '.env.*', '**/.git/**', '**/data/**', '**/server/**', '*.{crt,pem}'] },
    watch: { ignored: ['**/data/**'] },
  },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, cors: false },
})
