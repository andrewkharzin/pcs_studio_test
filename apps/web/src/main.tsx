import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import '@nocturne/ui/styles.css'
import './app/shell/shell.css'
import { router } from './app/router'
import { initAuth } from './features/auth/authStore'

// Подписка на сессию Supabase до первого рендера: шапка и RequireAuth видят актуальный статус.
initAuth()

const container = document.getElementById('root')
if (!container) throw new Error('Root element #root not found')

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
