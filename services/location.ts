import * as Location from 'expo-location';
import { logEvent } from './logger';

export type UserLocation = {
    latitude: number;
    longitude: number;
    address?: string;
    city?: string;
};

/**
 * Žádost o oprávnění k poloze a získání aktuální pozice.
 */
export async function getCurrentLocation(): Promise<UserLocation | null> {
    try {
        console.log('[LOCATION] 📍 Zjišťuji polohu...');

        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
            console.warn('[LOCATION] ⚠️ Oprávnění k poloze zamítnuto.');
            return null;
        }

        const location = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
        });

        const result: UserLocation = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
        };

        // Pokusíme se o reverse geocoding pro získání adresy
        try {
            const reverse = await Location.reverseGeocodeAsync({
                latitude: location.coords.latitude,
                longitude: location.coords.longitude,
            });

            if (reverse.length > 0) {
                const addr = reverse[0];
                result.city = addr.city || addr.region || undefined;
                result.address = `${addr.street} ${addr.name}, ${addr.city}`;
                console.log('[LOCATION] 🏠 Adresa nalezena:', result.address);
            }
        } catch (e) {
            console.warn('[LOCATION] Reverse geocoding failed', e);
            await logEvent('warn', 'location_reverse_geocode_failed', { error: String(e) });
        }

        return result;
    } catch (error: any) {
        console.error('[LOCATION] ❌ Chyba při zjišťování polohy:', error.message);
        await logEvent('error', 'location_fetch_failed', { error: error?.message || String(error) });
        return null;
    }
}

/**
 * Zformátuje polohu pro AI kontext.
 */
export function formatLocationForAI(loc: UserLocation | null): string {
    if (!loc) return 'Poloha uživatele není k dispozici (oprávnění zamítnuto nebo chyba).';

    let info = `Uživatel se nachází na souřadnicích [${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}]`;
    if (loc.city) info += ` ve městě ${loc.city}`;
    if (loc.address) info += ` (přesná adresa: ${loc.address})`;

    return info;
}
