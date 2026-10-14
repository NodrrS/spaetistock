import type { ConfigContext, ExpoConfig } from '@expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'SpätiHelp',
  slug: 'spaetihelp',
  newArchEnabled: true,
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  scheme: 'spaetihelp',
  runtimeVersion: {
    policy: 'appVersion',
  },
  assetBundlePatterns: ['**/*'],
  ios: {
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
    supportsTablet: true,
    bundleIdentifier: 'help.spaeti.app',
  },
  android: {
    package: 'help.spaeti.app',
  },
  web: {
    bundler: 'metro',
    // SPA-Export: eine index.html plus Client-Routing. Der Host braucht nur
    // eine 404 -> index.html Fallback-Regel.
    output: 'single',
    favicon: './public/icons/icon-192.png',
  },
  plugins: [
    'expo-router',
    'expo-font',
    [
      'expo-camera',
      {
        cameraPermission:
          'Erlaubt $(PRODUCT_NAME), Barcodes und QR-Codes von Produkten mit der Kamera zu scannen.',
        recordAudioAndroid: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
});
