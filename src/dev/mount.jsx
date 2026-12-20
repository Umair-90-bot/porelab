import { createRoot } from 'react-dom/client'
import DevChat from './DevChat.jsx'
import { installDevLog } from './devlog.js'

// DEV ONLY. Own React root, so the game's component tree is untouched.
export function mountDevChat() {
  installDevLog()
  if (document.getElementById('dev-chat-root')) return
  const el = document.createElement('div')
  el.id = 'dev-chat-root'
  document.body.appendChild(el)
  createRoot(el).render(<DevChat />)
}
