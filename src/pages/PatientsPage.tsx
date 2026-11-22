import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  CopyIcon,
  FolderInputIcon,
  FolderOpenIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  UsersIcon,
  VideoIcon
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../lib/store';
import { changePatient, copyLatestChart, deletePatient } from '../lib/actions';
import { ageFromDob } from '../lib/chartForm';
import { PatientFormModal } from '../components/PatientForm';
import { Avatar, EmptyState, Modal, PageHeader, StatusBadge } from '../components/ui';
import { Patient, User } from '../types';

const SORTS: Record<string, (a: Patient, b: Patient) => number> = {
  'Last Updated (Newest)': (a, b) => b.lastUpdated.localeCompare(a.lastUpdated),
  'Last Updated (Oldest)': (a, b) => a.lastUpdated.localeCompare(b.lastUpdated),
  'Name (A-Z)': (a, b) => a.name.localeCompare(b.name),
  'Name (Z-A)': (a, b) => b.name.localeCompare(a.name),
  'Patient ID (Ascending)': (a, b) => a.id.localeCompare(b.id),
  'Patient ID (Descending)': (a, b) => b.id.localeCompare(a.id)
};
const DEFAULT_SORT = 'Last Updated (Newest)';
const STATUSES = ['All', 'Active', 'Review Needed', 'Archived'];

function MoveChart({ patient, user, onClose }: { patient: Patient; user: User; onClose: () => void }) {
  const doctors = useData().doctors.filter((d) => d.active);
  const [doctorId, setDoctorId] = useState(patient.assignedDoctorId);
  const [busy, setBusy] = useState(false);
  const doctor = doctors.find((d) => d.id === doctorId);
  return (
    <Modal title={`Move ${patient.name}'s chart`} onClose={onClose}>
      <label className="block text-sm font-medium text-slate-700">
        New doctor and department
        <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="input mt-1.5">
          {!doctor && <option value={doctorId}>Choose a doctor</option>}
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
              {d.department && ` (${d.department})`}
            </option>
          ))}
        </select>
      </label>
      {user.role === 'Doctor' && doctor && doctor.id !== user.id && (
        <p className="mt-2 text-xs text-amber-700">You will lose access to this patient's record.</p>
      )}
      <button
        disabled={busy || !doctor || doctorId === patient.assignedDoctorId}
        onClick={async () => {
          if (!doctor) return;
          setBusy(true);
          if (await changePatient(patient.id, { assignedDoctorId: doctor.id })) {
            toast.success(`Moved to ${doctor.name}`);
            onClose();
          } else setBusy(false);
        }}
        className="btn btn-primary mt-4 w-full">
        Move chart
      </button>
    </Modal>
  );
}

function DeletePatient({ patient, onClose }: { patient: Patient; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`Delete ${patient.name}`} onClose={onClose}>
      <p className="text-sm text-slate-700">
        This permanently deletes their charts, files and appointments. Archive instead if you might need them.
      </p>
      <label className="mt-3 block text-sm text-slate-700">
        Type {patient.id} to confirm
        <input name="confirm-delete" value={typed} onChange={(e) => setTyped(e.target.value)} className="input mt-1" />
      </label>
      <button
        disabled={busy || typed !== patient.id}
        onClick={async () => {
          setBusy(true);
          if (await deletePatient(patient.id, typed)) {
            toast.success(`${patient.name} deleted`);
            onClose();
          } else setBusy(false);
        }}
        className="btn btn-danger mt-4 w-full">
        Delete permanently
      </button>
    </Modal>
  );
}

