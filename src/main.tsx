import { CLERK_PUBLISHABLE_KEY } from './config'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ClerkProvider } from '@clerk/react'
import '@fontsource-variable/inter'
import '@fontsource/outfit/latin-700.css'
import './index.css'
import App from './App.tsx'
import { initTheme } from './theme/theme'

initTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY}>
      <App />
    </ClerkProvider>
  </StrictMode>,
)
