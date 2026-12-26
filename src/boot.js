import { platform } from './platform.js'

// Read cloud preferences before the store is constructed.
Promise.all([platform.init(), import('./sim.js')]).then(() => import('./main.jsx')).catch(() => {
  platform.sdk?.health?.logError()
  document.getElementById('root').textContent = 'Studio failed to load. Please reopen PoreLab.'
})
