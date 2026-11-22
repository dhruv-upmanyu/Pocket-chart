import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ActivityIcon,
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  CloudOffIcon,
  CloudUploadIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  SearchIcon,
  SunIcon,
  UserPlusIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { User } from '../types';
import { useData } from '../lib/store';
import { markNotificationsRead } from '../lib/actions';
import { setTheme, useTheme } from '../lib/theme';
import { timeAgo } from '../lib/format';
import { Avatar } from './ui';

interface TopNavProps {
  user: User;
  onLogout: () => void;
  onMenu: () => void;
}

const dropdown = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 8 },
  transition: { duration: 0.15 }
};

export function TopNav({ user, onLogout, onMenu }: TopNavProps) {
  const navigate = useNavigate();
  const { patients, notifications, saveState } = useData();
  const { dark } = useTheme();
  const [open, setOpen] = useState<'notifications' | 'profile' | 'search' | null>(null);
  const [query, setQuery] = useState('');
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.('[data-dropdown]')) setOpen(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const toggle = (name: 'notifications' | 'profile') => setOpen((o) => (o === name ? null : name));
  const unread = notifications.filter((n) => !n.isRead).length;
  const details = user.role === 'Doctor' ? user : undefined;
  const q = query.trim().toLowerCase();
  const matches = q ? patients.filter((p) => `${p.name} ${p.id}`.toLowerCase().includes(q)).slice(0, 6) : [];

  const openPatient = (id: string) => {
    setQuery('');
    setOpen(null);
    navigate(`/patients/${id}`);
  };

  return (
    <header
      ref={header}
      className="no-print sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:gap-3 sm:px-6">
      <button onClick={onMenu} className="icon-btn lg:hidden" aria-label="Open menu">
        <MenuIcon className="h-5 w-5" />
      </button>

      <form
        data-dropdown
        className="relative min-w-0 max-w-md flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (matches[0]) openPatient(matches[0].id);
        }}>
        <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onFocus={() => setOpen('search')}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen('search');
          }}
          placeholder="Find a patient..."
          aria-label="Find a patient"
          className="input py-2 pl-9"
        />
        {open === 'search' && q && (
          <div className="card absolute inset-x-0 top-full mt-2 overflow-hidden py-1">
            {matches.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => openPatient(p.id)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-100">
                <Avatar name={p.name} size="h-8 w-8 text-xs" />
                <span className="flex-1 truncate text-slate-900">{p.name}</span>
                <span className="text-xs text-slate-500">{p.id}</span>
              </button>
            ))}
            {!matches.length && <p className="px-3 py-2 text-sm text-slate-500">No matching patient</p>}
          </div>
        )}
      </form>

      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        {saveState !== 'idle' && (
          <span
            data-testid="save-state"
            data-state={saveState}
            role="status"
            title={saveState === 'error' ? 'Not saved yet, retrying' : saveState === 'saving' ? 'Saving draft' : 'Draft saved'}
            className={`flex items-center gap-1 text-xs ${saveState === 'error' ? 'text-red-600' : 'text-slate-500'}`}>
            {saveState === 'error' ? <CloudOffIcon className="h-4 w-4" /> : saveState === 'saving' ? <CloudUploadIcon className="h-4 w-4" /> : <CheckIcon className="h-4 w-4" />}
            <span className="hidden xl:inline">{saveState === 'error' ? 'Not saved' : saveState === 'saving' ? 'Saving' : 'Saved'}</span>
          </span>
        )}
        <button
          onClick={() => setTheme(dark ? 'light' : 'dark')}
          className="icon-btn"
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={dark ? 'Light mode' : 'Dark mode'}>
          {dark ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
        </button>

        <div className="sm:relative" data-dropdown>
          <button onClick={() => toggle('notifications')} className="icon-btn relative" aria-label="Notifications">
            <BellIcon className="h-5 w-5" />
            {unread > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
                {unread}
              </span>
            )}
          </button>
          <AnimatePresence>
            {open === 'notifications' && (
              <motion.div {...dropdown} className="card absolute inset-x-2 top-full mt-2 overflow-hidden sm:left-auto sm:right-0 sm:w-80">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <h3 className="text-sm font-semibold text-slate-900">Notifications</h3>
                  {unread > 0 && (
                    <button onClick={() => markNotificationsRead()} className="flex items-center gap-1 text-xs font-medium text-blue-600">
                      <CheckIcon className="h-3 w-3" />
                      Mark all as read
                    </button>
                  )}
                </div>
                <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                  {notifications.map((n) => (
                    <Link
                      key={n.id}
                      to={n.type === 'account' ? '/admin' : n.patientId ? `/patients/${n.patientId}` : '/dashboard'}
                      onClick={() => {
                        markNotificationsRead(n.id);
                        setOpen(null);
                      }}
                      className="flex gap-3 p-4 hover:bg-slate-50">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          n.type === 'assignment' ? 'bg-blue-100 text-blue-600' : 'bg-amber-100 text-amber-600'
                        }`}>
                        {n.type === 'assignment' ? <UserPlusIcon className="h-4 w-4" /> : <ActivityIcon className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${n.isRead ? 'text-slate-600' : 'font-medium text-slate-900'}`}>{n.message}</span>
                        <span className="mt-1 block text-xs text-slate-500">{timeAgo(n.timestamp)}</span>
                      </span>
                      {!n.isRead && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-blue-600" />}
                    </Link>
                  ))}
                  {!notifications.length && <p className="p-6 text-center text-sm text-slate-500">No notifications</p>}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="sm:relative" data-dropdown>
          <button onClick={() => toggle('profile')} className="flex items-center gap-2 rounded-xl p-1 hover:bg-slate-100">
            <Avatar name={user.name} size="h-9 w-9 text-xs" />
            <span className="hidden flex-col items-start md:flex">
              <span className="text-sm font-medium leading-none text-slate-900">{user.name}</span>
              <span className="mt-1 text-xs text-slate-500">{user.role}</span>
            </span>
            <ChevronDownIcon className="hidden h-4 w-4 text-slate-400 md:block" />
          </button>
          <AnimatePresence>
            {open === 'profile' && (
              <motion.div {...dropdown} className="card absolute inset-x-2 top-full mt-2 overflow-hidden sm:left-auto sm:right-0 sm:w-72">
                <div className="flex flex-col items-center border-b border-slate-100 p-5 text-center">
                  <Avatar name={user.name} size="h-16 w-16 text-xl" />
                  <h3 className="mt-3 text-lg font-bold text-slate-900">{user.name}</h3>
                  <p className="text-sm font-medium text-blue-600">{details?.qualification || user.role}</p>
                </div>
                {details && (
                  <dl className="space-y-3 border-b border-slate-100 p-4 text-sm">
                    {[
                      ['Department', details.department],
                      ['Specialization', details.specialty],
                      ['Experience', details.yearsOfExperience === undefined ? '' : `${details.yearsOfExperience} Years`]
                    ].filter(([, value]) => value).map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-3">
                        <dt className="text-slate-500">{label}</dt>
                        <dd className="text-right font-medium text-slate-900">{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className="p-2">
                  <button onClick={onLogout} className="btn w-full text-red-600 hover:bg-red-50">
                    <LogOutIcon className="h-4 w-4" />
                    Logout
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
