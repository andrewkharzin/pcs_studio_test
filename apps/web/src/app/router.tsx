import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppShell } from './shell/AppShell'
import { ProjectLayout } from './shell/ProjectLayout'
import { Landing } from './routes/Landing'
import { Login } from './routes/Login'
import { ProjectsList } from './routes/ProjectsList'
import { PublicViewer } from './routes/PublicViewer'
import { RequireAuth } from './routes/RequireAuth'

export const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  { path: '/login', element: <Login /> },
  {
    path: '/app',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <ProjectsList /> },
      {
        path: 'admin',
        lazy: () => import('@/features/admin/route'),
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: 'dashboard', lazy: () => import('@/features/admin/dashboard/route') },
          { path: 'users', lazy: () => import('@/features/admin/users/route') },
          { path: 'catalog', lazy: () => import('@/features/admin/catalog/route') },
          { path: 'moderation', lazy: () => import('@/features/admin/moderation/route') },
          { path: 'landing', lazy: () => import('@/features/admin/landing/route') },
          { path: 'settings', lazy: () => import('@/features/admin/settings/route') },
        ],
      },
      {
        path: 'p/:projectId',
        element: <ProjectLayout />,
        children: [
          { index: true, element: <Navigate to="object" replace /> },
          { path: 'object', lazy: () => import('@/features/object/route') },
          { path: 'circuits', lazy: () => import('@/features/circuits/route') },
          { path: 'panel', lazy: () => import('@/features/panel/route') },
          { path: 'sim', lazy: () => import('@/features/simulator/route') },
          { path: 'scheme', lazy: () => import('@/features/scheme/route') },
          { path: 'sddv', lazy: () => import('@/features/sddv/route') },
          { path: 'cables', lazy: () => import('@/features/cables/route') },
          { path: 'catalog', lazy: () => import('@/features/catalog/route') },
          { path: 'collab', lazy: () => import('@/features/collab/route') },
          { path: 'journal', lazy: () => import('@/features/journal/route') },
          { path: 'report', lazy: () => import('@/features/report/route') },
        ],
      },
    ],
  },
  { path: '/sddv/:projectId', lazy: () => import('@/features/sddv/window') },
  { path: '/device/:code', lazy: () => import('@/features/device/route') },
  { path: '/share/:token', element: <PublicViewer /> },
  { path: '*', element: <Landing /> },
])
