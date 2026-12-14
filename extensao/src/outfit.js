const { DEFAULT_TEMP_LIMIT } = require('./constants');

function isHotWeather(vars, limit = DEFAULT_TEMP_LIMIT) {
  const effectiveLimit = typeof limit === 'number' ? limit : DEFAULT_TEMP_LIMIT;
  return Boolean(
    vars.momento_quente === true ||
    (typeof vars.temperatura === 'number' && vars.temperatura >= effectiveLimit) ||
    vars.ensolarado === true
  );
}

module.exports = { isHotWeather };
