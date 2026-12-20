#!/usr/bin/env node
// Bookkeeping for developer notes in .devnotes/  (used by the /process-notes slash command, usable by hand too)
//
//   node tools/notes.mjs list                  new notes as JSON (oldest first)
//   node tools/notes.mjs claim <id>            new → processing   (fails if the note is not 'new': never handled twice)
//   node tools/notes.mjs message <id> "<summary>"   print the git commit message for this note
//   node tools/notes.mjs finish <id> "<summary>"    processing → processed, stores the summary and the HEAD commit hash
//   node tools/notes.mjs skip <id> "<reason>"       processing → skipped (could not fix / needs a human)
//   node tools/notes.mjs reset <id>                 back to 'new' (e.g. after an interrupted run)
//   node tools/notes.mjs status                     one line per note
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, '.devnotes')
const [cmd, id, ...rest] = process.argv.slice(2)
const text = rest.join(' ').trim()
const die = (m) => { console.error(m); process.exit(1) }

const file = (i) => {
  if (!/^[\w.-]+$/.test(i || '')) die('bad note id')
  return path.join(dir, `${i}.json`)
}
const read = (i) => {
  const f = file(i)
  if (!fs.existsSync(f)) die(`no such note: ${i}`)
  return JSON.parse(fs.readFileSync(f, 'utf8'))
}
const write = (i, rec) => {
  const f = file(i), tmp = `${f}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(rec, null, 2) + '\n')
  fs.renameSync(tmp, f)
}
const all = () => fs.existsSync(dir)
  ? fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('.')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
  : []

function commitMessage(rec, summary) {
  const first = rec.note.split('\n')[0].trim()
  const subject = `fix(devnote): ${first.length > 60 ? first.slice(0, 57) + '…' : first}`
  const quoted = rec.note.split('\n').map((l) => `> ${l}`).join('\n')
  return [
    subject, '',
    `Dev note ${rec.id} (${rec.createdAt})`,
    quoted, '',
    rec.scene ? `Scene: ${rec.scene.name}, tool: ${rec.scene.tool}` : null,
    rec.screenshot ? `Screenshot: .devnotes/${rec.screenshot} (kept locally, not committed)` : null,
    '', summary, '',
    'Roll back with: git revert <this commit>',
  ].filter((l) => l !== null).join('\n')
}

switch (cmd) {
  case 'list': {
    const out = all().filter((r) => r.status === 'new').map((r) => ({
      id: r.id, createdAt: r.createdAt, note: r.note,
      json: `.devnotes/${r.id}.json`, screenshot: r.screenshot ? `.devnotes/${r.screenshot}` : null, errors: r.errors?.length || 0,
    }))
    console.log(JSON.stringify(out, null, 2))
    break
  }
  case 'status':
    for (const r of all()) console.log(`${r.status.padEnd(10)} ${r.id}  ${r.note.split('\n')[0].slice(0, 60)}`)
    break
  case 'claim': {
    const r = read(id)
    if (r.status !== 'new') die(`note ${id} is already '${r.status}' – not handling it again`)
    write(id, { ...r, status: 'processing', claimedAt: new Date().toISOString() })
    console.log(`claimed ${id}`)
    break
  }
  case 'message': {
    if (!text) die('give a summary: message <id> "<summary>"')
    console.log(commitMessage(read(id), text))
    break
  }
  case 'finish': {
    if (!text) die('give a summary: finish <id> "<summary>"')
    const r = read(id)
    if (r.status !== 'processing') die(`note ${id} is '${r.status}', expected 'processing' (claim it first)`)
    let hash = null, subject = ''
    try {
      hash = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root }).toString().trim()
      subject = execFileSync('git', ['log', '-1', '--format=%B'], { cwd: root }).toString()
    } catch { die('not a git repository, or no commit yet – commit the fix first') }
    if (!subject.includes(r.id)) die(`HEAD commit does not mention ${r.id}; commit the fix with: node tools/notes.mjs message ${r.id} "<summary>" | git commit -F -`)
    write(id, { ...r, status: 'processed', summary: text, processedAt: new Date().toISOString(), commit: hash })
    console.log(`processed ${id} → ${hash.slice(0, 8)}`)
    break
  }
  case 'skip': {
    const r = read(id)
    if (r.status !== 'processing') die(`note ${id} is '${r.status}', expected 'processing'`)
    write(id, { ...r, status: 'skipped', summary: text || 'skipped', processedAt: new Date().toISOString() })
    console.log(`skipped ${id}`)
    break
  }
  case 'reset': {
    const r = read(id)
    write(id, { ...r, status: 'new' })
    console.log(`reset ${id}`)
    break
  }
  default:
    die('usage: node tools/notes.mjs list | status | claim <id> | message <id> "<summary>" | finish <id> "<summary>" | skip <id> "<reason>" | reset <id>')
}
