import { useCallback, useEffect, useState } from 'react';
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '../lib/api';
import { updateUser } from '../lib/session';
import { setTheme, useTheme, type Theme } from '../lib/theme';
import { LANGUAGES, useSpeechLanguage } from '../lib/useSpeech';
import { timeAgo } from '../lib/format';
import { PageHeader } from '../components/ui';
import type { SessionInfo, User } from '../types';

const THEMES: [Theme, string, typeof SunIcon][] = [
  ['light', 'Light', SunIcon],
  ['dark', 'Dark', MoonIcon],
  ['system', 'System', MonitorIcon]
];

// Where versions before accounts existed kept records, in this browser
const LEGACY_KEY = 'medscribe_data_v1';
const LEGACY_FILES = 'medscribe_files';

function Row({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
      <div>
        <h2 className="text-sm font-medium text-slate-900">{title}</h2>
        <p className="mt-1 text-sm text-slate-500">{text}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Profile({ user }: { user: User }) {
  const [form, setForm] = useState({
    name: user.name,
    department: user.department,
    specialty: user.specialty,
    qualification: user.qualification,
    years: user.yearsOfExperience?.toString() ?? ''
  });
  const [busy, setBusy] = useState(false);
  const bind = (key: keyof typeof form) => ({
    name: `profile-${key}`,
    value: form[key],
    className: 'input mt-1',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = e.target;
      setForm((f) => ({ ...f, [key]: value }));
    }
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { years, ...rest } = form;
      const body = { ...rest, yearsOfExperience: years === '' ? null : Number(years) };
      updateUser((await api.patch<{ user: User }>('/api/auth/profile', body)).user);
      toast.success('Profile saved');
    } catch (err) {
      toast.error(errorMessage(err));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={save} className="card space-y-3 p-5 text-sm text-slate-700">
      <h2 className="font-semibold text-slate-900">Profile</h2>
      <p className="break-all text-xs text-slate-500">
        {user.email} · {user.role}
      </p>
      <label className="block">
        Name
        <input required maxLength={80} {...bind('name')} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          Department
          <input maxLength={80} {...bind('department')} />
        </label>
        <label className="block">
          Specialty
          <input maxLength={80} {...bind('specialty')} />
        </label>
        <label className="block">
          Qualification
          <input maxLength={80} {...bind('qualification')} />
        </label>
        <label className="block">
          Years of experience
          <input type="number" min={0} max={80} {...bind('years')} />
        </label>
      </div>
      <button disabled={busy} className="btn btn-primary">
        Save profile
      </button>
    </form>
  );
}

function ChangePassword({ email }: { email: string }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== again) {
      toast.error('The two new passwords do not match');
      return;
    }
    setBusy(true);
    try {
      await api.post('/api/auth/password', { current, password });
      toast.success('Password changed. Other devices were signed out.');
      setCurrent('');
      setPassword('');
      setAgain('');
    } catch (err) {
      toast.error(errorMessage(err));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={save} className="card space-y-3 p-5 text-sm text-slate-700">
      <h2 className="font-semibold text-slate-900">Change password</h2>
      <input type="email" value={email} autoComplete="username" readOnly hidden />
      <label className="block">
        Current password
        <input required type="password" name="current-password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="input mt-1" />
      </label>
      <label className="block">
        New password (10+ characters)
        <input required type="password" name="new-password" minLength={10} maxLength={128} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="input mt-1" />
      </label>
      <label className="block">
        Repeat new password
        <input required type="password" name="repeat-password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className="input mt-1" />
      </label>
      <button disabled={busy} className="btn btn-primary">
        Change password
      </button>
    </form>
  );
}

function Devices() {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const refresh = useCallback(() => {
    api.get<{ sessions: SessionInfo[] }>('/api/auth/sessions').then(
      (r) => setSessions(r.sessions),
      (e: unknown) => toast.error(errorMessage(e))
    );
  }, []);
  useEffect(refresh, [refresh]);

  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-900">Signed-in devices</h2>
      <ul className="divide-y divide-slate-100">
        {sessions.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-sm">
            <span className="flex-1 text-slate-900">
              {s.device}
              <span className="block text-xs text-slate-500">
                {s.current ? 'This device' : `Active ${timeAgo(s.seenAt)}`}
              </span>
            </span>
            {!s.current && (
              <button
                onClick={() =>
                  api.del(`/api/auth/sessions/${s.id}`).then(refresh, (e: unknown) => toast.error(errorMessage(e)))
                }
                className="btn btn-secondary">
                Sign out
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LegacyData() {
  const [data, setData] = useState(() => localStorage.getItem(LEGACY_KEY));
  if (!data) return null;

  const download = () => {
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'medscribe-old-browser-data.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const remove = () => {
    if (!window.confirm('Delete the old records and files kept in this browser?')) return;
    localStorage.removeItem(LEGACY_KEY);
    indexedDB.deleteDatabase(LEGACY_FILES);
    setData(null);
  };

  return (
    <Row title="Old data in this browser" text="Left by the version without accounts. It is not used any more.">
      <div className="flex flex-wrap gap-2">
        <button onClick={download} className="btn btn-secondary">
          Download
        </button>
        <button onClick={remove} className="btn btn-secondary">
          Delete
        </button>
      </div>
    </Row>
  );
}

export function SettingsPage({ user }: { user: User }) {
  const { theme } = useTheme();
  const [lang, setLang] = useSpeechLanguage();

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title="Settings" subtitle="Your account and preferences." />
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Profile user={user} />
        <ChangePassword email={user.email} />
      </div>
      <Devices />
      <div className="card divide-y divide-slate-100">
        <Row title="Theme" text="Saved on this device.">
          <div className="flex flex-wrap gap-1">
            {THEMES.map(([id, label, Icon]) => (
              <button key={id} onClick={() => setTheme(id)} className={`btn ${theme === id ? 'btn-primary' : 'btn-secondary'}`}>
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
        </Row>
        <Row title="Voice language" text="English / Hinglish also understands Hindi words.">
          <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Voice language" className="input">
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </Row>
        <LegacyData />
      </div>
    </div>
  );
}
