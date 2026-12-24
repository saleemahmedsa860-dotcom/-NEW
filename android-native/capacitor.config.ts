const config = {
  appId: 'com.alsakina.islamic',
  appName: 'السكينة – الموسوعة الإسلامية',
  webDir: '../dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#050E0B',
  },
  plugins: {
    SakinaNotifications: {
      defaultAdhanChannel: 'sakina_adhan_channel',
    },
  },
};

export default config;
