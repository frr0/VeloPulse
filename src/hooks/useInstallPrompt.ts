import { useSyncExternalStore } from 'react';
import { canInstallApp, subscribeInstallPrompt } from '../utils/installPrompt';

/** True while Chrome offers to install the web app. */
export const useCanInstallApp = (): boolean =>
  useSyncExternalStore(subscribeInstallPrompt, canInstallApp, () => false);
