import { useEffect, useState } from 'react';
import { useSectionStore } from '../components/SavedSections';
import { useApp } from '../context/AppContext';
import { loadActivityHistory } from '../services/records';
import type { Activity } from '../types/intervals';

/**
 * Every activity of the athlete (whole Intervals.icu history, as light
 * summaries, plus the loaded ones). Until it arrives, the loaded activities.
 */
export function useActivityHistory(): { activities: Activity[]; complete: boolean } {
  const { activities } = useApp();
  const { search } = useSectionStore();
  const [history, setHistory] = useState<Activity[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadActivityHistory(activities, search).then((list) => !cancelled && setHistory(list));
    return () => {
      cancelled = true;
    };
  }, [activities, search]);

  return { activities: history ?? activities, complete: history !== null };
}
