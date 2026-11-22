import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CopyIcon, DatabaseIcon, DownloadIcon, KeyRoundIcon, UserCheckIcon, UserPlusIcon, UserXIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../lib/store';
import { api, download, errorMessage } from '../lib/api';
import { changeAccount, changePatient, createPasswordLink, inviteUser, rejectAccount, setSamples } from '../lib/actions';
import { formatBytes, timeAgo } from '../lib/format';
import { PatientFormModal } from '../components/PatientForm';
import { Avatar, EmptyState, Modal, PageHeader } from '../components/ui';
import type { Account, ChartStatus, Role, User } from '../types';

const TABS = [
  ['accounts', 'Accounts'],
  ['patients', 'Patients'],
  ['system', 'System'],
] as const;

type ShareLink = { name: string; path: string };

function LinkDialog({ link, onClose }: { link: ShareLink; onClose: () => void }) {
  const url = `${window.location.origin}${link.path}`;
  return (
    <Modal title={`Password link for ${link.name}`} onClose={onClose}>
      <p className="text-sm text-slate-700">
        Send this privately to {link.name}. It works once, for 24 hours, and lets whoever opens it set the password.
      </p>
      <div className="mt-3 flex gap-2">
        <input readOnly value={url} data-testid="password-link" aria-label="One-time link" onFocus={(e) => e.target.select()} className="input min-w-0 text-xs" />
        <button
          onClick={() =>
            navigator.clipboard?.writeText(url).then(
              () => toast.success('Link copied'),
              () => toast.error('Select the link and copy it')
            )
          }
          className="btn btn-primary">
          <CopyIcon className="h-4 w-4" />
          Copy
        </button>
      </div>
    </Modal>
  );
}

function InviteDialog({ onClose, onLink }: { onClose: () => void; onLink: (link: ShareLink) => void }) {
  const [form, setForm] = useState({ name: '', email: '', role: 'Doctor' as Role, department: '', specialty: '' });
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const path = await inviteUser(form);
    setBusy(false);
    if (!path) return;
    onClose();
    onLink({ name: form.name, path });
  };

  return (
    <Modal title="Create account" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm text-slate-700">
        <label className="block">
          Full name
          <input required name="invite-name" maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} className="input mt-1" />
        </label>
        <label className="block">
          Email
          <input required type="email" name="invite-email" value={form.email} onChange={(e) => set({ email: e.target.value })} className="input mt-1" />
        </label>
        <label className="block">
          Role
          <select name="invite-role" value={form.role} onChange={(e) => set({ role: e.target.value as Role })} className="input mt-1">
            <option>Doctor</option>
            <option>Administrator</option>
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            Department
            <input maxLength={80} value={form.department} onChange={(e) => set({ department: e.target.value })} className="input mt-1" />
          </label>
          <label className="block">
            Specialty
            <input maxLength={80} value={form.specialty} onChange={(e) => set({ specialty: e.target.value })} className="input mt-1" />
          </label>
        </div>
        <p className="text-xs text-slate-500">You get a one-time link to send them. They choose their own password.</p>
        <button disabled={busy} className="btn btn-primary w-full">
          Create and get link
        </button>
      </form>
    </Modal>
  );
}

function PendingRequest({ account }: { account: Account }) {
  const [role, setRole] = useState<Role>('Doctor');
  return (
    <li data-account={account.email} className="flex flex-wrap items-center gap-3 p-4">
      <Avatar name={account.name} />
      <div className="min-w-[10rem] flex-1">
        <p className="font-medium text-slate-900">{account.name}</p>
        <p className="break-all text-xs text-slate-500">
          {account.email}
          {account.department && ` · ${account.department}`} · {timeAgo(account.createdAt)}
        </p>
      </div>
      <select value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label={`Role for ${account.name}`} className="input w-auto">
        <option>Doctor</option>
        <option>Administrator</option>
      </select>
      <button
        onClick={async () => {
          if (await changeAccount(account.id, { role, status: 'active' })) toast.success(`${account.name} approved`);
        }}
        className="btn btn-primary">
        <UserCheckIcon className="h-4 w-4" />
        Approve
      </button>
      <button
        onClick={async () => {
          if (window.confirm(`Reject the request from ${account.name}?`) && (await rejectAccount(account.id))) toast.success('Request rejected');
        }}
        className="btn btn-secondary">
        Reject
      </button>
    </li>
  );
}

