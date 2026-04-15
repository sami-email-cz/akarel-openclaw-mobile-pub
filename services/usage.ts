import { logEvent } from './logger';
import { getSecureItem, setSecureItem } from './storage-safe';

const USAGE_STATS_KEY = 'OPENCLAW_USAGE_STATS';

export type DayUsage = {
    date: string; // YYYY-MM-DD
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
};

/**
 * Zaznamená využití tokenů pro dnešní den.
 */
export async function recordUsage(inputTokens: number, outputTokens: number): Promise<void> {
    try {
        const inTokens = Number(inputTokens) || 0;
        const outTokens = Number(outputTokens) || 0;

        const date = new Date().toISOString().split('T')[0];
        const stats = await getAllUsage();

        const todayIndex = stats.findIndex(s => s && s.date === date);
        if (todayIndex > -1) {
            stats[todayIndex].inputTokens = (stats[todayIndex].inputTokens || 0) + inTokens;
            stats[todayIndex].outputTokens = (stats[todayIndex].outputTokens || 0) + outTokens;
            stats[todayIndex].totalTokens = (stats[todayIndex].totalTokens || 0) + inTokens + outTokens;
        } else {
            stats.push({
                date,
                inputTokens: inTokens,
                outputTokens: outTokens,
                totalTokens: inTokens + outTokens
            });
        }

        // Uložíme pouze posledních 30 dní, odfiltrujeme neplatné záznamy
        const validStats = stats.filter(s => s && s.date);
        const sortedStats = validStats.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);

        await setSecureItem(USAGE_STATS_KEY, JSON.stringify(sortedStats));
        console.log('[USAGE] ✅ Statistiky uloženy.');
    } catch (err) {
        console.error('[USAGE] ❌ Chyba při ukládání statistik:', err);
        await logEvent('error', 'usage_save_failed', { error: String(err) });
    }
}

/**
 * Získá historii využití tokenů.
 */
export async function getAllUsage(): Promise<DayUsage[]> {
    try {
        const data = await getSecureItem(USAGE_STATS_KEY);
        if (!data) return [];

        const parsed = JSON.parse(data);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        console.warn('[USAGE] ⚠️ Nepodařilo se načíst statistiky:', e);
        await logEvent('warn', 'usage_load_failed', { error: String(e) });
        return [];
    }
}

/**
 * Spočítá odhadované náklady.
 * $0.15 / 1M input, $0.60 / 1M output
 */
export function estimateCost(usage: DayUsage | undefined): string {
    if (!usage) return "$0.0000";

    const inTokens = usage.inputTokens || 0;
    const outTokens = usage.outputTokens || 0;
    const inputCost = (inTokens / 1_000_000) * 0.15;
    const outputCost = (outTokens / 1_000_000) * 0.60;
    const total = inputCost + outputCost;
    return total < 0.0001 ? "< $0.0001" : `$${total.toFixed(4)}`;
}
