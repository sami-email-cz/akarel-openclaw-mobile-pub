import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export async function setSecureItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(key, value);
        }
        return;
    }

    try {
        await SecureStore.setItemAsync(key, value);
    } catch (e) {
        console.warn(`[Storage] Failed to set ${key} in SecureStore`, e);
        // Fallback for non-supported native environments (e.g. if module missing)
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(key, value);
            }
        } catch { }
    }
}

export async function getSecureItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    }

    try {
        return await SecureStore.getItemAsync(key);
    } catch (e) {
        console.warn(`[Storage] Failed to get ${key} from SecureStore`, e);
        // Fallback
        try {
            return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
        } catch {
            return null;
        }
    }
}
