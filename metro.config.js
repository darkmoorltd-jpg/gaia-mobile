const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Polyfill Node.js core modules that some packages need

config.resolver = config.resolver || {};
config.resolver.assetExts = [...(config.resolver.assetExts || []), 'onnx'];
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  src: require('path').resolve(__dirname, 'src'),
};

module.exports = config;
