import { MonitorIcon, MoonIcon, RotateCcwIcon, SunIcon } from 'lucide-react';
import { toast } from 'sonner';
import { setTheme, useTheme, type Theme } from '../lib/theme';
import { resetData } from '../lib/store';
import { clearFiles } from '../lib/files';
import { LANGUAGES, useSpeechLanguage } from '../lib/useSpeech';
import { PageHeader } from '../components/ui';
import type { User } from '../types';

const THEMES: [Theme, string, typeof SunIcon][] = [
  ['light', 'Light', SunIcon],
  ['dark', 'Dark', MoonIcon],
  ['system', 'System', MonitorIcon]
];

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

export function SettingsPage({ user }: { user: User }) {
  const { theme } = useTheme();
  const [lang, setLang] = useSpeechLanguage();

  const reset = () => {
    if (!window.confirm('Delete everything added in this browser and restore the sample data?')) return;
    resetData();
    clearFiles().catch(() => undefined);
    toast.success('Sample data restored');
  };

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Settings" subtitle={`Preferences for ${user.name} on this device.`} />
      <div className="card divide-y divide-slate-100">
        <Row title="Theme" text="Choose how the app looks.">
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
        <Row title="Demo data" text="Charts, uploads and drafts are saved only in this browser, without encryption.">
          <button onClick={reset} className="btn btn-secondary">
            <RotateCcwIcon className="h-4 w-4" />
            Reset demo data
          </button>
        </Row>
      </div>
    </div>
  );
}
