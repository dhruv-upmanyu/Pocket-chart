import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { ImageIcon, XIcon } from 'lucide-react';
import { ImagingRecord, Patient } from '../types';
import { formatDateOnly } from '../lib/chartForm';

// Shows "-" for anything not recorded yet
const show = (value?: string) => value && value.trim() ? value : '-';

interface ImagingViewerModalProps {
  record: ImagingRecord;
  patient: Patient;
  onClose: () => void;
}

export function ImagingViewerModal({
  record,
  patient,
  onClose
}: ImagingViewerModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isPending = record.status === 'Pending';
  const details = [
  { label: 'Study Date', value: record.date.length > 10 ? new Date(record.date).toLocaleString() : formatDateOnly(record.date) },
  { label: 'Body Part', value: record.bodyPart },
  { label: 'Ordered By', value: record.orderedBy },
  { label: 'Reported By', value: record.radiologist }];


  // Portal to <body> so the page layout (e.g. space-y margins) cannot offset the overlay
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/60 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}>

      <motion.div
        initial={{
          opacity: 0,
          scale: 0.95
        }}
        animate={{
          opacity: 1,
          scale: 1
        }}
        exit={{
          opacity: 0,
          scale: 0.95
        }}
        className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">

        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-3">
              {record.type}
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${isPending ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>

                {record.status}
              </span>
            </h2>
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

        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {record.fileUrl && record.fileType === 'application/pdf' ?
          <iframe
            src={record.fileUrl}
            title={record.type}
            className="w-full h-[60vh] bg-white" /> :

          record.fileUrl ?
          <img
            src={record.fileUrl}
            alt={record.type}
            className="w-full max-h-80 object-contain rounded-xl bg-slate-900" /> :


          <div className="h-56 rounded-xl bg-slate-900 flex flex-col items-center justify-center gap-3 text-slate-400">
              <ImageIcon className="h-10 w-10" />
              <p className="text-sm">
                {isPending ?
              'Images will be available once the study is completed' :
              'Image preview not available'}
              </p>
            </div>
          }

          <div className="grid grid-cols-2 gap-4">
            {details.map((d) =>
            <div
              key={d.label}
              className="bg-slate-50 p-3 rounded-lg border border-slate-100">

                <span className="text-xs text-slate-500 block">{d.label}</span>
                <span className="font-medium text-slate-900">{show(d.value)}</span>
              </div>
            )}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Findings
            </h3>
            <p className="text-slate-900 bg-slate-50 p-4 rounded-lg border border-slate-100">
              {isPending && !record.findings ?
              'Report pending - awaiting radiologist review.' :
              show(record.findings)}
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Impression
            </h3>
            <p className="text-slate-900 bg-slate-50 p-4 rounded-lg border border-slate-100">
              {show(record.impression)}
            </p>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
