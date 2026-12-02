import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import React, { useState } from 'react';
import { t } from '../i18n';
import { updatePassword } from '../services/auth';

const INPUT =
  'w-full bg-transparent border-0 border-b border-white/15 focus:border-[#00E5A3] focus:outline-none focus:ring-0 px-0 py-2.5 text-[15px] text-white placeholder-[#5d6270] transition-colors pr-8';

/**
 * After the password reset link: the user is signed in and chooses a new
 * password before going on to the app.
 */
export const NewPasswordView: React.FC<{ email?: string; onDone: () => void }> = ({ email, onDone }) => {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError(t('Password must be at least 10 characters.'));
      return;
    }
    if (password !== repeat) {
      setError(t('The two passwords do not match.'));
      return;
    }
    setLoading(true);
    try {
      await updatePassword(password);
      setSaved(true);
    } catch (err: any) {
      setError(err?.message || t('Could not save the new password. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090a0e] text-[#f3f4f8] flex items-center justify-center px-6">
      <div className="w-full max-w-sm py-10">
        <h2 className="text-3xl font-extrabold tracking-tight text-white">{t('Choose a new password')}</h2>
        {email && <p className="mt-2 text-sm text-[#989dab]">{email}</p>}

        {saved ? (
          <div className="mt-8 space-y-6">
            <p className="text-sm text-[#00E5A3] border-l-2 border-[#00E5A3] pl-3">
              {t('Password changed. Use it the next time you sign in.')}
            </p>
            <button
              type="button"
              onClick={onDone}
              className="w-full flex items-center justify-between bg-[#00E5A3] hover:bg-[#2cf0b8] text-[#090a0e] font-bold text-sm py-3.5 px-5 rounded-full"
            >
              <span>{t('Continue')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-8 space-y-6">
            {[
              { label: t('New password'), value: password, set: setPassword },
              { label: t('Repeat the new password'), value: repeat, set: setRepeat },
            ].map((f, i) => (
              <label key={i} className="block">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7d8291]">
                  {f.label}
                </span>
                <span className="relative block">
                  <input
                    type={show ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={f.value}
                    onChange={(e) => {
                      f.set(e.target.value);
                      if (error) setError(null);
                    }}
                    className={INPUT}
                  />
                  {i === 0 && (
                    <button
                      type="button"
                      onClick={() => setShow(!show)}
                      aria-label={show ? t('Hide password') : t('Show password')}
                      className="absolute right-0 top-1/2 -translate-y-1/2 text-[#7d8291] hover:text-white"
                    >
                      {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  )}
                </span>
              </label>
            ))}
            <p className="text-[11px] text-[#5d6270]">{t('Minimum 10 characters')}</p>
            {error && <p className="text-xs text-red-400 border-l-2 border-red-400 pl-3">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-between bg-[#00E5A3] hover:bg-[#2cf0b8] text-[#090a0e] font-bold text-sm py-3.5 px-5 rounded-full disabled:opacity-50"
            >
              <span>{t('Save the new password')}</span>
              {loading ? (
                <span className="inline-block animate-spin w-4 h-4 border-2 border-[#090a0e] border-t-transparent rounded-full" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
