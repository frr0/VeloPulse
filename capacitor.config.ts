import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.veloberg.app',
  appName: 'Veloberg',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
