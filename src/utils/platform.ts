import { Capacitor } from '@capacitor/core';

/**
 * Screens that get the phone layout in the browser: a phone held upright, or a
 * browser window just as narrow. Landscape keeps the web layout.
 */
export const PHONE_PORTRAIT_QUERY = '(max-width: 767px) and (orientation: portrait)';

const phoneQuery: MediaQueryList | null =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(PHONE_PORTRAIT_QUERY)
    : null;

/** `?platform=android | ios | mobile` forces the phone layout, for testing. */
const forcedByUrl = (): boolean => {
  if (typeof window === 'undefined') return false;
  const p = new URLSearchParams(window.location.search).get('platform');
  return p === 'android' || p === 'ios' || p === 'mobile';
};

/**
 * Whether the phone layout applies: inside the Android/iOS app, on a phone-sized
 * portrait screen in the browser, or when forced by the URL. Layout only: native
 * features (Bluetooth plugin, API base) check `Capacitor.isNativePlatform()`.
 */
export const isMobile = (): boolean => {
  if (forcedByUrl()) return true;
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return true;
  return phoneQuery?.matches ?? false;
};

/**
 * Shared mobile check across Android and iOS so both platforms
 * provide the exact same layout, bottom bar, and mobile optimizations.
 */
export const isAndroid = (): boolean => isMobile();

/** Calls `onChange` when the phone layout may have turned on or off (rotation, resize). */
export const subscribeMobileLayout = (onChange: () => void): (() => void) => {
  phoneQuery?.addEventListener('change', onChange);
  return () => phoneQuery?.removeEventListener('change', onChange);
};

/**
 * Strava OAuth runs through the Worker backend (`/api/strava/*`): same-origin
 * on the web, and through the deployed Worker from the Android/iOS app.
 */
export const supportsServerIntegrations = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return true;
  return window.location.protocol === 'https:' || window.location.protocol === 'http:';
};

/**
 * `accept` for a file input. The Android app turns extensions into MIME types
 * and drops the ones Android does not know (.fit, .zwo): the picker then lets
 * no file be chosen. There every file is offered, and the parser rejects
 * the wrong ones.
 */
export const fileAccept = (extensions: string): string | undefined =>
  Capacitor.isNativePlatform() ? undefined : extensions;