export function PatientsPage({ user }: { user: User }) {
  const navigate = useNavigate();
  const { patients, notifications, drafts } = useData();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [moving, setMoving] = useState<Patient | null>(null);
  const [deleting, setDeleting] = useState<Patient | null>(null);
  const [adding, setAdding] = useState(false);

  const status = params.get('status') ?? 'All';
  const sort = params.get('sort') ?? DEFAULT_SORT;
  const setParam = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(params);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const q = search.trim().toLowerCase();
  const rows = patients
    .filter((p) => (status === 'All' || p.status === status) && `${p.name} ${p.id}`.toLowerCase().includes(q))
    .sort(SORTS[sort] ?? SORTS[DEFAULT_SORT]);
  const isAdmin = user.role === 'Administrator';

  const copy = (p: Patient) => {
    if (!copyLatestChart(p.id)) return void toast.error('This patient has no chart to copy yet');
    toast.success('Latest chart copied into a new draft');
    navigate(`/patients/${p.id}?tab=new_chart`);
  };
  const confirmCopy = (p: Patient, hasDraft: boolean) => {
    if (!hasDraft || window.confirm(`Replace the unsaved draft for ${p.name}?`)) copy(p);
  };
  const toggleArchive = async (p: Patient) => {
    const archived = p.status === 'Archived';
    if (await changePatient(p.id, { status: archived ? 'Active' : 'Archived' }))
      toast.success(`${p.name} ${archived ? 'restored' : 'archived'}`);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Patient Charts" subtitle="Manage and review structured electronic health records.">
        <button onClick={() => setAdding(true)} className="btn btn-primary">
          <PlusIcon className="h-4 w-4" />
          Add patient
        </button>
      </PageHeader>

      <div className="card flex flex-col gap-3 p-3 md:flex-row">
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search patients by name or ID..."
            aria-label="Search patients"
            className="input pl-9"
          />
        </div>
        <select value={status} onChange={(e) => setParam('status', e.target.value, 'All')} aria-label="Filter by status" className="input md:w-48">
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === 'All' ? 'All statuses' : s}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setParam('sort', e.target.value, DEFAULT_SORT)} aria-label="Sort" className="input md:w-60">
          {Object.keys(SORTS).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="card divide-y divide-slate-100 overflow-hidden">
        {rows.map((p) => {
          const unread = notifications.filter((n) => n.patientId === p.id && !n.isRead).length;
          return (
            <div key={p.id} data-patient={p.id} className="flex flex-col gap-3 p-4 hover:bg-slate-50 xl:flex-row xl:items-center">
              <Link to={`/patients/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={p.name} />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                    {p.name}
                    {unread > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{unread}</span>}
                    <StatusBadge status={p.status} />
                  </span>
                  <span className="block text-xs text-slate-500">
                    {p.id} · {ageFromDob(p.dob)} yrs, {p.gender} · {p.department} · Updated{' '}
                    {new Date(p.lastUpdated).toLocaleDateString()}
                  </span>
                </span>
              </Link>
              <div className="flex flex-wrap items-center gap-1">
                <Link to={`/consultations/${p.id}`} className="icon-btn" title="Video consultation" aria-label="Video consultation">
                  <VideoIcon className="h-4 w-4" />
                </Link>
                <Link to={`/patients/${p.id}`} className="icon-btn" title="Open Chart" aria-label="Open Chart">
                  <FolderOpenIcon className="h-4 w-4" />
                </Link>
                <button onClick={() => confirmCopy(p, !!drafts[p.id])} className="icon-btn" title="Copy Chart" aria-label="Copy Chart">
                  <CopyIcon className="h-4 w-4" />
                </button>
                <button onClick={() => setMoving(p)} className="icon-btn" title="Move Chart" aria-label="Move Chart">
                  <FolderInputIcon className="h-4 w-4" />
                </button>
                <button
                  onClick={() => toggleArchive(p)}
                  className="icon-btn"
                  title={p.status === 'Archived' ? 'Restore' : 'Archive'}
                  aria-label={p.status === 'Archived' ? 'Restore' : 'Archive'}>
                  {p.status === 'Archived' ? <ArchiveRestoreIcon className="h-4 w-4" /> : <ArchiveIcon className="h-4 w-4" />}
                </button>
                {isAdmin && (
                  <button onClick={() => setDeleting(p)} className="icon-btn hover:text-red-600" title="Delete" aria-label="Delete">
                    <Trash2Icon className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {!rows.length && <EmptyState icon={UsersIcon} title="No patients found" text="Try another name, ID or status." />}
      </div>

      {adding && <PatientFormModal user={user} onClose={() => setAdding(false)} onAdded={(id) => navigate(`/patients/${id}`)} />}
      {deleting && <DeletePatient patient={deleting} onClose={() => setDeleting(null)} />}
      {moving && <MoveChart patient={moving} user={user} onClose={() => setMoving(null)} />}
    </div>
  );
}
