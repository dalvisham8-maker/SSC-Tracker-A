import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { supabaseConfigured } from './lib/supabase'
import { RequireAuth, RequireRole } from './components/layout/guards'
import AppShell from './components/layout/AppShell'
import LoginPage from './pages/LoginPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import JoinPage from './pages/JoinPage'
import ProfilePage from './pages/ProfilePage'
import HomePage from './pages/HomePage'
import StudentsPage from './pages/StudentsPage'
import ChaptersPage from './pages/ChaptersPage'
import TestsPage from './pages/TestsPage'
import PlannerPage from './pages/PlannerPage'
import FeedbackPage from './pages/FeedbackPage'
import DoubtsPage from './pages/DoubtsPage'
import JournalPage from './pages/JournalPage'
import MorePage from './pages/MorePage'
import SubjectsPage from './pages/SubjectsPage'
import NotificationsPage from './pages/NotificationsPage'
import HistoryPage from './pages/HistoryPage'
import AnalyticsPage from './pages/AnalyticsPage'
import ReportsPage from './pages/ReportsPage'
import ReportViewPage from './pages/ReportViewPage'
import MistakesPage from './pages/MistakesPage'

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
              <Route path="/chapters" element={<ChaptersPage />} />
              <Route path="/tests" element={<TestsPage />} />
              <Route path="/mistakes" element={<MistakesPage />} />
              <Route path="/planner" element={<PlannerPage />} />
              <Route path="/feedback" element={<FeedbackPage />} />
              <Route path="/doubts" element={<DoubtsPage />} />
              <Route path="/journal" element={<JournalPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/more" element={<MorePage />} />
              <Route path="/subjects" element={<SubjectsPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/reports/:id" element={<ReportViewPage />} />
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
