import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { Toaster } from 'sonner';
import { DashboardLayout } from './layouts/DashboardLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { PatientsPage } from './pages/PatientsPage';
import { PatientChartPage } from './pages/PatientChartPage';
import { ConsultationsPage } from './pages/ConsultationsPage';
import { ConsultationRoomPage } from './pages/ConsultationRoomPage';
import { JoinConsultationPage } from './pages/JoinConsultationPage';
import { VoiceTestPage } from './pages/VoiceTestPage';
import { ActivityLogPage } from './pages/ActivityLogPage';
import { FlaggedPage } from './pages/FlaggedPage';
import { AdminPage } from './pages/AdminPage';
import { SettingsPage } from './pages/SettingsPage';
import { useTheme } from './lib/theme';
import { mockDoctors } from './data/mockData';
import { User, Role } from './types';

// key={id}: each patient gets a fresh page, so nothing from the previous patient can carry over
function PatientChartRoute({ user }: { user: User }) {
  const { id } = useParams();
  return <PatientChartPage key={id} user={user} />;
}

function ConsultationRoute({ user }: { user: User }) {
  const { id } = useParams();
  return <ConsultationRoomPage key={id} user={user} />;
}

export function App() {
  const { dark } = useTheme();
  // Keep the signed-in user across page refreshes (demo only - no real backend)
  const [user, setUserState] = useState<User | null>(() => {
    try {
      const saved = sessionStorage.getItem('medscribe_user');
      return saved ? (JSON.parse(saved) as User) : null;
    } catch {
      return null;
    }
  });
  const setUser = (u: User | null) => {
    setUserState(u);
    try {
      if (u) sessionStorage.setItem('medscribe_user', JSON.stringify(u));
      else sessionStorage.removeItem('medscribe_user');
    } catch {
      /* storage unavailable - ignore */
    }
  };
  const handleLogin = async (email: string, role: Role) => {
    // Simulate API call
    await new Promise((resolve) => setTimeout(resolve, 500));
    const doctor = mockDoctors[0];
    setUser(
      role === 'Doctor'
        ? { id: doctor.id, name: doctor.name, email, role }
        : { id: 'admin', name: 'Admin User', email, role }
    );
  };
  const handleLogout = () => setUser(null);

  return (
    <BrowserRouter>
      <Toaster position="top-right" richColors closeButton theme={dark ? 'dark' : 'light'} />
      <Routes>
        <Route
          path="/login"
          element={user ? <Navigate to="/dashboard" replace /> : <LoginPage onLogin={handleLogin} />}
        />
        {/* The patient's side of a video visit: no account needed */}
        <Route path="/join/:room" element={<JoinConsultationPage />} />

        <Route element={<DashboardLayout user={user} onLogout={handleLogout} />}>
          <Route path="/dashboard" element={<DashboardPage user={user!} />} />
          <Route path="/patients" element={<PatientsPage user={user!} />} />
          <Route path="/patients/:id" element={<PatientChartRoute user={user!} />} />
          <Route path="/consultations" element={<ConsultationsPage />} />
          <Route path="/consultations/:id" element={<ConsultationRoute user={user!} />} />
          <Route path="/voice-test" element={<VoiceTestPage />} />
          <Route path="/flagged" element={<FlaggedPage user={user!} />} />
          <Route path="/activity" element={<ActivityLogPage />} />
          <Route path="/settings" element={<SettingsPage user={user!} />} />
          <Route
            path="/admin"
            element={user?.role === 'Administrator' ? <AdminPage user={user} /> : <Navigate to="/dashboard" replace />}
          />
        </Route>

        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
