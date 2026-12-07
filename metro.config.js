const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

config.resolver = {
  ...config.resolver,
  alias: {
    '@': path.resolve(__dirname, 'src'),
    '@app': path.resolve(__dirname, 'src/app'),
    '@shared': path.resolve(__dirname, 'src/shared'),
    '@assets': path.resolve(__dirname, 'assets'),
    '@features': path.resolve(__dirname, 'src/features'),
    '@widgets': path.resolve(__dirname, 'src/widgets'),
    '@screens': path.resolve(__dirname, 'src/screens'),
    '@entities': path.resolve(__dirname, 'src/entities'),
  },
};

try {
  const svgTransformer = require.resolve('react-native-svg-transformer');

  config.transformer = {
    ...config.transformer,
    babelTransformerPath: svgTransformer,
  };

  config.resolver = {
    ...config.resolver,
    assetExts: config.resolver.assetExts.filter((ext) => ext !== 'svg'),
    sourceExts: config.resolver.sourceExts.includes('svg')
      ? config.resolver.sourceExts
      : [...config.resolver.sourceExts, 'svg'],
  };

  console.log('SVG transformer configured successfully');
} catch (error) {
  console.warn('react-native-svg-transformer not found, SVG support disabled');

  config.resolver.assetExts = [
    ...config.resolver.assetExts,
    'svg',
  ];
}

config.resolver.assetExts = [
  ...config.resolver.assetExts,
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
];

// Откладывает require тяжёлых модулей до первого обращения — быстрее cold start.
const previousGetTransformOptions = config.transformer?.getTransformOptions;
config.transformer = {
  ...config.transformer,
  getTransformOptions: async () => {
    const previous = previousGetTransformOptions
      ? await previousGetTransformOptions()
      : {};
    return {
      ...previous,
      transform: {
        ...(previous.transform || {}),
        experimentalImportSupport: previous.transform?.experimentalImportSupport ?? false,
        inlineRequires: true,
      },
    };
  },
};

module.exports = config;
