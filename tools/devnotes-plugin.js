// DEV ONLY Vite plugin: lets the in-game developer chat (F1) save notes into <project>/.devnotes/.
// `apply: 'serve'` means it exists only while `npm run dev` is running – it is not part of `vite build`.
import fs from 'node:fs'
import path from 'node:path'

const MAX_BODY = 30 * 1024 * 1024
const MAX_NOTE = 4000

const pad = (n) => String(n).padStart(2, '0')
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 6).join('-').slice(0, 40) || 'note'

function send(res, code, body) {
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

export default function devnotes() {
  let root = process.cwd()
  return {
    name: 'devnotes',
    apply: 'serve',
    configResolved(cfg) { root = cfg.root },
    configureServer(server) {
      server.middlewares.use('/__devnotes', (req, res) => {
        if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
        // a custom header cannot be sent by a plain cross-site form post
        if (req.headers['x-devnotes'] !== '1') return send(res, 400, { error: 'missing X-Devnotes header' })
        let size = 0
        const chunks = []
        let aborted = false
        req.on('data', (c) => {
          size += c.length
          if (size > MAX_BODY) { aborted = true; send(res, 413, { error: 'note too large' }); req.destroy(); return }
          chunks.push(c)
        })
        req.on('end', () => {
          if (aborted) return
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            const note = typeof body.note === 'string' ? body.note.trim().slice(0, MAX_NOTE) : ''
            if (!note) return send(res, 400, { error: 'empty note' })

            const dir = path.join(root, '.devnotes')
            fs.mkdirSync(dir, { recursive: true })
            // the server picks every file name itself – nothing from the client reaches a path
            const base = `${stamp()}_${slug(note)}`
            let id = base, n = 2
            while (fs.existsSync(path.join(dir, `${id}.json`))) id = `${base}-${n++}`

            let shotFile = null
            const m = typeof body.screenshot === 'string' && body.screenshot.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/)
            if (m) {
              shotFile = `${id}.${m[1] === 'png' ? 'png' : 'jpg'}`
              fs.writeFileSync(path.join(dir, shotFile), Buffer.from(m[2], 'base64'))
            }
            const ctx = body.context && typeof body.context === 'object' ? body.context : {}
            const record = {
              id,
              createdAt: new Date().toISOString(),
              status: 'new', // new → processing → processed | skipped   (see tools/notes.mjs)
              note,
              screenshot: shotFile,
              scene: ctx.scene ?? null,
              player: ctx.player ?? null,
              camera: ctx.camera ?? null,
              progress: ctx.progress ?? null,
              env: ctx.env ?? null,
              errors: Array.isArray(ctx.errors) ? ctx.errors.slice(-20) : [],
              summary: null,
              processedAt: null,
              commit: null,
            }
            // JSON last and atomically, so a reader never sees a note whose screenshot is missing
            const tmp = path.join(dir, `.${id}.json.tmp`)
            fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + '\n')
            fs.renameSync(tmp, path.join(dir, `${id}.json`))
            server.config.logger.info(`\x1b[33m[devnotes]\x1b[0m saved ${id}  “${note.slice(0, 70)}”`, { timestamp: true })
            send(res, 200, { ok: true, id, screenshot: shotFile })
          } catch (e) {
            send(res, 400, { error: `bad request: ${e.message}` })
          }
        })
        req.on('error', () => { if (!res.writableEnded) send(res, 400, { error: 'request failed' }) })
      })
    },
  }
}