function Accounts({ me }: { me: User }) {
  const { accounts, patients } = useData();
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<ShareLink>();
  const waiting = accounts.filter((a) => a.status === 'pending');
  const others = accounts.filter((a) => a.status !== 'pending');

  const changeRole = async (account: Account, role: Role) => {
    if (!window.confirm(`Make ${account.name} ${role === 'Doctor' ? 'a Doctor' : 'an Administrator'}? They will be signed out.`)) return;
    if (await changeAccount(account.id, { role })) toast.success('Role changed');
  };

  const toggleActive = async (account: Account) => {
    const disabling = account.status === 'active';
    const own = patients.filter((p) => p.assignedDoctorId === account.id).length;
    const warning = `Disable ${account.name}? They are signed out everywhere.${own ? ` Their ${own} patients will need another doctor.` : ''}`;
    if (disabling && !window.confirm(warning)) return;
    if (await changeAccount(account.id, { status: disabling ? 'disabled' : 'active' }))
      toast.success(disabling ? 'Account disabled' : 'Account enabled');
  };

  return (
    <div className="space-y-5">
      <section className="card overflow-hidden">
        <h2 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-900">Waiting for approval ({waiting.length})</h2>
        <ul className="divide-y divide-slate-100">
          {waiting.map((a) => (
            <PendingRequest key={a.id} account={a} />
          ))}
        </ul>
        {!waiting.length && <EmptyState icon={UserCheckIcon} title="No requests waiting" />}
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Accounts ({others.length})</h2>
          <button onClick={() => setInviting(true)} className="btn btn-primary">
            <UserPlusIcon className="h-4 w-4" />
            Create account
          </button>
        </div>
        <ul className="divide-y divide-slate-100">
          {others.map((a) => (
            <li key={a.id} data-account={a.email} className="flex flex-wrap items-center gap-3 p-4">
              <Avatar name={a.name} />
              <div className="min-w-[10rem] flex-1">
                <p className="font-medium text-slate-900">
                  {a.name}
                  {a.id === me.id && <span className="ml-1 text-xs text-slate-500">(you)</span>}
                  {a.isDemo && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">Sample</span>}
                  {a.status === 'disabled' && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-[10px] text-red-700">Disabled</span>}
                </p>
                <p className="break-all text-xs text-slate-500">
                  {a.email} ·{' '}
                  {a.lastLoginAt ? `Last sign-in ${timeAgo(a.lastLoginAt)}` : a.hasPassword ? 'Never signed in' : 'No password set yet'}
                </p>
              </div>
              <select
                value={a.role}
                disabled={a.id === me.id}
                onChange={(e) => changeRole(a, e.target.value as Role)}
                aria-label={`Role of ${a.name}`}
                className="input w-auto disabled:opacity-60">
                <option>Doctor</option>
                <option>Administrator</option>
              </select>
              {a.status === 'active' && a.id !== me.id && (
                <button
                  onClick={async () => {
                    const path = await createPasswordLink(a.id);
                    if (path) setLink({ name: a.name, path });
                  }}
                  className="btn btn-secondary">
                  <KeyRoundIcon className="h-4 w-4" />
                  Password link
                </button>
              )}
              {a.id !== me.id && (
                <button onClick={() => toggleActive(a)} className="btn btn-secondary">
                  <UserXIcon className="h-4 w-4" />
                  {a.status === 'active' ? 'Disable' : 'Enable'}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {inviting && <InviteDialog onClose={() => setInviting(false)} onLink={setLink} />}
      {link && <LinkDialog link={link} onClose={() => setLink(undefined)} />}
    </div>
  );
}

function Patients({ me }: { me: User }) {
  const { patients, doctors } = useData();
  const [adding, setAdding] = useState(false);
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
        <h2 className="font-semibold text-slate-900">Patients ({patients.length})</h2>
        <button onClick={() => setAdding(true)} className="btn btn-primary">
          <UserPlusIcon className="h-4 w-4" />
          Register patient
        </button>
      </div>
      <div className="divide-y divide-slate-100">
        {patients.map((p) => (
          <div key={p.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
            <Link to={`/patients/${p.id}`} className="min-w-0 flex-1">
              <span className="block font-medium text-slate-900">{p.name}</span>
              <span className="text-xs text-slate-500">{p.id}</span>
            </Link>
            <select
              value={p.assignedDoctorId}
              aria-label={`Doctor for ${p.name}`}
              onChange={async (e) => {
                if (await changePatient(p.id, { assignedDoctorId: e.target.value })) toast.success('Doctor assigned');
              }}
              className="input sm:w-56">
              <option value="" disabled>
                Not assigned
              </option>
              {doctors
                .filter((d) => d.active || d.id === p.assignedDoctorId)
                .map((d) => (
                  <option key={d.id} value={d.id} disabled={!d.active}>
                    {d.name}
                    {!d.active && ' (inactive)'}
                  </option>
                ))}
            </select>
            <select
              value={p.status}
              aria-label={`Status of ${p.name}`}
              onChange={(e) => void changePatient(p.id, { status: e.target.value as ChartStatus })}
              className="input sm:w-40">
              {['Active', 'Review Needed', 'Archived'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {!patients.length && <EmptyState icon={UserPlusIcon} title="No patients yet" />}
      {adding && <PatientFormModal user={me} onClose={() => setAdding(false)} />}
    </section>
  );
}

interface SystemInfo {
  expiresAt?: string;
  storage: 'postgres' | 'local';
  fileBytes: number;
  fileQuotaBytes: number;
  databaseBytes: number;
  samplesLoaded: boolean;
  turnConfigured: boolean;
}

function FullBackup() {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await download('/api/backup', { password }, 'medscribe.backup.gz');
      setPassword('');
      toast.success('Backup downloaded. Keep the file private.');
    } catch (err) {
      toast.error(errorMessage(err));
    }
    setBusy(false);
  };
  return (
    <form onSubmit={run}>
      <h2 className="font-semibold text-slate-900">Full backup</h2>
      <p className="mb-2 mt-1 text-sm text-slate-500">
        Everything needed to rebuild the site on a new database: records, files and password hashes. Keep it private.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          required
          type="password"
          name="backup-password"
          autoComplete="current-password"
          aria-label="Your password"
          placeholder="Your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="input min-w-0 flex-1"
        />
        <button disabled={busy} className="btn btn-primary">
          <DownloadIcon className="h-4 w-4" />
          {busy ? 'Preparing...' : 'Download backup'}
        </button>
      </div>
    </form>
  );
}

function System() {
  const [info, setInfo] = useState<SystemInfo>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => {
    api.get<SystemInfo>('/api/system').then(setInfo, (e: unknown) => setError(errorMessage(e)));
  }, []);
  useEffect(refresh, [refresh]);

  if (!info) return <p className="p-5 text-sm text-slate-500">{error || 'Loading...'}</p>;

  const toggleSamples = async () => {
    if (info.samplesLoaded && !window.confirm('Remove all sample patients, with any charts added to them, and the sample doctors?')) return;
    setBusy(true);
    if (await setSamples(!info.samplesLoaded)) toast.success(info.samplesLoaded ? 'Sample data removed' : 'Sample data loaded');
    setBusy(false);
    refresh();
  };

  const rows = [
    ['Database', info.storage === 'postgres' ? 'Postgres' : 'Local (this computer)'],
    ['Database size', formatBytes(info.databaseBytes)],
    ...(info.expiresAt ? [['Free database stops around', new Date(info.expiresAt).toLocaleDateString()]] : []),
    ['Uploaded files', `${formatBytes(info.fileBytes)} of ${formatBytes(info.fileQuotaBytes)}`],
    ['Video relay (TURN)', info.turnConfigured ? 'Configured' : 'Not configured: calls may fail on strict mobile or office networks']
  ];

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
          <DatabaseIcon className="h-4 w-4 text-blue-600" />
          Storage
        </h2>
        <dl className="space-y-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b border-slate-100 pb-2">
              <dt className="text-slate-500">{label}</dt>
              <dd className="text-right font-medium text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="card space-y-5 p-5">
        <FullBackup />
        <div>
          <h2 className="font-semibold text-slate-900">Readable export</h2>
          <p className="mb-2 mt-1 text-sm text-slate-500">All records as JSON, without uploaded files or passwords. Cannot be restored.</p>
          <a href="/api/export" download className="btn btn-secondary">
            <DownloadIcon className="h-4 w-4" />
            Export records
          </a>
        </div>
        <div>
          <h2 className="font-semibold text-slate-900">Sample data</h2>
          <p className="mb-2 mt-1 text-sm text-slate-500">Five fictional patients and three doctors for demos and testing.</p>
          <button onClick={toggleSamples} disabled={busy} className="btn btn-secondary">
            {busy ? 'Working...' : info.samplesLoaded ? 'Remove sample data' : 'Load sample data'}
          </button>
        </div>
      </section>
    </div>
  );
}

export function AdminPage({ user }: { user: User }) {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(([id]) => id === params.get('tab'))?.[0] ?? 'accounts';
  return (
    <div className="space-y-5">
      <PageHeader title="System Administration" subtitle="Accounts, patient assignment and storage." />
      <div className="flex gap-1 overflow-x-auto" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setParams({ tab: id }, { replace: true })}
            className={`btn ${tab === id ? 'btn-primary' : 'btn-secondary'}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'accounts' ? <Accounts me={user} /> : tab === 'patients' ? <Patients me={user} /> : <System />}
    </div>
  );
}
