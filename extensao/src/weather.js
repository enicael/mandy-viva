const { WEATHER_TIMEOUT_MS } = require('./constants');

async function fetchWeather(city, fetchImpl = fetch) {
  const target = (city || 'São Paulo').trim() || 'São Paulo';
  const res = await fetchImpl('https://wttr.in/' + encodeURIComponent(target) + '?format=j1', {
    signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS)
  });
  if (!res.ok) {
    throw new Error('HTTP ' + res.status);
  }
  const data = await res.json();
  const current = data && Array.isArray(data.current_condition) ? data.current_condition[0] : null;
  if (!current) return null;

  const temp = Number(current.temp_C);
  const desc = current.weatherDesc && current.weatherDesc[0] ? String(current.weatherDesc[0].value || '') : '';
  return {
    temperatura: Number.isFinite(temp) ? temp : null,
    ensolarado: /sunny|clear/i.test(desc)
  };
}

module.exports = { fetchWeather };
