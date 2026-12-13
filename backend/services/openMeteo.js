const axios = require('axios');

const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
const MJ_PER_KWH = 3.6;

const average = (arr) => {
  const valid = arr.filter((v) => typeof v === 'number');
  if (valid.length === 0) return null;
  return valid.reduce((sum, v) => sum + v, 0) / valid.length;
};

const round2 = (n) => Math.round(n * 100) / 100;

async function getSolarData(lat, lng) {

  const year = new Date().getFullYear() - 1;

  const response = await axios.get(ARCHIVE_URL, {
    params: {
      latitude: lat,
      longitude: lng,
      start_date: `${year}-01-01`,
      end_date: `${year}-12-31`,
      daily: 'shortwave_radiation_sum,temperature_2m_mean',
      timezone: 'auto',
    },
    timeout: 15000,
  });

  const daily = response.data.daily;
  if (!daily || !daily.shortwave_radiation_sum) {
    throw new Error('Open-Meteo returned no daily data');
  }

  const avgRadiationMJ = average(daily.shortwave_radiation_sum);
  const avgTemp = average(daily.temperature_2m_mean);
  if (avgRadiationMJ === null) {
    throw new Error('No valid radiation values in response');
  }

  return {
    ghi_kwh_m2_day: round2(avgRadiationMJ / MJ_PER_KWH),
    avg_temperature_c: avgTemp === null ? null : round2(avgTemp),
    year_used: year,
    days_used: daily.time.length,
  };
}

module.exports = { getSolarData };