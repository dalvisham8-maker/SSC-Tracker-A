import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { supabaseConfigured } from './lib/supabase'
import { RequireAuth, RequireRole } from './components/layout/guards'
import AppShell from './components/layout/AppShell'
import LoginPage from './pages/LoginPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import JoinPage from './pages/JoinPage'
import HomePage from './pages/HomePage'
import StudentsPage from './pages/StudentsPage'

export default function App() {
  if (!supabaseConfigured) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-2xl font-semibold">SSC Study Tracker</h1>
        <p className="mt-4 rounded bg-amber-100 p-3 text-warn">
          Supabase is not configured. Copy .env.example to .env.local, add your project URL and anon key, then restart.
        </p>
      </main>
    )
  }
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route element={<RequireAuth />}>
            <Route path="/join" element={<JoinPage />} />
            <Route element={<AppShell />}>
              <Route path="/" element={<HomePage />} />
              <Route element={<RequireRole role="teacher" />}>
                <Route path="/students" element={<StudentsPage />} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
