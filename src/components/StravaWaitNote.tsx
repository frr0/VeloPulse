import React, { useEffect, useState } from 'react';
import { getLocale, t } from '../i18n';
import { stravaStreamsResumeAt } from '../services/savedSections';

/**
 * While a search waits for Strava's rate limit (about 100 rides every 15
 * minutes), says when it goes on. Nothing otherwise.
 */
export const StravaWaitNote: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [resumeAt, setResumeAt] = useState<number | null>(() => stravaStreamsResumeAt());
  useEffect(() => {
    const timer = window.setInterval(() => setResumeAt(stravaStreamsResumeAt()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  if (!resumeAt) return null;
  const time = new Date(resumeAt).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' });
  // More than a 15-minute window away: Strava's daily limit, reset at midnight UTC.
  const daily = resumeAt - Date.now() > 20 * 60 * 1000;
  return (
    <p className={`text-[11px] text-slate-500 ${className}`}>
      {daily
        ? t("Strava's daily limit is reached: the rides still to read from Strava are read from {time}. What is found so far stays shown, and each ride is read once.", { time })
        : t('Strava sends a limited number of rides every 15 minutes: the search goes on at {time}. Each ride is read once.', { time })}
      {' '}
      {t('To skip the wait, import your Strava archive in Settings, Data Sources.')}
    </p>
  );
};
