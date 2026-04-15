import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import { formatCalendarForAI, getUpcomingEvents } from './calendar';
import { formatFinanceForAI, getMarketNews, getWatchlistData } from './finance';
import { formatHealthForAI, formatHealthHistoryForAI, getHealthHistory, getHealthSummary } from './health';
import { generateLLMResponse } from './llm';
import { logEvent } from './logger';
import { memoryService } from './memory';
import { sendLocalNotification } from './notifications';
import { runDueAgentJobs, type ScheduledJob } from './scheduler';
import { formatSearchResultsForAI, searchWeb } from './search';
import { formatWeatherForAI, getCurrentWeather } from './weather';

const BACKGROUND_FETCH_TASK = 'OPENCLAW_BACKGROUND_FETCH';

// Definice úlohy pro pozadí
TaskManager.defineTask(BACKGROUND_FETCH_TASK, async () => {
    try {
        console.log('[BACKGROUND] 🌙 Úloha na pozadí spuštěna...');

        // 1. Načíst všechna základní data
        const [healthData, history, weatherData, calendarEvents] = await Promise.all([
            getHealthSummary(),
            getHealthHistory(),
            getCurrentWeather(),
            getUpcomingEvents() // default horizont
        ]);

        const memory = memoryService.getMemories().map(m => m.content).join('\n');

        const healthInfo = formatHealthForAI(healthData);
        const historyInfo = formatHealthHistoryForAI(history);
        const weatherInfo = formatWeatherForAI(weatherData);
        const calendarInfo = formatCalendarForAI(calendarEvents);

        // 2. Kontrola času - je ráno? (6:00 - 9:00)
        const now = new Date();
        const hour = now.getHours();
        const isMorning = hour >= 6 && hour <= 9;

        // 3. Načíst finanční data (zejména ráno nebo pokud je v paměti zájem o investice)
        let financeInfo = 'Finanční data nebyla v tomto cyklu načtena.';
        if (isMorning || (memory && memory.toLowerCase().includes('investice'))) {
            try {
                const watchlistData = await getWatchlistData();
                const marketNews = await getMarketNews();
                financeInfo = `${formatFinanceForAI(watchlistData)}\n\nCelkový trh:\n${marketNews}`;
            } catch (e) {
                console.error('[BACKGROUND] ❌ Chyba při načítání financí:', e);
                await logEvent('error', 'background_finance_fetch_failed', { error: String(e) });
            }
        }

        // 4. Vyhledat obecné novinky
        let newsInfo = 'Vyhledávání novinek nebylo provedeno.';
        try {
            const searchQuery = memory
                ? `zajímavosti pro: ${memory.substring(0, 100)}`
                : 'hlavní zprávy Česko dnes';

            const searchResults = await searchWeb(searchQuery);
            newsInfo = formatSearchResultsForAI(searchResults);
        } catch (e) {
            console.error('[BACKGROUND] ❌ Chyba při vyhledávání novinek:', e);
            await logEvent('error', 'background_news_search_failed', { error: String(e) });
        }

        // 5. LLM Analýza
        const prompt = [
            {
                role: 'system',
                content: `Jsi proaktivní asistent OpenClaw. Analyzuj data (zdraví, počasí, finance, zprávy).
Vytvoř JEDNU KRÁTKOU větu (max 100 znaků) jako notifikaci.
Buď vtipný, drzý nebo informativní.

DŮLEŽITÉ: 
- Pokud je ráno (${hour}:00), zkus zahrnout rychlý postřeh k financím nebo počasí.
- Pokud je na trzích něco EXTRÉMNÍHO, začni kódem [CALL].
- Jinak dej vtipné doporučení ke zdraví.
Odpověz POUZE tou jednou větou.`,
            },
            {
                role: 'user',
                content: `PAMĚŤ: ${memory || 'Neznám.'}\nZDRAVÍ: ${healthInfo}\nKALENDÁŘ: ${calendarInfo}\nPOČASÍ: ${weatherInfo}\nFINANCE:\n${financeInfo}\nZPRÁVY:\n${newsInfo}`,
            },
        ];

        let recommendation = await generateLLMResponse(prompt);

        let title = 'OpenClaw Asistent 🤖';
        let data: Record<string, any> = {};
        if (recommendation.includes('[CALL]')) {
            title = '📞 PŘÍCHOZÍ HOVOR (OpenClaw)';
            recommendation = recommendation.replace('[CALL]', '').trim();
            data = { type: 'call', body: recommendation };
        }

        // 6. Odeslat notifikaci
        await sendLocalNotification(title, recommendation, data);

        // 7. Spustit naplánované agent tasky (cron-like fronta)
        const scheduledResults = await runDueAgentJobs(async (job: ScheduledJob, ctx) => {
            switch (job.action.type) {
                case 'health_summary': {
                    const h = await getHealthSummary();
                    return `Health: ${formatHealthForAI(h).slice(0, 240)}`;
                }
                case 'weather_brief': {
                    const w = await getCurrentWeather();
                    return w ? `Weather: ${w.temp}, ${w.condition}` : 'Weather: data nedostupná';
                }
                case 'market_watch': {
                    const watch = await getWatchlistData();
                    const news = await getMarketNews();
                    return `Market: ${formatFinanceForAI(watch).slice(0, 200)}\nNews: ${news.slice(0, 140)}`;
                }
                case 'web_search': {
                    const query = job.action.query || 'hlavní zprávy Česko dnes';
                    const r = await searchWeb(query);
                    return `Search(${query}): ${formatSearchResultsForAI(r).slice(0, 260)}`;
                }
                case 'notify':
                default:
                    return job.action.message || 'Pravidelný agent heartbeat.';
            }
        });

        for (const line of scheduledResults) {
            await sendLocalNotification('OpenClaw Scheduler 🤖', line.slice(0, 180));
        }

        console.log('[BACKGROUND] ✅ Úloha dokončena:', recommendation);
        return BackgroundFetch.BackgroundFetchResult.NewData;
    } catch (error) {
        console.error('[BACKGROUND] ❌ Chyba v úloze na pozadí:', error);
        await logEvent('error', 'background_task_failed', { error: String(error) });
        return BackgroundFetch.BackgroundFetchResult.Failed;
    }
});

export async function registerBackgroundFetchAsync() {
    try {
        const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_FETCH_TASK);
        if (isRegistered) {
            console.log('[BACKGROUND] 🔄 Úloha už existuje.');
            return;
        }

        await BackgroundFetch.registerTaskAsync(BACKGROUND_FETCH_TASK, {
            minimumInterval: 15 * 60,
            stopOnTerminate: false,
            startOnBoot: true,
        });
        console.log('[BACKGROUND] 🚀 Registrováno.');
    } catch (err: any) {
        if (err.message?.includes('Background Fetch has not been configured')) {
            console.warn('[BACKGROUND] ⚠️ Běžíte v Expo Go. Background Fetch vyžaduje Development Build (nativní Info.plist). Funkce na pozadí nebudou proaktivně spouštěny.');
        } else {
            console.error('[BACKGROUND] ❌ Chyba registrace:', err);
            await logEvent('error', 'background_register_failed', { error: err?.message || String(err) });
        }
    }
}

export async function unregisterBackgroundFetchAsync() {
    return BackgroundFetch.unregisterTaskAsync(BACKGROUND_FETCH_TASK);
}
