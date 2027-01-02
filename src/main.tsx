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
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} localization={{
      signIn: { start: { title: 'Sign in to Alai', titleCombined: 'Sign in to Alai' } },
      signUp: { start: { title: 'Create your Alai account', titleCombined: 'Create your Alai account' } },
    }}>
      <App />
    </ClerkProvider>
  </StrictMode>,
)
