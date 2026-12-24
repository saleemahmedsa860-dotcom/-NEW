import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alsakina.islamic',
  appName: 'السكينة',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#050E0B',
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SakinaNotifications: {
      defaultAdhanChannel: 'sakina_adhan_channel',
    },
  },
};

export default config;
