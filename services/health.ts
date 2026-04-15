// Mock data pro HealthKit (v Expo Go nelze HealthKit použít přímo)
// V produkční verzi (Custom Dev Build) se toto nahradí za react-native-health

import { getSecureItem, setSecureItem } from './storage-safe';

const HEALTH_HISTORY_KEY = 'OPENCLAW_HEALTH_HISTORY';
const MAX_DAYS = 7; // Uchovávat max 7 dní historie

export type HealthData = {
    steps: number;
    heartRate: number;
    sleepHours: number;
    activeCalories: number;
};

export type DailyHealthRecord = {
    date: string; // YYYY-MM-DD
    data: HealthData;
};

export async function getHealthSummary(): Promise<HealthData> {
    // Simulovaná data – v reálu by zde bylo volání HealthKit
    const data: HealthData = {
        steps: Math.floor(Math.random() * 8000) + 2000,
        heartRate: Math.floor(Math.random() * 30) + 60,
        sleepHours: Math.round((Math.random() * 3 + 5) * 10) / 10,
        activeCalories: Math.floor(Math.random() * 400) + 100,
    };

    // Uložit do denní historie
    await saveDailyRecord(data);

    return data;
}

async function saveDailyRecord(data: HealthData): Promise<void> {
    try {
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
        const history = await getHealthHistory();

        // Přepsat dnešní záznam (nebo přidat nový)
        const existingIndex = history.findIndex(r => r.date === today);
        if (existingIndex >= 0) {
            history[existingIndex].data = data;
        } else {
            history.push({ date: today, data });
        }

        // Udržet max 7 dní
        const trimmed = history.slice(-MAX_DAYS);

        await setSecureItem(HEALTH_HISTORY_KEY, JSON.stringify(trimmed));
        console.log('[HEALTH] 💾 Denní záznam uložen pro:', today);
    } catch (e: any) {
        console.error('[HEALTH] ❌ Chyba ukládání historie:', e.message);
    }
}

export async function getHealthHistory(): Promise<DailyHealthRecord[]> {
    try {
        const raw = await getSecureItem(HEALTH_HISTORY_KEY);
        if (raw) {
            return JSON.parse(raw) as DailyHealthRecord[];
        }
    } catch (e: any) {
        console.error('[HEALTH] ❌ Chyba čtení historie:', e.message);
    }
    return [];
}

export function formatHealthForAI(data: HealthData): string {
    return `Dnešní zdravotní data uživatele: ${data.steps} kroků, tepová frekvence ${data.heartRate} BPM, ${data.sleepHours}h spánku, ${data.activeCalories} kcal spáleno.`;
}

export function formatHealthHistoryForAI(history: DailyHealthRecord[]): string {
    if (history.length === 0) {
        return 'Žádná historická zdravotní data nejsou k dispozici.';
    }

    const lines = history.map(r => {
        const d = r.data;
        return `  ${r.date}: ${d.steps} kroků, ${d.heartRate} BPM, ${d.sleepHours}h spánku, ${d.activeCalories} kcal`;
    });

    // Výpočet průměrů
    const avg = {
        steps: Math.round(history.reduce((s, r) => s + r.data.steps, 0) / history.length),
        heartRate: Math.round(history.reduce((s, r) => s + r.data.heartRate, 0) / history.length),
        sleepHours: Math.round((history.reduce((s, r) => s + r.data.sleepHours, 0) / history.length) * 10) / 10,
        calories: Math.round(history.reduce((s, r) => s + r.data.activeCalories, 0) / history.length),
    };

    return [
        `Zdravotní historie (posledních ${history.length} dní):`,
        ...lines,
        `  Průměry: ${avg.steps} kroků/den, ${avg.heartRate} BPM, ${avg.sleepHours}h spánku, ${avg.calories} kcal/den`,
    ].join('\n');
}
