import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mutfakcoop.game',
  appName: 'Mutfak Co-op',
  webDir: 'dist',
  backgroundColor: '#2b2118',
  server: {
    androidScheme: 'https'
  },
  android: {
    backgroundColor: '#2b2118',
    allowMixedContent: false,
    webContentsDebuggingEnabled: false
  }
};

export default config;
