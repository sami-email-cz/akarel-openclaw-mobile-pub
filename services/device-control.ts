import * as Brightness from 'expo-brightness';
import * as Haptics from 'expo-haptics';
import { Linking, Share } from 'react-native';

export async function setBrightness(level: number) {
    try {
        const { status } = await Brightness.requestPermissionsAsync();
        if (status === 'granted') {
            await Brightness.setBrightnessAsync(Math.max(0, Math.min(1, level)));
            return `Jas nastaven na ${Math.round(level * 100)}%.`;
        }
        return "Chybí oprávnění pro změnu jasu.";
    } catch (e) {
        console.warn('[DeviceControl] Brightness not supported in this environment', e);
        return "Změna jasu není v tomto prostředí (Expo Go) podporována.";
    }
}

export async function triggerHaptic(type: 'success' | 'warning' | 'error' = 'success') {
    switch (type) {
        case 'success': await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); break;
        case 'warning': await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); break;
        case 'error': await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); break;
    }
    return "Haptická odezva aktivována.";
}

export async function shareText(text: string) {
    try {
        await Share.share({ message: text });
        return "Sdílení otevřeno.";
    } catch (e) {
        return `Sdílení selhalo: ${e}`;
    }
}

export async function openAppSettings() {
    try {
        const url = 'app-settings:';
        const can = await Linking.canOpenURL(url);
        if (!can) return 'Nelze otevřít Nastavení. Otevřete ručně: Nastavení > OpenClaw.';
        await Linking.openURL(url);
        return 'Otevírám Nastavení systému pro tuto aplikaci.';
    } catch (e) {
        return `Nelze otevřít Nastavení: ${e}`;
    }
}
