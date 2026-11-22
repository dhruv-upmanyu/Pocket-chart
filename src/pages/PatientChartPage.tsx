import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertOctagonIcon,
  ArrowLeftIcon,
  FileClockIcon,
  FileTextIcon,
  ImageIcon,
  MicIcon,
  MicroscopeIcon,
  SaveIcon,
  UserIcon,
  UserXIcon,
  VideoIcon
} from 'lucide-react';
import { toast } from 'sonner';
import { mockDoctors, mockImaging } from '../data/mockData';
import { useData } from '../lib/store';
import { addReport, discardDraft, removeReport, saveEditedChart, saveNewChart } from '../lib/actions';
import { useScribe } from '../lib/scribe';
import { formErrors, recordedAllergy, safetyAlerts } from '../lib/clinical';
import { ageFromDob, chartDate, cleanChartForm, emptyChartForm, formatDateOnly } from '../lib/chartForm';
import { timeAgo } from '../lib/format';
import { DictationPanel } from '../components/DictationPanel';
import { ChartForm } from '../components/ChartForm';
import { ChartDetailsModal } from '../components/ChartDetailsModal';
import { ImagingViewerModal } from '../components/ImagingViewerModal';
import { MedicalRecord } from '../components/MedicalRecord';
import { LabReports } from '../components/LabReports';
import { Avatar, EmptyState, StatusBadge } from '../components/ui';
import { ChartFormData, ImagingRecord, Patient, User } from '../types';

const TABS = [
  { id: 'details', label: 'Patient Details', icon: UserIcon },
  { id: 'imaging', label: 'Imaging', icon: ImageIcon },
  { id: 'labs', label: 'Lab Results', icon: MicroscopeIcon },
  { id: 'new_chart', label: 'New Patient Chart', icon: FileTextIcon }
] as const;
type TabType = (typeof TABS)[number]['id'];

// The visit date and type have defaults, so they alone do not make a chart
const contentOf = (form: ChartFormData) =>
  JSON.stringify({ ...cleanChartForm(form), visitDate: '', appointmentType: '' });
const isBlank = (form: ChartFormData) => contentOf(form) === contentOf(emptyChartForm());

export function PatientChartPage({ user }: { user: User }) {
  const { id } = useParams<{ id: string }>();
  const patient = useData().patients.find((p) => p.id === id);
  if (!patient)
    return (
      <div className="card">
        <EmptyState icon={UserXIcon} title="Patient not found" text="They may have been deleted." />
      </div>
    );
  return <PatientChart patient={patient} user={user} />;
}

