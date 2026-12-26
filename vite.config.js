import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import devnotes from './tools/devnotes-plugin.js'

export default defineConfig({
  // devnotes() only runs under `npm run dev` (apply: 'serve'); it is never part of a production build.
  base: './',
  plugins: [{
    name: 'playables-sdk', apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', '<head><script src="https://www.youtube.com/game_api/v1"></script>')
    }
  }, react(), devnotes()],
  server: { port: 5173, host: true },
})
