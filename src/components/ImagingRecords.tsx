import { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { ImageIcon, PencilIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import { toast } from 'sonner';
import { removeDocument, saveImaging, type ImagingInput } from '../lib/actions';
import { formatDateOnly, todayISO } from '../lib/chartForm';
import { dayKey } from '../lib/format';
import { useData } from '../lib/store';
import { ImagingViewerModal } from './ImagingViewerModal';
import { EmptyState, Modal } from './ui';
import type { ImagingRecord, Patient } from '../types';

const MAX_FILE = 10 * 1024 * 1024;

function ImagingForm({ patient, study, onClose }: { patient: Patient; study?: ImagingRecord; onClose: () => void }) {
  const doctor = useData().doctors.find((d) => d.id === patient.assignedDoctorId);
  const [base] = useState(study); // as it was when editing began
  const [initialDay] = useState(() =>
    study ? (study.date.length > 10 ? dayKey(new Date(study.date)) : study.date) : todayISO()
  );
  const [form, setForm] = useState<ImagingInput>(() => ({
    type: study?.type ?? '',
    date: initialDay,
    status: study?.status ?? 'Pending',
    bodyPart: study?.bodyPart ?? '',
    orderedBy: study?.orderedBy ?? doctor?.name ?? '',
    radiologist: study?.radiologist ?? '',
    findings: study?.findings ?? '',
    impression: study?.impression ?? ''
  }));
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<ImagingInput>) => setForm((f) => ({ ...f, ...change }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (file && file.size > MAX_FILE) {
      toast.error('File is larger than 10 MB.');
      return;
    }
    setBusy(true);
    // An untouched date keeps the time of the study
    const date = base && form.date === initialDay ? base.date : form.date;
    if (await saveImaging(patient.id, { ...form, date }, file, base)) {
      toast.success('Imaging study saved');
      onClose();
      return;
    }
    setBusy(false);
  };

  return (
    <Modal title={study ? 'Update imaging study' : 'Add imaging study'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm text-slate-700">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            Study
            <input required name="img-type" maxLength={120} placeholder="Chest X-Ray (PA)" value={form.type} onChange={(e) => set({ type: e.target.value })} className="input mt-1" />
          </label>
          <label className="block">
            Body part
            <input name="img-part" maxLength={80} value={form.bodyPart} onChange={(e) => set({ bodyPart: e.target.value })} className="input mt-1" />
          </label>
          <label className="block">
            Date
            <input required type="date" name="img-date" value={form.date} onChange={(e) => set({ date: e.target.value })} className="input mt-1" />
          </label>
          <label className="block">
            Status
            <select name="img-status" value={form.status} onChange={(e) => set({ status: e.target.value as ImagingRecord['status'] })} className="input mt-1">
              <option>Pending</option>
              <option>Completed</option>
            </select>
          </label>
          <label className="block">
            Ordered by
            <input maxLength={80} value={form.orderedBy} onChange={(e) => set({ orderedBy: e.target.value })} className="input mt-1" />
          </label>
          <label className="block">
            Reported by
            <input maxLength={80} value={form.radiologist} onChange={(e) => set({ radiologist: e.target.value })} className="input mt-1" />
          </label>
        </div>
        <label className="block">
          Findings
          <textarea name="img-findings" maxLength={4000} value={form.findings} onChange={(e) => set({ findings: e.target.value })} className="input mt-1" />
        </label>
        <label className="block">
          Impression
          <textarea maxLength={4000} value={form.impression} onChange={(e) => set({ impression: e.target.value })} className="input mt-1" />
        </label>
        <label className="block">
          Image or PDF (up to 10 MB){study?.fileName && `, replaces ${study.fileName}`}
          <input type="file" name="img-file" accept=".jpg,.jpeg,.png,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="input mt-1" />
        </label>
        <button disabled={busy} className="btn btn-primary w-full">
          {busy ? 'Saving...' : 'Save study'}
        </button>
      </form>
    </Modal>
  );
}

export function ImagingRecords({ patient, canEdit }: { patient: Patient; canEdit: boolean }) {
  const studies = useData()
    .imaging.filter((i) => i.patientId === patient.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const [viewing, setViewing] = useState<string>();
  const [editing, setEditing] = useState<ImagingRecord | 'new'>();
  const shown = studies.find((s) => s.id === viewing);

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-semibold text-slate-900">Imaging Records</h2>
          {!canEdit && <p className="text-xs text-slate-500">Studies are uploaded by administrators.</p>}
        </div>
        {canEdit && (
          <button onClick={() => setEditing('new')} className="btn btn-primary">
            <UploadIcon className="h-4 w-4" />
            Add Study
          </button>
        )}
      </div>
      <div className="divide-y divide-slate-100">
        {studies.map((s) => (
          <div key={s.id} data-study={s.id} className="flex items-center justify-between gap-3 p-4 hover:bg-slate-50 sm:p-5">
            <div className="flex min-w-0 items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                <ImageIcon className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <h3 className="font-medium text-slate-900">{s.type}</h3>
                <p className="text-sm text-slate-500">
                  {s.date.length > 10 ? new Date(s.date).toLocaleDateString() : formatDateOnly(s.date)} · {s.status}
                  {s.fileUrl && ' · File attached'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button onClick={() => setViewing(s.id)} className="px-2 text-sm font-medium text-blue-600">
                View
              </button>
              {canEdit && (
                <>
                  <button onClick={() => setEditing(s)} className="icon-btn" aria-label={`Edit ${s.type}`}>
                    <PencilIcon className="h-4 w-4" />
                  </button>
                  <button
                    onClick={async () => {
                      if (window.confirm(`Remove "${s.type}"?`) && (await removeDocument(s.id))) toast.success('Study removed');
                    }}
                    className="icon-btn hover:text-red-600"
                    aria-label={`Remove ${s.type}`}>
                    <Trash2Icon className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
        {!studies.length && <EmptyState icon={ImageIcon} title="No imaging records found" />}
      </div>

      <AnimatePresence>
        {shown && <ImagingViewerModal key={shown.id} record={shown} patient={patient} onClose={() => setViewing(undefined)} />}
      </AnimatePresence>
      {editing && (
        <ImagingForm patient={patient} study={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />
      )}
    </div>
  );
}
