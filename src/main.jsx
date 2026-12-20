import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { useStore } from './store.js'

if (typeof window !== 'undefined') window.__store = useStore

createRoot(document.getElementById('root')).render(<App />)

// Developer chat (F1): dev server only. `import.meta.env.DEV` is replaced by `false` in production
// builds, so this whole branch and everything under src/dev/ is removed from what ships to players.
if (import.meta.env.DEV) import('./dev/mount.jsx').then((m) => m.mountDevChat())
