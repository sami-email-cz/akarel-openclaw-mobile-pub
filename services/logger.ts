import Constants from 'expo-constants';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_TABLE = 'logs';

function getSupabaseConfig() {
    const extra = Constants.expoConfig?.extra as any;
    const url = process.env.EXPO_PUBLIC_SUPABASE_URL || extra?.supabaseUrl || '';
    const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || extra?.supabaseAnonKey || '';
    return { url, key };
}

function isConfigured(config: { url: string; key: string }) {
    return Boolean(config.url && config.key);
}

export async function logEvent(level: LogLevel, message: string, context: Record<string, any> = {}) {
    const config = getSupabaseConfig();
    if (!isConfigured(config)) {
        // Avoid spamming warnings; only log once per session.
        if (!(global as any).__openclawLoggerWarned) {
            console.warn('[logger] Supabase URL/anon key not set; skipping remote log.');
            (global as any).__openclawLoggerWarned = true;
        }
        return;
    }

    const payload = {
        level,
        message,
        context,
        app_version: Constants.expoConfig?.version || Constants.expoConfig?.runtimeVersion || 'unknown',
        platform: Constants.platform?.ios ? 'ios' : Constants.platform?.android ? 'android' : 'unknown',
        created_at: new Date().toISOString(),
    };

    try {
        const res = await fetch(`${config.url}/rest/v1/${LOG_TABLE}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                apikey: config.key,
                Authorization: `Bearer ${config.key}`,
                Prefer: 'return=minimal',
            },
            body: JSON.stringify(payload),
        });

        if (!res.ok) {
            console.warn('[logger] Failed to send log', res.status, await res.text());
        }
    } catch (err) {
        console.warn('[logger] Error sending log', err);
    }
}
