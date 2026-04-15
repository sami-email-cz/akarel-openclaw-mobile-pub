import { getSecureItem, setSecureItem } from './storage-safe';

const LAST_AI_REQUEST_KEY = 'OPENCLAW_LAST_AI_REQUEST';

export type LastAIMessage = { role: string; content: any };
export type LastAIRequest = {
    timestamp: number;
    messages: LastAIMessage[];
};

export async function saveLastAIRequest(messages: LastAIMessage[]) {
    try {
        const trimmed = messages.slice(-8); // keep last few messages to avoid bloat
        await setSecureItem(LAST_AI_REQUEST_KEY, JSON.stringify({ timestamp: Date.now(), messages: trimmed }));
    } catch (e) {
        console.warn('[DEBUG] Failed to save last AI request', e);
    }
}

export async function getLastAIRequest(): Promise<LastAIRequest | null> {
    try {
        const data = await getSecureItem(LAST_AI_REQUEST_KEY);
        if (!data) return null;
        return JSON.parse(data) as LastAIRequest;
    } catch (e) {
        console.warn('[DEBUG] Failed to load last AI request', e);
        return null;
    }
}
