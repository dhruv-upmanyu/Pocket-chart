import { useMemo } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ActivityIcon,
  CalendarIcon,
  CrossIcon,
  EarIcon,
  FlagIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  SettingsIcon,
  ShieldAlertIcon,
  UsersIcon,
  VideoIcon,
  type LucideIcon
} from 'lucide-react';
import { useData } from '../lib/store';
import { computeFlags } from '../lib/clinical';
import { User } from '../types';

interface SidebarProps {
  user: User;
  onLogout: () => void;
  open: boolean; // only matters on small screens
  onClose: () => void;
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
    isActive ? 'bg-blue-600 text-white' : 'text-ink-300 hover:bg-ink-800 hover:text-white'
  }`;

function Item({ to, icon: Icon, label, count }: { to: string; icon: LucideIcon; label: string; count?: number }) {
  return (
    <NavLink to={to} className={linkClass}>
      <Icon className="h-5 w-5 shrink-0" />
      <span className="flex-1">{label}</span>
      {!!count && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">{count}</span>}
    </NavLink>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => (
  <div className="mb-1 mt-5 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-400 first:mt-0">{children}</div>
);

export function Sidebar({ user, onLogout, open, onClose }: SidebarProps) {
  const { patients, charts, accounts } = useData();
  const waiting = accounts.filter((a) => a.status === 'pending').length;
  const critical = useMemo(
    () => computeFlags(patients, charts).filter((f) => f.metrics[0].severity === 'critical').length,
    [patients, charts]
  );

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-ink-950/60 lg:hidden" onClick={onClose} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-ink-800 bg-ink-900 transition-transform lg:visible lg:translate-x-0 ${
          open ? 'visible translate-x-0' : 'invisible -translate-x-full'
        }`}>
        <div className="flex h-16 shrink-0 items-center gap-3 px-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-teal-400 text-white">
            <CrossIcon className="h-5 w-5 fill-current" />
          </span>
          <div className="leading-tight">
            <p className="font-bold text-white">MedScribe AI</p>
            <p className="text-xs text-ink-400">Pocket Chart</p>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-4">
          <Heading>Care</Heading>
          <Item to="/dashboard" icon={LayoutDashboardIcon} label="Dashboard" />
          <Item to="/patients" icon={UsersIcon} label="Patient Charts" />
          <Item to="/schedule" icon={CalendarIcon} label="Schedule" />
          <Item to="/consultations" icon={VideoIcon} label="Video Consultation" />
          <Item to="/flagged" icon={FlagIcon} label="View Flagged" count={critical} />

          <Heading>Tools</Heading>
          <Item to="/voice-test" icon={EarIcon} label="Voice Test" />
          <Item to="/activity" icon={ActivityIcon} label="Activity Logs" />

          {user.role === 'Administrator' && (
            <>
              <Heading>Administration</Heading>
              <Item to="/admin" icon={ShieldAlertIcon} label="System Admin" count={waiting} />
            </>
          )}
        </nav>

        <div className="flex flex-col gap-1 border-t border-ink-800 p-3">
          <Item to="/settings" icon={SettingsIcon} label="Settings" />
          <button
            onClick={onLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-ink-300 transition-colors hover:bg-ink-800 hover:text-white">
            <LogOutIcon className="h-5 w-5 shrink-0" />
            Logout
          </button>
        </div>
      </aside>
    </>
  );
}
