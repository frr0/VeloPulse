import { useSyncExternalStore } from 'react';
import { isMobile, subscribeMobileLayout } from '../utils/platform';

/** `isMobile()` that re-renders the component when the phone layout turns on or off. */
export const useIsMobile = (): boolean => useSyncExternalStore(subscribeMobileLayout, isMobile, () => false);
