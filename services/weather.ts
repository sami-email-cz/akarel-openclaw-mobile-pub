import { getCurrentLocation } from './location';
import { logEvent } from './logger';

/**
 * Služba pro získávání počasí pomocí wttr.in (nevyžaduje API klíč).
 */

export type WeatherInfo = {
    temp: string;
    condition: string;
    location: string;
    humidity: string;
    wind: string;
};

/**
 * Získá aktuální počasí pro danou lokalitu.
 * Pokud není lokalita zadána, pokusí se ji zjistit automaticky.
 */
export async function getCurrentWeather(location?: string): Promise<WeatherInfo | null> {
    try {
        let searchLocation = location;

        if (!searchLocation) {
            const loc = await getCurrentLocation();
            searchLocation = loc?.city || 'Prague';
        }

        console.log('[WEATHER] 🌤️ Získávám počasí pro:', searchLocation);

        // Použijeme formát JSON z wttr.in (encode názvu města)
        const encodedLocation = encodeURIComponent(searchLocation);
        const response = await fetch(`https://wttr.in/${encodedLocation}?format=j1`);

        if (!response.ok) {
            throw new Error(`Chyba wttr.in: ${response.status}`);
        }

        const data = await response.json();
        const current = data.current_condition[0];
        const area = data.nearest_area[0];

        return {
            temp: `${current.temp_C}°C`,
            condition: current.lang_cz ? current.lang_cz[0].value : current.weatherDesc[0].value,
            location: `${area.areaName[0].value}, ${area.country[0].value}`,
            humidity: `${current.humidity}%`,
            wind: `${current.windspeedKmph} km/h`,
        };
    } catch (e: any) {
        console.error('[WEATHER] ❌ Chyba počasí:', e.message);
        await logEvent('error', 'weather_fetch_failed', { error: e?.message || String(e), location });
        return null;
    }
}

/**
 * Zformátuje počasí pro AI kontext.
 */
export function formatWeatherForAI(weather: WeatherInfo | null): string {
    if (!weather) {
        return 'Informace o počasí nejsou momentálně k dispozici.';
    }
    return `Aktuální počasí (${weather.location}): ${weather.condition}, teplota ${weather.temp}, vlhkost ${weather.humidity}, vítr ${weather.wind}.`;
}
