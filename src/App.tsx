import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { AppShell, AdminShell } from './components/Layout'
import AuthPage from './pages/AuthPage'
import Landing from './pages/Landing'
import StudentHome from './pages/student/Home'
import StudentApply from './pages/student/Apply'
import StudentProfile from './pages/student/Profile'
import NotificationsPage from './pages/Notifications'
import AdminDashboard from './pages/admin/Dashboard'
import AdminRequests from './pages/admin/Requests'
import AdminRequestDetail from './pages/admin/RequestDetail'
import AdminStudents from './pages/admin/Students'
import AdminStages from './pages/admin/Stages'
import AdminSettings from './pages/admin/Settings'

function StudentRoutes() {
  return (
    <AppShell>
      <Routes>
        <Route path="/student" element={<StudentHome />} />
        <Route path="/student/apply" element={<StudentApply />} />
        <Route path="/student/profile" element={<StudentProfile />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="*" element={<Navigate to="/student" replace />} />
      </Routes>
    </AppShell>
  )
}

function AdminRoutes() {
  return (
    <AdminShell>
      <Routes>
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/requests" element={<AdminRequests />} />
        <Route path="/admin/requests/:id" element={<AdminRequestDetail />} />
        <Route path="/admin/students" element={<AdminStudents />} />
        <Route path="/admin/stages" element={<AdminStages />} />
        <Route path="/admin/settings" element={<AdminSettings />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </AdminShell>
  )
}

function Gate() {
  const { profile, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 text-sm text-brand-500">
        Loading…
      </div>
    )
  }

  if (!profile) return <Navigate to="/" replace />
  if (profile.role === 'admin') return <AdminRoutes />
  return <StudentRoutes />
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/*" element={<Gate />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
