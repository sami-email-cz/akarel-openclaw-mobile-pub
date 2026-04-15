import { Linking, Alert } from 'react-native';

/**
 * Služba pro ovládání Spotify pomocí Deep Links.
 */

/**
 * Vyhledá skladbu/interpreta na Spotify.
 */
export async function searchSpotify(query: string): Promise<void> {
    const encoded = encodeURIComponent(query);
    const url = `spotify:search:${encoded}`;

    try {
        const canOpen = await Linking.canOpenURL(url);
        if (canOpen) {
            await Linking.openURL(url);
        } else {
            // Zkusíme otevřít webovou verzi, pokud není appka
            await Linking.openURL(`https://open.spotify.com/search/${encoded}`);
        }
    } catch (e) {
        Alert.alert('Chyba', 'Nepodařil se otevřít Spotify.');
    }
}

/**
 * Spustí přehrávání (pokud je podporováno systémem/appkou).
 * Většinou otevře poslední hranou věc nebo konkrétní URI.
 */
export async function playSpotify(spotifyUri?: string): Promise<void> {
    const url = spotifyUri || 'spotify:track:'; // Bez ID otevírá appku
    try {
        await Linking.openURL(url);
    } catch (e) {
        Alert.alert('Chyba', 'Nepodařil se spustit Spotify.');
    }
}
