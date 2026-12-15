import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'mm-design/tokens/colors.css'
import 'mm-design/tokens/typography.css'
import 'mm-design/tokens/spacing.css'
import './i18n'
import './index.css'
import App from './App.jsx'
import { keepPrerendered, shellIsFor } from './lib/keepPrerendered'

const mount = (el) => createRoot(el).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

const root = document.getElementById('root')
if (root) {
  if (root.firstElementChild && shellIsFor(window.location.pathname)) keepPrerendered(root, mount)
  else mount(root)
}
