import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  DownloadIcon,
  ExternalLinkIcon,
  FileIcon,
  FileImageIcon,
  FileTextIcon,
  Trash2Icon,
  UploadCloudIcon,
  UploadIcon,
  XIcon } from
'lucide-react';
import { toast } from 'sonner';
import { LabReport, Patient } from '../types';
import { formatDateOnly, todayISO } from '../lib/chartForm';
import { putFile, useFileUrl } from '../lib/files';
import { newId } from '../lib/actions';

const DEPARTMENTS = [
'Clinical Biochemistry',
'Hematology',
'Endocrinology & Immunoassay',
'Clinical Pathology',
'Microbiology',
'Histopathology'];


// The type comes from the extension, so a renamed file is never opened as a web page
const FILE_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};
const ACCEPTED_EXTENSIONS = Object.keys(FILE_TYPES);
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const inputClass =
'w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const isPdf = (r: LabReport) =>
r.fileType === 'application/pdf' || r.fileName.toLowerCase().endsWith('.pdf');
const isImage = (r: LabReport) => r.fileType.startsWith('image/');

const ReportFileIcon = ({ report }: {report: LabReport;}) => {
  if (isPdf(report))
  return <FileTextIcon className="h-6 w-6 text-red-500" />;
  if (isImage(report))
  return <FileImageIcon className="h-6 w-6 text-emerald-500" />;
  return <FileIcon className="h-6 w-6 text-blue-500" />;
};

function DownloadLink({ report, className, children }: {report: LabReport;className: string;children: React.ReactNode;}) {
  const url = useFileUrl(report.fileUrl);
  return (
    <a href={url} download={report.fileName} title="Download" className={className}>
      {children}
    </a>);

}

// Shared overlay: portalled to <body> so page layout cannot offset it
const Overlay = ({
  onClose,
  children


}: {onClose: () => void;children: React.ReactNode;}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/60 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">

        {children}
      </motion.div>
    </div>,
    document.body
  );
};

