import { streamRefs } from '../services/localWorkouts';
import type { Activity } from '../types/intervals';

/**
 * The activity with this id among the loaded ones: its own id, or the id of one
 * of its merged records (an Intervals.icu id on a ride that Strava also has).
 */
export function findActivity(activities: Activity[], id: string | null | undefined): Activity | null {
  if (!id) return null;
  return activities.find((act) => act.id === id || streamRefs(act).some((ref) => ref.id === id)) ?? null;
}

/**
 * An activity to open from an id alone: the loaded one when there is, otherwise
 * a bare record that the activity page completes from Intervals.icu.
 */
export function activityToOpen(activities: Activity[], id: string): Activity {
  return findActivity(activities, id) ?? ({ id, name: '', type: 'Ride', start_date_local: '' } as Activity);
}
