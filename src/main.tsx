import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { initSiteColor } from './lib/siteColor'
import App from './App.tsx'

initSiteColor()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