function ReportViewer({
  report,
  onClose


}: {report: LabReport;onClose: () => void;}) {
  const url = useFileUrl(report.fileUrl);
  return (
    <Overlay onClose={onClose}>
      <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-slate-50">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{report.title}</h2>
          <p className="text-sm text-slate-500">
            {report.department} · Report date {formatDateOnly(report.reportDate)}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            {report.fileName} ({formatBytes(report.fileSize)}) · Uploaded by{' '}
            {report.uploadedBy} on {new Date(report.uploadedAt).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <DownloadLink report={report} className="px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors flex items-center gap-2">

            <DownloadIcon className="h-4 w-4" />
            Download
          </DownloadLink>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors flex items-center gap-2">

            <ExternalLinkIcon className="h-4 w-4" />
            Open in new tab
          </a>
          <button
            onClick={onClose}
            title="Close"
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">

            <XIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto bg-slate-100 p-4">
        {report.notes &&
        <p className="mb-3 p-3 bg-white rounded-lg border border-slate-200 text-sm text-slate-700">
            <span className="font-medium">Notes: </span>
            {report.notes}
          </p>
        }
        {!url ?
        <p className="p-8 text-center text-sm text-slate-500">Loading file...</p> :
        isPdf(report) ?
        <iframe
          src={url}
          title={report.title}
          className="w-full h-[70vh] rounded-lg border border-slate-200 bg-white" /> :

        isImage(report) ?
        <img
          src={url}
          alt={report.title}
          className="max-w-full mx-auto rounded-lg border border-slate-200 bg-white" /> :


        <div className="h-64 flex flex-col items-center justify-center gap-3 text-slate-500 bg-white rounded-lg border border-slate-200">
            <FileIcon className="h-10 w-10 text-slate-400" />
            <p className="text-sm">
              This file type can't be previewed in the browser. Use Download to open it.
            </p>
          </div>
        }
      </div>
    </Overlay>);

}

function UploadReportForm({
  patient,
  uploaderName,
  onClose,
  onUpload





}: {patient: Patient;uploaderName: string;onClose: () => void;onUpload: (report: LabReport) => void;}) {
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState(DEPARTMENTS[0]);
  const [reportDate, setReportDate] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const pickFile = (picked?: File | null) => {
    if (!picked) return;
    const ext = picked.name.slice(picked.name.lastIndexOf('.')).toLowerCase();
    if (!ACCEPTED_EXTENSIONS.includes(ext)) {
      toast.error('Unsupported file type. Upload a PDF, JPG, PNG or Word document.');
      return;
    }
    if (picked.size > MAX_FILE_SIZE) {
      toast.error('File is larger than 10 MB.');
      return;
    }
    setFile(picked);
    // Suggest a report name from the file name when none is typed yet
    if (!title.trim())
    setTitle(picked.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
  };

  const canSubmit = title.trim() && department && reportDate && file;

  const handleSubmit = async () => {
    if (!file || !canSubmit || saving) return;
    setSaving(true);
    const id = newId('lr');
    const fileType = FILE_TYPES[file.name.slice(file.name.lastIndexOf('.')).toLowerCase()];
    try {
      await putFile(id, new Blob([file], { type: fileType }));
    } catch {
      toast.error('Could not store the file in this browser.');
      setSaving(false);
      return;
    }
    onUpload({
      id,
      patientId: patient.id,
      title: title.trim(),
      department,
      reportDate,
      fileName: file.name,
      fileUrl: `idb:${id}`,
      fileType,
      fileSize: file.size,
      uploadedBy: uploaderName,
      uploadedAt: new Date().toISOString(),
      notes: notes.trim() || undefined
    });
    toast.success('Report uploaded');
    onClose();
  };

  return (
    <Overlay onClose={onClose}>
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Upload Lab Report</h2>
          <p className="text-sm text-slate-500">
            {patient.name} · {patient.id}
          </p>
        </div>
        <button
          onClick={onClose}
          title="Close"
          className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">

          <XIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="p-6 overflow-y-auto space-y-5">
        <div
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            pickFile(e.dataTransfer.files[0]);
          }}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-colors ${isDragging ? 'border-blue-500 bg-blue-50' : 'border-slate-300 hover:border-blue-400 hover:bg-slate-50'}`}>

          <UploadCloudIcon className="h-8 w-8 mx-auto text-slate-400" />
          {file ?
          <p className="mt-2 text-sm font-medium text-slate-900">
              {file.name}{' '}
              <span className="text-slate-500 font-normal">
                ({formatBytes(file.size)}) · click to change
              </span>
            </p> :

          <p className="mt-2 text-sm text-slate-600">
              <span className="font-medium text-blue-600">Choose a file</span>{' '}
              or drag it here
            </p>
          }
          <p className="text-xs text-slate-400 mt-1">
            PDF, JPG, PNG, DOC or DOCX · up to 10 MB
          </p>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED_EXTENSIONS.join(',')}
            className="hidden"
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = '';
            }} />

        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-sm font-medium text-slate-700 mb-1.5">
              Report / Test Name *
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Lipid Profile"
              className={inputClass} />

          </label>
          <label className="block">
            <span className="block text-sm font-medium text-slate-700 mb-1.5">
              Testing Department *
            </span>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className={inputClass}>

              {DEPARTMENTS.map((d) =>
              <option key={d}>{d}</option>
              )}
            </select>
          </label>
          <label className="block">
            <span className="block text-sm font-medium text-slate-700 mb-1.5">
              Report Date *
            </span>
            <input
              type="date"
              value={reportDate}
              max={todayISO()}
              onChange={(e) => setReportDate(e.target.value)}
              className={inputClass} />

          </label>
        </div>
        <label className="block">
          <span className="block text-sm font-medium text-slate-700 mb-1.5">
            Notes (optional)
          </span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Repeat sample requested by the lab"
            className={`${inputClass} min-h-[70px]`} />

        </label>
      </div>

      <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-3 bg-slate-50">
        <button
          onClick={onClose}
          className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors">

          Cancel
        </button>
        <button
          onClick={handleSubmit}
          disabled={!canSubmit || saving}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">

          <UploadIcon className="h-4 w-4" />
          Upload Report
        </button>
      </div>
    </Overlay>);

}

interface LabReportsProps {
  patient: Patient;
  reports: LabReport[];
  canUpload: boolean; // administrators only
  uploaderName: string;
  onUpload: (report: LabReport) => void;
  onRemove: (report: LabReport) => void;
}

export function LabReports({
  patient,
  reports,
  canUpload,
  uploaderName,
  onUpload,
  onRemove
}: LabReportsProps) {
  const [showUpload, setShowUpload] = useState(false);
  const [viewing, setViewing] = useState<LabReport | null>(null);
  const sorted = [...reports].sort(
    (a, b) =>
    b.reportDate.localeCompare(a.reportDate) ||
    b.uploadedAt.localeCompare(a.uploadedAt)
  );

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center gap-4">
        <div>
          <h2 className="font-semibold text-slate-900">Laboratory Reports</h2>
          <p className="text-xs text-slate-500 mt-1">
            Report documents from the testing departments.
            {!canUpload && ' Reports are uploaded by administrators.'}
          </p>
        </div>
        {canUpload &&
        <button
          onClick={() => setShowUpload(true)}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center gap-2 shadow-sm">

            <UploadIcon className="h-4 w-4" />
            Upload Report
          </button>
        }
      </div>

      <div className="divide-y divide-slate-100">
        {sorted.length > 0 ?
        sorted.map((report) =>
        <div
          key={report.id}
          className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 transition-colors">

              <div className="flex items-center gap-4 min-w-0">
                <div className="h-12 w-12 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <ReportFileIcon report={report} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-medium text-slate-900">{report.title}</h3>
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                      {report.department}
                    </span>
                  </div>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Report date {formatDateOnly(report.reportDate)} ·{' '}
                    {report.fileName} ({formatBytes(report.fileSize)})
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Uploaded by {report.uploadedBy} on{' '}
                    {new Date(report.uploadedAt).toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
              onClick={() => setViewing(report)}
              className="text-sm font-medium text-blue-600 hover:text-blue-700">

                  View
                </button>
                <DownloadLink report={report} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors">

                  <DownloadIcon className="h-4 w-4" />
                </DownloadLink>
                {canUpload &&
            <button
              onClick={() => {
                if (window.confirm(`Remove "${report.title}" from ${patient.name}'s reports?`))
                onRemove(report);
              }}
              title="Remove"
              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors">

                    <Trash2Icon className="h-4 w-4" />
                  </button>
            }
              </div>
            </div>
        ) :

        <div className="p-8 text-center text-slate-500">
            No lab reports uploaded yet.
          </div>
        }
      </div>

      <AnimatePresence>
        {viewing &&
        <ReportViewer key={viewing.id} report={viewing} onClose={() => setViewing(null)} />
        }
        {showUpload &&
        <UploadReportForm
          key="upload"
          patient={patient}
          uploaderName={uploaderName}
          onClose={() => setShowUpload(false)}
          onUpload={onUpload} />

        }
      </AnimatePresence>
    </div>);

}
