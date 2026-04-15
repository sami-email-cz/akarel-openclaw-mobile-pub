import { Linking, Alert } from 'react-native';

/**
 * Služba pro odesílání iMessage/SMS pomocí Deep Links.
 */

/**
 * Otevře aplikaci Zprávy s předvyplněným příjemcem a textem.
 */
export async function sendIMessage(phoneNumber: string, message: string): Promise<void> {
    const encodedMessage = encodeURIComponent(message);
    const url = `sms:${phoneNumber}&body=${encodedMessage}`;

    try {
        const canOpen = await Linking.canOpenURL(url);
        if (canOpen) {
            await Linking.openURL(url);
        } else {
            // Alternativní formát pro starší verze/Android kompatibilitu v rámci iOS
            await Linking.openURL(`sms:${phoneNumber}?body=${encodedMessage}`);
        }
    } catch (e) {
        Alert.alert('Chyba', 'Nepodařilo se otevřít aplikaci Zprávy.');
    }
}
