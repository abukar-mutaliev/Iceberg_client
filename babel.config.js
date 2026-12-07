module.exports = function(api) {
  const isProd = api.env('production');
  api.cache.using(() => isProd);

  return {
    presets: ['babel-preset-expo'],
    plugins: [
      [
        'module-resolver',
        {
          root: ['./src'],
          extensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
          alias: {
            '@': './src',
            '@app': './src/app',
            '@shared': './src/shared',
            '@assets': './assets',
            '@features': './src/features',
            '@widgets': './src/widgets',
            '@screens': './src/screens',
            '@entities': './src/entities',
          },
        },
      ],
      ...(isProd
        ? [['transform-remove-console', { exclude: ['error', 'warn'] }]]
        : []),
      // worklets/plugin должен быть последним
      'react-native-worklets/plugin',
    ],
  };
};
