/**
 * Where the calendar stands (month, day, view, open workout), kept for this page
 * load: Back from an activity returns to it, and the Today page can open the
 * calendar on a given workout.
 */
export const calendarState: {
  cursor: { year: number; month: number } | null;
  selected: string | null;
  mode: 'month' | 'list';
  expandedId: string | null;
  /** Set by the Today page: the calendar scrolls to this workout once. */
  scrollToId: string | null;
} = {
  cursor: null,
  selected: null,
  mode: 'month',
  expandedId: null,
  scrollToId: null,
};

/** Opens the month view on `day` (YYYY-MM-DD) with the workout `eventId` open. */
export function focusCalendarWorkout(day: string, eventId: string): void {
  const [year, month] = day.split('-').map(Number);
  calendarState.cursor = { year, month: month - 1 };
  calendarState.selected = day;
  calendarState.mode = 'month';
  calendarState.expandedId = eventId;
  calendarState.scrollToId = eventId;
}
