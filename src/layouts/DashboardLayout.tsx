import { Suspense, useEffect, useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { Sidebar } from '../components/Sidebar';
import { TopNav } from '../components/TopNav';
import { FullScreenError, Loading } from '../components/ui';
import { connectData, disconnectData, reload, useData } from '../lib/store';
import { signOut, useSession } from '../lib/session';
import { User } from '../types';

export function DashboardLayout({ user }: { user: User | null }) {
  const { pathname, search } = useLocation();
  const { left } = useSession();
  if (!user) return <Navigate to="/login" replace state={left ? null : { from: pathname + search }} />;
  return <SignedIn key={user.id} user={user} />;
}

function SignedIn({ user }: { user: User }) {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const { loaded, loadError } = useData();

  useEffect(() => {
    connectData(user);
    return disconnectData;
    // Reconnect only for a different person, not when they edit their profile
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  if (!loaded)
    return loadError ? <FullScreenError message={loadError} onRetry={() => void reload()} /> : <Loading full />;

  const logout = () => void signOut();
  return (
    <div className="page-bg flex min-h-screen">
      <Sidebar user={user} onLogout={logout} open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:ml-64">
        <TopNav user={user} onLogout={logout} onMenu={() => setMenuOpen(true)} />
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