function PatientChart({ patient, user }: { patient: Patient; user: User }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { reports, activities } = useData();
  const scribe = useScribe(patient.id);
  const { draft, history } = scribe;

  const fieldToHighlight = searchParams.get('field');
  const activeTab: TabType = TABS.find((t) => t.id === searchParams.get('tab'))?.id ?? 'details';
  const setTab = (tab: TabType) => setSearchParams(tab === 'details' ? {} : { tab }, { replace: true });

  const [selectedChartId, setSelectedChartId] = useState<string | null>(null);
  const [selectedImaging, setSelectedImaging] = useState<ImagingRecord | null>(null);
  const selectedChart = history.find((c) => c.id === selectedChartId);
  const tabList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = tabList.current;
    const open = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !open) return;
    const [box, tab] = [list.getBoundingClientRect(), open.getBoundingClientRect()];
    if (tab.right > box.right) list.scrollLeft += tab.right - box.right;
    else if (tab.left < box.left) list.scrollLeft -= box.left - tab.left;
  }, [activeTab]);

  const doctor = mockDoctors.find((d) => d.id === patient.assignedDoctorId);
  const imaging = mockImaging.filter((i) => i.patientId === patient.id);
  const recent = activities.filter((a) => a.patientId === patient.id).slice(0, 4);
  const allergy = recordedAllergy(history);
  const alerts = safetyAlerts(draft.form, history);
  const blank = isBlank(draft.form);

  const handleSaveNewChart = () => {
    const errors = formErrors(draft.form);
    if (errors.length) {
      toast.error('Please fix before saving', { description: errors.join('. ') });
      return;
    }
    if (alerts.length && !window.confirm(`Safety warning:\n\n${alerts.join('\n')}\n\nSave anyway?`)) return;
    saveNewChart(patient.id, user, draft);
    toast.success('New chart saved successfully');
    setTab('details');
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="space-y-5 pb-10">
      <div className="card p-4 sm:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <Link to="/patients" className="icon-btn -ml-2" aria-label="Back to patients">
              <ArrowLeftIcon className="h-5 w-5" />
            </Link>
            <Avatar name={patient.name} size="h-14 w-14 text-lg" />
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold text-slate-900 sm:text-2xl">
                {patient.name}
                <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  {patient.id}
                </span>
                <StatusBadge status={patient.status} />
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {patient.gender}, {ageFromDob(patient.dob)} yrs · Blood {patient.bloodType} · {doctor?.name ?? 'Unassigned'} ·
                Updated {timeAgo(patient.lastUpdated)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setTab('new_chart')} className="btn btn-secondary">
              <MicIcon className="h-4 w-4" />
              Voice Chart
            </button>
            <button onClick={() => navigate(`/consultations/${patient.id}`)} className="btn btn-primary">
              <VideoIcon className="h-4 w-4" />
              Video Consult
            </button>
          </div>
        </div>
        {allergy && (
          <p className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            <AlertOctagonIcon className="h-4 w-4 shrink-0" />
            Allergy on record: {allergy}
          </p>
        )}
      </div>

      <div ref={tabList} className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200" role="tablist">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setTab(tab.id)}
            className={`relative flex items-center gap-2 whitespace-nowrap px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === tab.id ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
            }`}>
            <tab.icon className="h-4 w-4" />
            {tab.label}
            {tab.id === 'new_chart' && !blank && (
              <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-700">Draft</span>
            )}
            {activeTab === tab.id && (
              <motion.span layoutId="activeTab" className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600" />
            )}
          </button>
        ))}
      </div>

      {/* Opacity only: a transformed parent would break the sticky voice panel */}
      <motion.div key={activeTab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
        {activeTab === 'details' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-4 xl:col-span-3">
              <div className="card overflow-hidden">
                <h3 className="flex items-center gap-2 border-b border-slate-200 px-5 py-4 font-semibold text-slate-900">
                  <FileClockIcon className="h-4 w-4 text-blue-600" />
                  Previous Charts
                </h3>
                <div className="divide-y divide-slate-100">
                  {history.map((chart) => (
                    <button
                      key={chart.id}
                      data-chart
                      onClick={() => setSelectedChartId(chart.id)}
                      className="block w-full p-4 text-left hover:bg-slate-50">
                      <span className="flex items-center gap-2 text-sm font-medium text-slate-900">
                        {formatDateOnly(chartDate(chart))}
                        {chart.consultation && <VideoIcon className="h-3.5 w-3.5 text-blue-600" aria-label="Video visit" />}
                      </span>
                      <span className="mt-1 line-clamp-2 text-xs text-slate-500">
                        {chart.data.reasonForVisit || chart.data.primaryDiagnosis || '-'}
                      </span>
                    </button>
                  ))}
                  {!history.length && <p className="p-4 text-center text-sm text-slate-500">No previous charts</p>}
                </div>
              </div>

              {recent.length > 0 && (
                <div className="card p-5">
                  <h3 className="mb-3 text-sm font-semibold text-slate-900">Recent Activity</h3>
                  <ul className="space-y-3">
                    {recent.map((a) => (
                      <li key={a.id} className="text-sm text-slate-700">
                        {a.description}
                        <span className="block text-xs text-slate-500">
                          {a.userName ?? mockDoctors.find((d) => d.id === a.userId)?.name ?? 'System'} · {timeAgo(a.timestamp)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="min-w-0 lg:col-span-8 xl:col-span-9">
              <MedicalRecord patientId={patient.id} user={user} charts={history} highlightField={fieldToHighlight} />
            </div>
          </div>
        )}

        {activeTab === 'imaging' && (
          <div className="card overflow-hidden">
            <h2 className="border-b border-slate-200 px-6 py-4 font-semibold text-slate-900">Imaging Records</h2>
            <div className="divide-y divide-slate-100">
              {imaging.map((record) => (
                <div key={record.id} className="flex items-center justify-between gap-3 p-4 hover:bg-slate-50 sm:p-6">
                  <div className="flex min-w-0 items-center gap-4">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                      <ImageIcon className="h-6 w-6" />
                    </span>
                    <div>
                      <h3 className="font-medium text-slate-900">{record.type}</h3>
                      <p className="text-sm text-slate-500">
                        {new Date(record.date).toLocaleDateString()} · {record.status}
                      </p>
                    </div>
                  </div>
                  <button onClick={() => setSelectedImaging(record)} className="text-sm font-medium text-blue-600">
                    View
                  </button>
                </div>
              ))}
              {!imaging.length && <EmptyState icon={ImageIcon} title="No imaging records found" />}
            </div>
          </div>
        )}

        {activeTab === 'labs' && (
          <LabReports
            patient={patient}
            reports={reports.filter((r) => r.patientId === patient.id)}
            canUpload={user.role === 'Administrator'}
            uploaderName={user.name}
            onUpload={(report) => addReport(report, user)}
            onRemove={(report) => {
              removeReport(report, user);
              toast.success('Report removed');
            }}
          />
        )}

        {activeTab === 'new_chart' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Voice panel first on phones, right-hand column on larger screens */}
            <div className="min-w-0 lg:order-2 lg:col-span-5 xl:col-span-4">
              <div className="lg:sticky lg:top-20">
                <DictationPanel scribe={scribe} />
              </div>
            </div>
            <div className="min-w-0 space-y-5 lg:order-1 lg:col-span-7 xl:col-span-8">
              {alerts.length > 0 && (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  <p className="flex items-center gap-2 font-semibold">
                    <AlertOctagonIcon className="h-4 w-4" />
                    Safety check
                  </p>
                  {alerts.map((a) => (
                    <p key={a} className="mt-1">
                      {a}
                    </p>
                  ))}
                </div>
              )}
              <ChartForm patient={patient} user={user} draft={draft} />
              <div className="card sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-2 p-3">
                <span className="pl-2 text-xs text-slate-500">
                  {blank ? 'Speak, type or fill the form.' : 'Draft saved on this device. Review before saving.'}
                </span>
                <div className="flex gap-2">
                  {(!blank || draft.transcript) && (
                    <button
                      onClick={() => window.confirm('Discard this draft?') && discardDraft(patient.id)}
                      className="btn btn-secondary">
                      Discard
                    </button>
                  )}
                  <button onClick={handleSaveNewChart} disabled={blank} className="btn btn-primary">
                    <SaveIcon className="h-4 w-4" />
                    Save New Chart
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </motion.div>

      <AnimatePresence>
        {selectedChart && (
          <ChartDetailsModal
            key={selectedChart.id}
            chart={selectedChart}
            patient={patient}
            onClose={() => setSelectedChartId(null)}
            onSave={(chart) => saveEditedChart(chart, user)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedImaging && (
          <ImagingViewerModal
            key={selectedImaging.id}
            record={selectedImaging}
            patient={patient}
            onClose={() => setSelectedImaging(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
