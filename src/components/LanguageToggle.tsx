import React from 'react';
import { Lang, setLang, t, useLang } from '../i18n';

const OPTIONS: Array<{ id: Lang; label: string }> = [
  { id: 'it', label: 'IT' },
  { id: 'en', label: 'EN' },
];

/** Two-option IT / EN switch. The choice is saved on this device. */
export const LanguageToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const lang = useLang();
  return (
    <div
      role="group"
      aria-label={t('Language')}
      className={`inline-flex items-center rounded-full border border-white/10 bg-[#11131b]/90 p-0.5 text-[11px] font-bold ${className}`}
    >
      {OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => setLang(option.id)}
          aria-pressed={lang === option.id}
          className={`px-2.5 py-1 rounded-full transition-colors ${
            lang === option.id ? 'bg-[#00E5A3]/15 text-[#00E5A3]' : 'text-[#989dab] hover:text-white'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
};
