/** @type {import('expo/metro-config').MetroConfig} */
const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);

// Expo kennt die üblichen Quell- und Asset-Endungen bereits; Web-Fonts und Favicon ergänzen.
config.resolver.assetExts = Array.from(
  new Set([...config.resolver.assetExts, 'woff', 'woff2', 'ico']),
);

module.exports = withUniwindConfig(config, {
  cssEntryFile: './global.css',
  dtsFile: './uniwind-types.d.ts',
});
