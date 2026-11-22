/** Sign in, request an account, forgotten password, one-time link, first-run setup. */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CrossIcon, EyeIcon, EyeOffIcon, InfoIcon, LockIcon, MicIcon, ShieldCheckIcon, VideoIcon } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { checkSession, signedIn, useSession } from '../lib/session';
import type { User } from '../types';

const FEATURES = [
  [MicIcon, 'Speak, and the form fills itself', 'English, Hindi and Hinglish, with denials and corrections understood.'],
  [VideoIcon, 'Video consultation built in', 'Waiting room, screen share, chat and live notes from both sides.'],
  [ShieldCheckIcon, 'The right people see each record', 'Doctors see their own patients. Every change is logged.']
] as const;

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="page-bg grid min-h-screen lg:grid-cols-2">
      <aside className="brand-panel hidden flex-col justify-between p-12 text-white lg:flex">
        <p className="flex items-center gap-3 text-lg font-bold">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-glass/15">
            <CrossIcon className="h-5 w-5 fill-current" />
          </span>
          Pocket Chart
        </p>
        <div>
          <h2 className="max-w-md text-4xl font-bold leading-tight">Look at your patient, not at the keyboard.</h2>
          <ul className="mt-10 space-y-6">
            {FEATURES.map(([Icon, heading, text]) => (
              <li key={heading} className="flex gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-glass/15 text-teal-300">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-semibold">{heading}</p>
                  <p className="text-sm text-white/75">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/75">Capstone project. Not certified for real patient care.</p>
      </aside>

      <main className="flex items-center justify-center p-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="card w-full max-w-md p-6 shadow-xl sm:p-8">
          <div className="mb-6 text-center">
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <CrossIcon className="h-8 w-8 fill-current" />
            </span>
            <p className="text-sm font-semibold text-blue-600">MedScribe AI</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          </div>
          {children}
          <p className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-slate-500">
            <InfoIcon className="h-4 w-4 shrink-0 text-amber-600" />
            Prototype: use fictional patient data only
          </p>
        </motion.div>
      </main>
    </div>
  );
}

function Field({ id, label, hint, ...props }: { id: string; label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  const password = props.type === 'password';
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative">
        <input id={id} name={id} {...props} type={password && show ? 'text' : props.type} className={`input ${password ? 'pr-10' : ''}`} />
        {password && (
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? 'Hide password' : 'Show password'}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">
            {show ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
          </button>
        )}
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Message({ tone, children }: { tone: 'error' | 'info' | 'success'; children: React.ReactNode }) {
  const style = {
    error: 'bg-red-50 text-red-700',
    info: 'bg-amber-50 text-amber-700',
    success: 'bg-emerald-50 text-emerald-700'
  }[tone];
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-sm ${style}`}>
      {children}
    </p>
  );
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = (work: () => Promise<void>) => async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, submit };
}

function Submit({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={busy} className="btn btn-primary w-full py-2.5">
      {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : children}
    </button>
  );
}

const BackToLogin = () => (
  <p className="mt-4 text-center text-sm">
    <Link to="/login" className="font-medium text-blue-600">
      Back to sign in
    </Link>
  </p>
);

const PASSWORD_HINT = 'At least 10 characters. A few random words work well.';

function checkMatch(password: string, again: string) {
  if (password !== again) throw new Error('The two passwords do not match');
}

export function LoginPage() {
  const { notice } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit();

  return (
    <AuthShell title="Sign in" subtitle="Clinical documentation platform">
      <form
        className="space-y-4"
        onSubmit={submit(async () => {
          const { user } = await api.post<{ user: User }>('/api/auth/login', { email, password });
          signedIn(user);
        })}>
        {notice && !error && <Message tone="info">{notice}</Message>}
        {error && <Message tone="error">{error}</Message>}
        <Field id="email" label="Email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field id="password" label="Password" type="password" required autoComplete="current-password" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="text-right">
          <Link to="/forgot" className="text-sm font-medium text-blue-600">
            Forgot password?
          </Link>
        </div>
        <Submit busy={busy}>
          <LockIcon className="h-4 w-4" />
          Sign In
        </Submit>
      </form>
      <p className="mt-4 text-center text-sm text-slate-500">
        New here?{' '}
        <Link to="/register" className="font-medium text-blue-600">
          Request an account
        </Link>
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', department: '', specialty: '', password: '', again: '' });
  const [sent, setSent] = useState(false);
  const { busy, error, submit } = useSubmit();
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = e.target;
      setForm((f) => ({ ...f, [key]: value }));
    }
  });

  return (
    <AuthShell title="Request an account" subtitle="An administrator approves new accounts">
      {sent ? (
        <Message tone="success">
          Request received. You can sign in once an administrator approves it. If you already had an account, just sign in.
        </Message>
      ) : (
        <form
          className="space-y-4"
          onSubmit={submit(async () => {
            checkMatch(form.password, form.again);
            await api.post('/api/auth/register', form);
            setSent(true);
          })}>
          {error && <Message tone="error">{error}</Message>}
          <Field id="name" label="Full name" required maxLength={80} placeholder="Dr. Priya Sharma" {...bind('name')} />
          <Field id="email" label="Email" type="email" required autoComplete="username" {...bind('email')} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="department" label="Department" maxLength={80} {...bind('department')} />
            <Field id="specialty" label="Specialty" maxLength={80} {...bind('specialty')} />
          </div>
          <Field id="password" label="Password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" hint={PASSWORD_HINT} {...bind('password')} />
          <Field id="again" label="Repeat password" type="password" required autoComplete="new-password" {...bind('again')} />
          <Submit busy={busy}>Send request</Submit>
        </form>
      )}
      <BackToLogin />
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, submit } = useSubmit();

  return (
    <AuthShell title="Forgot password" subtitle="Your administrator will send you a one-time link">
      {sent ? (
        <Message tone="success">
          If that account exists, the administrators have been notified. Ask one of them for your reset link.
        </Message>
      ) : (
        <form
          className="space-y-4"
          onSubmit={submit(async () => {
            await api.post('/api/auth/forgot', { email });
            setSent(true);
          })}>
          {error && <Message tone="error">{error}</Message>}
          <Field id="email" label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Submit busy={busy}>Ask for a reset</Submit>
        </form>
      )}
      <BackToLogin />
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  // The token is in the fragment, and is taken out of the address bar straight away
  const [token] = useState(() => window.location.hash.slice(1));
  const [account, setAccount] = useState<{ name: string; email: string }>();
  const [linkError, setLinkError] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const { busy, error, submit } = useSubmit();

  useEffect(() => {
    if (!token) {
      setLinkError('This link is incomplete. Ask your administrator for a new one.');
      return;
    }
    window.history.replaceState(window.history.state, '', '/reset');
    api
      .post<{ name: string; email: string }>('/api/auth/token', { token })
      .then(setAccount, (e: unknown) => setLinkError(errorMessage(e)));
  }, [token]);

  return (
    <AuthShell title="Set your password" subtitle={account ? `${account.name} · ${account.email}` : 'One-time link'}>
      {linkError ? (
        <Message tone="error">{linkError}</Message>
      ) : account ? (
        <form
          className="space-y-4"
          onSubmit={submit(async () => {
            checkMatch(password, again);
            await api.post('/api/auth/reset', { token, password });
            await checkSession();
            navigate('/login', { replace: true });
          })}>
          {error && <Message tone="error">{error}</Message>}
          <input type="email" value={account.email} autoComplete="username" readOnly hidden />
          <Field id="password" label="New password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" hint={PASSWORD_HINT} value={password} onChange={(e) => setPassword(e.target.value)} />
          <Field id="again" label="Repeat password" type="password" required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          <Submit busy={busy}>Save password</Submit>
        </form>
      ) : (
        <p className="text-center text-sm text-slate-500">Checking the link...</p>
      )}
      <BackToLogin />
    </AuthShell>
  );
}

export function SetupPage() {
  const { setupNeedsCode, setupConfigured } = useSession();
  const [form, setForm] = useState({ code: '', name: '', email: '', password: '', again: '' });
  const [samples, setSamples] = useState(true);
  const { busy, error, submit } = useSubmit();
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = e.target;
      setForm((f) => ({ ...f, [key]: value }));
    }
  });

  return (
    <AuthShell title="Set up Pocket Chart" subtitle="Create the first administrator">
      {setupConfigured ? (
        <form
          className="space-y-4"
          onSubmit={submit(async () => {
            checkMatch(form.password, form.again);
            const { user } = await api.post<{ user: User }>('/api/auth/setup', { ...form, samples });
            signedIn(user);
          })}>
          {error && <Message tone="error">{error}</Message>}
          {setupNeedsCode && (
            <Field id="code" label="Setup code" type="password" required autoComplete="off" hint="The SETUP_CODE value from the server's settings." {...bind('code')} />
          )}
          <Field id="name" label="Your name" required maxLength={80} {...bind('name')} />
          <Field id="email" label="Email" type="email" required autoComplete="username" {...bind('email')} />
          <Field id="password" label="Password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" hint={PASSWORD_HINT} {...bind('password')} />
          <Field id="again" label="Repeat password" type="password" required autoComplete="new-password" {...bind('again')} />
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="samples" checked={samples} onChange={(e) => setSamples(e.target.checked)} className="mt-1" />
            <span>
              Load fictional sample patients
              <span className="block text-xs text-slate-500">You can remove them later from System Admin.</span>
            </span>
          </label>
          <Submit busy={busy}>Create administrator</Submit>
        </form>
      ) : (
        <Message tone="error">
          The server has no SETUP_CODE. Add one with 16 or more characters in the hosting environment settings, then reload.
        </Message>
      )}
    </AuthShell>
  );
}
