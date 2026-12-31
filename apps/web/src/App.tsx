import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { Toaster } from './components/ui/Toast'
import { BootGate, RedirectIfSignedIn, RequireAuth, RequirePermission } from './routes/guards'
import { RealtimeLayout } from './realtime/RealtimeProvider'
import { useAuth } from './store/auth'

import { LandingPage } from './pages/LandingPage'
import { SignInPage } from './features/auth/SignInPage'
import { SignUpPage } from './features/auth/SignUpPage'
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage'
import { OverviewPage } from './pages/OverviewPage'
import { BrowsePage } from './pages/BrowsePage'
import { CourseDetailPage } from './pages/CourseDetailPage'
import { LearnPage } from './pages/LearnPage'
import { MyLearningPage } from './pages/MyLearningPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { ChatPage } from './pages/ChatPage'
import { LiveClassesPage } from './pages/LiveClassesPage'
import { LiveRoomPage } from './pages/LiveRoomPage'
import { StudioPage } from './pages/StudioPage'
import { CourseEditorPage } from './pages/CourseEditorPage'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { AdminPage } from './pages/AdminPage'
import { ReviewQueuePage } from './pages/ReviewQueuePage'
import { ReportsPage } from './pages/ReportsPage'
import { PayoutsPage } from './pages/PayoutsPage'
import { PaymentsPage } from './pages/PaymentsPage'
import { BillingPage } from './pages/BillingPage'
import { SettingsPage } from './pages/SettingsPage'

export default function App() {
  const restore = useAuth((s) => s.restore)

  // One silent refresh on boot; "remember me" is what decides whether it succeeds.
  useEffect(() => {
    void restore()
  }, [restore])

  return (
    <BrowserRouter>
      <BootGate>
        <Routes>
          <Route path="/" element={<LandingPage />} />

          <Route element={<RedirectIfSignedIn />}>
            <Route path="/signin" element={<SignInPage />} />
            <Route path="/signup" element={<SignUpPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Route>

          <Route element={<RequireAuth />}>
            {/* One chat-hub connection for every signed-in page, so an incoming call
                reaches the user wherever they are. */}
            <Route element={<RealtimeLayout />}>
              {/* Full-bleed routes live outside the shell. */}
              <Route path="/app/live/:classId/room" element={<LiveRoomPage />} />
              <Route path="/billing" element={<BillingPage />} />

              <Route path="/app" element={<AppShell />}>
                <Route index element={<OverviewPage />} />
                <Route path="browse" element={<BrowsePage />} />
                <Route path="courses/:idOrSlug" element={<CourseDetailPage />} />
                <Route path="courses/:courseId/learn" element={<LearnPage />} />
                <Route path="courses/:courseId/learn/:lessonId" element={<LearnPage />} />
                <Route path="learning" element={<MyLearningPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="chat" element={<ChatPage />} />
                <Route path="chat/:threadId" element={<ChatPage />} />
                <Route path="live" element={<LiveClassesPage />} />
                <Route path="settings" element={<SettingsPage />} />

                <Route element={<RequirePermission permission="ManageOwnCourses" />}>
                  <Route path="studio" element={<StudioPage />} />
                  <Route path="studio/courses/new" element={<CourseEditorPage />} />
                  <Route path="studio/courses/:courseId" element={<CourseEditorPage />} />
                </Route>

                <Route element={<RequirePermission permission="ViewOwnAnalytics" />}>
                  <Route path="studio/analytics" element={<AnalyticsPage />} />
                </Route>

                <Route element={<RequirePermission permission="ViewPlatformAnalytics" />}>
                  <Route path="admin" element={<AdminPage />} />
                </Route>

                {/*
                  Gated on the permission each one actually needs rather than on the admin
                  console's: somebody who can moderate but cannot see platform analytics
                  should still reach the queue they are there to work.
                */}
                <Route element={<RequirePermission permission="ModerateCourses" />}>
                  <Route path="admin/review" element={<ReviewQueuePage />} />
                  <Route path="admin/reports" element={<ReportsPage />} />
                </Route>

                <Route element={<RequirePermission permission="ManageSubscriptions" />}>
                  <Route path="admin/payouts" element={<PayoutsPage />} />
                  <Route path="admin/payments" element={<PaymentsPage />} />
                </Route>
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BootGate>
      <Toaster />
    </BrowserRouter>
  )
}
