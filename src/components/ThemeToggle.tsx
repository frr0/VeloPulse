import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { t } from '../i18n';
import { setThemeChoice, useThemeChoice, type ThemeChoice } from '../utils/theme';

const OPTIONS: Array<{ id: ThemeChoice; label: string; Icon: typeof Sun }> = [
  { id: 'light', label: 'Light mode', Icon: Sun },
  { id: 'dark', label: 'Dark mode', Icon: Moon },
  { id: 'system', label: 'System', Icon: Monitor },
];

/** Light / dark / system switch. The choice is saved on this device. */
export const ThemeToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const choice = useThemeChoice();
  return (
    <div
      role="group"
      aria-label={t('Theme')}
      className={`inline-flex items-center rounded-full border border-white/10 bg-v-panel/90 p-0.5 text-[11px] font-bold ${className}`}
    >
      {OPTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => setThemeChoice(id)}
          aria-pressed={choice === id}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors ${
            choice === id ? 'bg-v-mint/15 text-v-mint' : 'text-v-muted hover:text-white'
          }`}
        >
          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
          {t(label)}
        </button>
      ))}
    </div>
  );
};
