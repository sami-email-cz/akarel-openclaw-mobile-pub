import { logEvent } from './logger';
import { getSettings } from './settings';

export type SearchResult = {
    title: string;
    url: string;
    content: string;
    score: number;
    images?: string[];
    videos?: string[];
};

export type ProductSearchResult = SearchResult & {
    price?: number;
    currency?: string;
    image?: string;
    video?: string;
    source?: string;
};

const PRICE_REGEX = /(\d{1,3}(?:[\s,.]\d{3})*(?:[.,]\d{1,2})?)\s?(Kč|CZK|€)/i;

/**
 * Prohledá web pomocí Tavily API.
 * @param query Vyhledávací dotaz
 */
export async function searchWeb(query: string): Promise<SearchResult[]> {
    const settings = await getSettings();

    // Prefer Tavily, fallback na Google (SerpAPI), pokud není klíč nebo Tavily selže/prázdné.
    if (settings.searchApiKey) {
        try {
            console.log('[SEARCH] 🔍 Vyhledávám na webu (Tavily):', query);

            const response = await fetch('https://api.tavily.com/search', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    api_key: settings.searchApiKey,
                    query: query,
                    search_depth: 'advanced',
                    include_answer: false,
                    max_results: 5,
                }),
            });

            if (response.ok) {
                const data = await response.json();
                const results = (data.results || []) as SearchResult[];
                if (results.length > 0) return results;
            } else {
                const err = await response.text();
                console.error('[SEARCH] ❌ Chyba Tavily API:', response.status, err);
                await logEvent('search_error', { provider: 'tavily', status: response.status, body: err, query });
            }
        } catch (e: any) {
            console.error('[SEARCH] ❌ Chyba vyhledávání (Tavily):', e.message);
            await logEvent('search_error', { provider: 'tavily', error: e?.message, query });
        }
    } else {
        console.warn('[SEARCH] ⚠️ Chybí Tavily API klíč v nastavení, zkusím Google fallback.');
    }

    const googleResults = await searchGoogle(query);
    return googleResults;
}

async function searchGoogle(query: string): Promise<SearchResult[]> {
    const settings = await getSettings();
    if (!settings.googleSearchApiKey) {
        console.warn('[SEARCH] ⚠️ Chybí Google/SerpAPI klíč, nelze použít fallback.');
        return [];
    }

    try {
        console.log('[SEARCH] 🔍 Vyhledávám na Google (SerpAPI):', query);
        const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(query)}&hl=cs&num=8&api_key=${settings.googleSearchApiKey}`;
        const response = await fetch(url);
        if (!response.ok) {
            const err = await response.text();
            console.error('[SEARCH] ❌ Chyba SerpAPI:', response.status, err);
            await logEvent('search_error', { provider: 'serpapi', status: response.status, body: err, query });
            return [];
        }

        const data = await response.json();
        const organic = Array.isArray(data.organic_results) ? data.organic_results : [];

        return organic.map((item: any, idx: number) => ({
            title: item.title,
            url: item.link,
            content: item.snippet || item.rich_snippet || '',
            score: item.position ? 1 / (item.position + 1) : 1 / (idx + 1),
            images: Array.isArray(item.images_results)
                ? item.images_results.map((img: any) => img.thumbnail).filter(Boolean)
                : undefined,
            videos: Array.isArray(item.videos_results)
                ? item.videos_results.map((v: any) => v.thumbnail).filter(Boolean)
                : undefined,
        } as SearchResult));
    } catch (e: any) {
        console.error('[SEARCH] ❌ Chyba vyhledávání (Google fallback):', e.message);
        await logEvent('search_error', { provider: 'serpapi', error: e?.message, query });
        return [];
    }
}

function extractPrice(text: string): { price: number; currency: string } | null {
    const match = PRICE_REGEX.exec(text || '');
    if (!match) return null;

    const raw = match[1].replace(/\s/g, '').replace(',', '.');
    const price = parseFloat(raw);
    if (Number.isNaN(price)) return null;
    return { price, currency: match[2].toUpperCase() };
}

/**
 * Vyhledá produkty se zaměřením na nákupní domény (např. kosik.cz) a pokusí se vytáhnout ceny a náhledy.
 */
export async function searchProducts(query: string, preferredDomains: string[] = ['kosik.cz', 'rohlik.cz', 'alza.cz', 'mall.cz']): Promise<ProductSearchResult[]> {
    const settings = await getSettings();

    if (!settings.searchApiKey) {
        console.warn('[SEARCH] ⚠️ Chybí Tavily API klíč v nastavení.');
        return [];
    }

    try {
        console.log('[SEARCH] 🛒 Vyhledávám produkty:', query, 'preferované domény:', preferredDomains);

        const response = await fetch('https://api.tavily.com/search', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                api_key: settings.searchApiKey,
                query,
                search_depth: 'advanced',
                include_answer: false,
                max_results: 8,
                include_domains: preferredDomains,
                include_images: true,
            }),
        });

        if (!response.ok) {
            const err = await response.text();
            console.error('[SEARCH] ❌ Chyba Tavily API (products):', response.status, err);
            await logEvent('search_error', { provider: 'tavily', status: response.status, body: err, query, type: 'products' });
            return [];
        }

        const data = await response.json();
        const rawResults: SearchResult[] = (data.results || []);

        return rawResults.map((r) => {
            const priceInfo = extractPrice(r.content || '');
            return {
                ...r,
                source: new URL(r.url).hostname,
                price: priceInfo?.price,
                currency: priceInfo?.currency,
                image: Array.isArray(r.images) ? r.images[0] : undefined,
                video: Array.isArray((r as any).videos) ? (r as any).videos[0] : undefined,
            } as ProductSearchResult;
        });
    } catch (e: any) {
        console.error('[SEARCH] ❌ Chyba vyhledávání produktů:', e.message);
        await logEvent('search_error', { provider: 'tavily', error: e?.message, query, type: 'products' });
        return [];
    }
}

export function formatProductsForAI(results: ProductSearchResult[]): string {
    if (!results || results.length === 0) return 'Nebyly nalezeny žádné produkty.';

    const sorted = [...results].sort((a, b) => {
        if (a.price != null && b.price != null) return a.price - b.price;
        if (a.price != null) return -1;
        if (b.price != null) return 1;
        return b.score - a.score;
    });

    return sorted.map((r, i) => {
        const price = r.price != null ? `${r.price.toFixed(2)} ${r.currency || 'Kč'}` : 'cena nenalezena';
        const media = r.image ? `Obrázek: ${r.image}` : r.video ? `Video: ${r.video}` : '';
        return `[#${i + 1}] ${r.title} (${r.source || 'zdroj neznámý'})\n${price}\nURL: ${r.url}\nShrnutí: ${r.content.substring(0, 220)}...${media ? `\n${media}` : ''}`;
    }).join('\n\n');
}

/**
 * Zformátuje výsledky vyhledávání pro LLM.
 */
export function formatSearchResultsForAI(results: SearchResult[]): string {
    if (results.length === 0) {
        return 'Nebyly nalezeny žádné aktuální zprávy.';
    }

    return results.map((r, i) => (
        `[${i + 1}] ${r.title}\nURL: ${r.url}\nObsah: ${r.content.substring(0, 300)}...`
    )).join('\n\n');
}
