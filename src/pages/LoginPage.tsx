import { motion } from 'framer-motion';
import { CrossIcon, MicIcon, ShieldAlertIcon, VideoIcon } from 'lucide-react';
import { LoginForm } from '../components/LoginForm';
import { Role } from '../types';

interface LoginPageProps {
  onLogin: (email: string, role: Role) => Promise<void>;
}

const FEATURES = [
  [MicIcon, 'Speak, and the form fills itself', 'English, Hindi and Hinglish, with denials and corrections understood.'],
  [VideoIcon, 'Video consultation built in', 'Waiting room, screen share, chat and live notes from both sides.'],
  [ShieldAlertIcon, 'The doctor stays in control', 'Unclear values wait for review and allergy conflicts are flagged.']
] as const;

export function LoginPage({ onLogin }: LoginPageProps) {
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
            {FEATURES.map(([Icon, title, text]) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-glass/15 text-teal-300">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-semibold">{title}</p>
                  <p className="text-sm text-white/75">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/75">Capstone prototype. Not for real patient care.</p>
      </aside>

      <main className="flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="w-full max-w-md">
          <LoginForm onLogin={onLogin} />
        </motion.div>
      </main>
    </div>
  );
}
