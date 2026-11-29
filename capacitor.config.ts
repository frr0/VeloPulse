import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.velopulse.app',
  appName: 'Veloberg',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    // Light icons in the status and navigation bars: the app is always dark,
    // whatever the phone's theme.
    SystemBars: { style: 'DARK' },
  },
};

export default config;
