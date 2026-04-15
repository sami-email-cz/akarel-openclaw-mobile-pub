import { logEvent } from './logger';
import { searchWeb } from './search';
import { getSettings } from './settings';

export type StockInfo = {
    symbol: string;
    price: string;
    change: string;
    news: string;
};

/**
 * Získá aktuální data pro watchlist uživatele.
 * Využívá webové vyhledávání (Tavily) pro získání čerstvých informací.
 */
export async function getWatchlistData(): Promise<StockInfo[]> {
    const settings = await getSettings();
    const watchlist = settings.watchlist.split(',').map(s => s.trim()).filter(s => s.length > 0);

    if (watchlist.length === 0) {
        return [];
    }

    console.log('[FINANCE] 📈 Načítám data pro watchlist:', watchlist.join(', '));

    const results: StockInfo[] = [];

    // Pro každý symbol zkusíme najít aktuální cenu a novinky
    for (const symbol of watchlist) {
        try {
            const searchQuery = `current price and latest news for ${symbol} stock market`;
            const searchResults = await searchWeb(searchQuery);

            if (searchResults.length > 0) {
                // První výsledek obvykle obsahuje cenu
                const topResult = searchResults[0];
                results.push({
                    symbol: symbol,
                    price: 'Načteno z webu', // Skutečná cena bude analyzována LLM z obsahu
                    change: 'N/A',
                    news: topResult.content.substring(0, 200),
                });
            }
        } catch (e) {
            console.error(`[FINANCE] ❌ Chyba u symbolu ${symbol}:`, e);
            await logEvent('error', 'finance_watchlist_symbol_failed', { symbol, error: String(e) });
        }
    }

    return results;
}

/**
 * Zformátuje finanční data pro LLM analýzu.
 */
export function formatFinanceForAI(data: StockInfo[]): string {
    if (data.length === 0) {
        return 'Žádná data v watchlistu.';
    }

    return 'Finanční watchlist (aktuální data z webu):\n' + data.map(d =>
        `- ${d.symbol}: ${d.news}`
    ).join('\n');
}

/**
 * Získá obecné investiční novinky a stav trhu.
 */
export async function getMarketNews(): Promise<string> {
    try {
        const query = 'major market indexes S&P 500 Dow Jones Nasdaq status today and top investment news';
        const searchResults = await searchWeb(query);

        return searchResults.map(r => `• ${r.title}: ${r.content.substring(0, 200)}...`).join('\n\n');
    } catch (e) {
        console.error('[FINANCE] ❌ Chyba při načítání tržních novinek:', e);
        await logEvent('error', 'finance_market_news_failed', { error: String(e) });
        return 'Nepodařilo se načíst tržní novinky.';
    }
}
