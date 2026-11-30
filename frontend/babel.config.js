// Reanimated 4: babel-preset-expo already adds the worklets plugin. Do not add it here.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};
