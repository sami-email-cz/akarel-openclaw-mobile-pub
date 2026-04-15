import { Alert, Linking } from 'react-native';

/**
 * Otevře WhatsApp s předvyplněnou zprávou pro dané telefonní číslo.
 * Na iOS nelze zprávu odeslat automaticky – uživatel musí sám stisknout "Odeslat".
 */
export async function sendWhatsAppMessage(phoneNumber: string, message: string): Promise<void> {
    const encodedMessage = encodeURIComponent(message);
    const appUrl = `whatsapp://send?phone=${phoneNumber}&text=${encodedMessage}`;
    const webUrl = `https://wa.me/${phoneNumber}?text=${encodedMessage}`; // web fallback

    const canOpenApp = await Linking.canOpenURL(appUrl);
    if (canOpenApp) {
        await Linking.openURL(appUrl);
        return;
    }

    try {
        await Linking.openURL(webUrl);
    } catch (err) {
        Alert.alert(
            'WhatsApp není dostupný',
            'Ujistěte se, že máte na svém zařízení nainstalovaný WhatsApp nebo použijte WhatsApp Web.',
        );
    }
}

/**
 * Otevře WhatsApp chat pro dané číslo, aby mohl uživatel začít hovor.
 * Přímé zahájení hovoru (bypass call button) není na iOS přes deep link běžně povoleno.
 */
export async function callWhatsApp(phoneNumber: string): Promise<void> {
    const appUrl = `whatsapp://send?phone=${phoneNumber}`;
    const webUrl = `https://wa.me/${phoneNumber}`; // web fallback

    const canOpenApp = await Linking.canOpenURL(appUrl);
    if (canOpenApp) {
        await Linking.openURL(appUrl);
        return;
    }

    try {
        await Linking.openURL(webUrl);
    } catch (err) {
        Alert.alert('Chyba', 'WhatsApp se nepodařilo otevřít ani přes web.');
    }
}

/**
 * Otevře nativní dialer s předvyplněným číslem. Uživateli se zobrazí systémový dialog, hovor se nevytočí automaticky.
 */
export async function openPhoneDialer(phoneNumber: string): Promise<void> {
    const url = `tel:${phoneNumber}`;

    const canOpen = await Linking.canOpenURL(url);
    if (canOpen) {
        await Linking.openURL(url);
    } else {
        Alert.alert('Chyba', 'Telefonní aplikaci nelze otevřít.');
    }
}

/**
 * Otevře nativní SMS/iMessage composer s číslem a volitelným textem. Odeslání provede uživatel ručně.
 */
export async function openSMSComposer(phoneNumber: string, body?: string): Promise<void> {
    const encodedBody = body ? `&body=${encodeURIComponent(body)}` : '';
    const url = `sms:${phoneNumber}${encodedBody}`;

    const canOpen = await Linking.canOpenURL(url);
    if (canOpen) {
        await Linking.openURL(url);
    } else {
        Alert.alert('Chyba', 'Zprávu nelze předvyplnit, aplikace SMS/iMessage není dostupná.');
    }
}
