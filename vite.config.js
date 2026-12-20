import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import devnotes from './tools/devnotes-plugin.js'

export default defineConfig({
  // devnotes() only runs under `npm run dev` (apply: 'serve'); it is never part of a production build.
  plugins: [react(), devnotes()],
  server: { port: 5173, host: true },
})
