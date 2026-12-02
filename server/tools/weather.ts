export async function fetchLiveWeather(location: string): Promise<{
  location: string;
  country?: string;
  temperatureC: number;
  windKmh: number;
  humidityPct: number;
  condition: string;
  observedAt: string;
}> {
  const query = location.trim();
  if (!query) throw new Error('Location is required');

  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`;
  const geoRes = await fetch(geoUrl);
  if (!geoRes.ok) throw new Error(`Geocoding failed (${geoRes.status})`);
  const geoData = (await geoRes.json()) as {
    results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>;
  };

  const place = geoData.results?.[0];
  if (!place) {
    throw new Error(`Could not find weather coordinates for "${query}"`);
  }

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`;
  const wRes = await fetch(weatherUrl);
  if (!wRes.ok) throw new Error(`Weather API failed (${wRes.status})`);
  const wData = (await wRes.json()) as {
    current?: {
      temperature_2m: number;
      relative_humidity_2m: number;
      wind_speed_10m: number;
      weather_code: number;
      time: string;
    };
  };

  const current = wData.current;
  if (!current) throw new Error('Weather data unavailable');

  const codeMap: Record<number, string> = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    80: 'Rain showers',
    95: 'Thunderstorm',
  };

  return {
    location: place.name,
    country: place.country,
    temperatureC: current.temperature_2m,
    windKmh: current.wind_speed_10m,
    humidityPct: current.relative_humidity_2m,
    condition: codeMap[current.weather_code] ?? `Weather code ${current.weather_code}`,
    observedAt: current.time,
  };
}
