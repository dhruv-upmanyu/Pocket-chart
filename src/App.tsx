import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Toaster } from 'sonner';
import { DashboardLayout } from './layouts/DashboardLayout';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage, SetupPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { FullScreenError, Loading } from './components/ui';
import { ErrorBoundary } from './components/ErrorBoundary';
import { checkSession, useSession } from './lib/session';
import { useTheme } from './lib/theme';
import type { User } from './types';

const PatientsPage = lazy(() => import('./pages/PatientsPage').then((m) => ({ default: m.PatientsPage })));
const PatientChartPage = lazy(() => import('./pages/PatientChartPage').then((m) => ({ default: m.PatientChartPage })));
const SchedulePage = lazy(() => import('./pages/SchedulePage').then((m) => ({ default: m.SchedulePage })));
const ConsultationsPage = lazy(() => import('./pages/ConsultationsPage').then((m) => ({ default: m.ConsultationsPage })));
const ConsultationRoomPage = lazy(() => import('./pages/ConsultationRoomPage').then((m) => ({ default: m.ConsultationRoomPage })));
const JoinConsultationPage = lazy(() => import('./pages/JoinConsultationPage').then((m) => ({ default: m.JoinConsultationPage })));
const VoiceTestPage = lazy(() => import('./pages/VoiceTestPage').then((m) => ({ default: m.VoiceTestPage })));
const FlaggedPage = lazy(() => import('./pages/FlaggedPage').then((m) => ({ default: m.FlaggedPage })));
const ActivityLogPage = lazy(() => import('./pages/ActivityLogPage').then((m) => ({ default: m.ActivityLogPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));

// key={id}: each patient gets a fresh page, so nothing from the previous patient can carry over
function PatientChartRoute({ user }: { user: User }) {
  const { id } = useParams();
  return <PatientChartPage key={id} user={user} />;
}

function ConsultationRoute({ user }: { user: User }) {
  const { id } = useParams();
  return <ConsultationRoomPage key={id} user={user} />;
}

/** Everything except the patient's video link needs to know who is signed in. */
function SessionGate() {
  const { phase, error } = useSession();
  const { pathname } = useLocation();

  useEffect(() => {
    void checkSession();
  }, []);

  if (phase === 'loading') return <Loading full />;
  if (phase === 'unreachable') return <FullScreenError message={error} onRetry={() => void checkSession()} />;
  if (phase === 'setup' && pathname !== '/setup') return <Navigate to="/setup" replace />;
  return <Outlet />;
}

function SignedOutOnly() {
  const { phase } = useSession();
  const from = (useLocation().state as { from?: unknown } | null)?.from;
  if (phase !== 'in') return <Outlet />;
  // Back to the page they were on, if it is one of ours
  const target = typeof from === 'string' && /^\/(?![/\\])/.test(from) ? from : '/dashboard';
  return <Navigate to={target} replace />;
}

function AppRoutes() {
  const { phase, user } = useSession();
  // Protected elements are created here but only rendered once DashboardLayout has a user
  const me = user as User;

  return (
    <Routes>
      {/* The patient's side of a video visit: no account needed */}
      <Route path="/join/:room" element={<JoinConsultationPage />} />

      <Route element={<SessionGate />}>
        <Route path="/reset" element={<ResetPasswordPage />} />
        <Route element={<SignedOutOnly />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot" element={<ForgotPasswordPage />} />
          <Route path="/setup" element={phase === 'setup' ? <SetupPage /> : <Navigate to="/login" replace />} />
        </Route>

        <Route element={<DashboardLayout user={user} />}>
          <Route path="/dashboard" element={<DashboardPage user={me} />} />
          <Route path="/patients" element={<PatientsPage user={me} />} />
          <Route path="/patients/:id" element={<PatientChartRoute user={me} />} />
          <Route path="/schedule" element={<SchedulePage />} />
          <Route path="/consultations" element={<ConsultationsPage />} />
          <Route path="/consultations/:id" element={<ConsultationRoute user={me} />} />
          <Route path="/voice-test" element={<VoiceTestPage />} />
          <Route path="/flagged" element={<FlaggedPage />} />
          <Route path="/activity" element={<ActivityLogPage />} />
          <Route path="/settings" element={<SettingsPage user={me} />} />
          <Route
            path="/admin"
            element={user?.role === 'Administrator' ? <AdminPage user={user} /> : <Navigate to="/dashboard" replace />}
          />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}

export function App() {
  const { dark } = useTheme();
  return (
    <ErrorBoundary>
      <BrowserRouter>
        {/* Centred below the top bar: clear of the bell, the profile menu and each page's main button */}
        <Toaster position="top-center" offset={{ top: 76 }} mobileOffset={{ top: 72 }} richColors closeButton theme={dark ? 'dark' : 'light'} />
        <Suspense fallback={<Loading full />}>
          <AppRoutes />
        </Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
