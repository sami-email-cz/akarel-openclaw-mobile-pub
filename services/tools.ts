import { formatCalendarForAI, getUpcomingEvents } from './calendar';
import * as DeviceControl from './device-control';
import { formatHealthForAI, getHealthSummary } from './health';
import { formatLocationForAI, getCurrentLocation } from './location';
import { sendLocalNotification, setAppBadge } from './notifications';
import { cancelAgentJob, listAgentJobs, scheduleAgentJob, type ScheduleInterval, type ScheduledActionType } from './scheduler';
import { formatProductsForAI, formatSearchResultsForAI, searchProducts, searchWeb } from './search';
import { getSettings, type ExecutionMode } from './settings';
import { getCurrentWeather } from './weather';

export const TOOL_DEFINITIONS = [
    {
        type: 'function',
        function: {
            name: 'get_health_data',
            description: 'Získá aktuální data o zdraví uživatele (kroky, kalorie, spánek).',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: 'get_calendar_events',
            description: 'Získá nadcházející události z kalendáře uživatele.',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: 'get_weather_info',
            description: 'Získá aktuální počasí.',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: 'set_brightness',
            description: 'Nastaví jas displeje (0.0 až 1.0).',
            parameters: {
                type: 'object',
                properties: {
                    level: { type: 'number', description: 'Úroveň jasu od 0.0 do 1.0' }
                },
                required: ['level']
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'trigger_haptic',
            description: 'Vyvolá haptickou odezvu (vibraci).',
            parameters: {
                type: 'object',
                properties: {
                    type: { type: 'string', enum: ['success', 'warning', 'error'] }
                }
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'get_current_location',
            description: 'Získá aktuální GPS polohu a adresu uživatele (vyžaduje povolení polohy v nastavení zařízení).',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: 'open_app_settings',
            description: 'Otevře systémové Nastavení pro tuto aplikaci (uživatel si může povolit notifikace, polohu apod.).',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: 'send_local_notification',
            description: 'Odešle okamžitou lokální notifikaci na zařízení (vyžaduje povolené notifikace v nastavení zařízení).',
            parameters: {
                type: 'object',
                properties: {
                    title: { type: 'string' },
                    body: { type: 'string' },
                },
                required: ['title', 'body'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'share_text',
            description: 'Otevře nativní share sheet se zadaným textem.',
            parameters: {
                type: 'object',
                properties: {
                    text: { type: 'string' },
                },
                required: ['text'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'set_app_badge',
            description: 'Nastaví číslo badge na ikoně aplikace.',
            parameters: {
                type: 'object',
                properties: {
                    count: { type: 'number', description: 'Nezáporné celé číslo.' },
                },
                required: ['count'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'search_products',
            description: 'Najde produkty (např. kosik.cz) a vrátí přehled s cenami, odkazy a náhledy. Vyžaduje Tavily searchApiKey v nastavení.',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: 'Co hledat (produkt, kategorie).' },
                    domains: { type: 'array', items: { type: 'string' }, description: 'Preferované domény, např. kosik.cz, rohlik.cz.' },
                },
                required: ['query'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'search_web',
            description: 'Obecné webové vyhledávání s fallbackem na Google (SerpAPI). Vyžaduje Tavily searchApiKey nebo Google klíč v nastavení.',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: 'Dotaz k vyhledání.' },
                },
                required: ['query'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'schedule_agent_task',
            description: 'Naplánuje opakovaný agent task (cron-like interval). Task drží vlastní kontext agenta a může mít spolupracující agenty.',
            parameters: {
                type: 'object',
                properties: {
                    title: { type: 'string', description: 'Lidský název úlohy.' },
                    agentId: { type: 'string', description: 'ID agenta, např. planner, analyst, scout.' },
                    collaborators: { type: 'array', items: { type: 'string' }, description: 'Volitelní spolupracující agenti.' },
                    interval: { type: 'string', enum: ['15m', '30m', '1h', '3h', '6h', '12h', '24h'] },
                    actionType: { type: 'string', enum: ['health_summary', 'weather_brief', 'market_watch', 'web_search', 'notify'] },
                    query: { type: 'string', description: 'Dotaz pro actionType=web_search.' },
                    message: { type: 'string', description: 'Text pro actionType=notify.' },
                    context: { type: 'string', description: 'Výchozí kontext agenta.' },
                    startAt: { type: 'string', description: 'Volitelný ISO čas prvního spuštění.' },
                },
                required: ['title', 'agentId', 'interval', 'actionType'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'list_agent_tasks',
            description: 'Vrátí přehled naplánovaných agent tasků včetně dalších spuštění.',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: 'cancel_agent_task',
            description: 'Zruší naplánovaný task podle jobId.',
            parameters: {
                type: 'object',
                properties: {
                    jobId: { type: 'string' },
                },
                required: ['jobId'],
            },
        },
    },
];

export async function executeTool(name: string, args: any): Promise<string> {
    console.log(`[Tools] Provádím nástroj: ${name}`, args);

    const settings = await getSettings();
    const mode: ExecutionMode = settings.executionMode || 'hybrid';

    const needsBackend = ['search_products', 'search_web'];
    if (mode === 'local_only' && needsBackend.includes(name)) {
        return 'Tento nástroj vyžaduje backend (search/scrape). Přepni mód na hybrid/cloud v nastavení.';
    }

    switch (name) {
        case 'get_health_data':
            const health = await getHealthSummary();
            return formatHealthForAI(health);

        case 'get_calendar_events':
            const events = await getUpcomingEvents();
            return formatCalendarForAI(events);

        case 'get_weather_info':
            const weather = await getCurrentWeather();
            if (!weather) return "Nepodařilo se načíst počasí.";
            return `Aktuální počasí: ${weather.temp}, ${weather.condition}.`;

        case 'set_brightness':
            return await DeviceControl.setBrightness(args.level);

        case 'trigger_haptic':
            return await DeviceControl.triggerHaptic(args.type);

        case 'get_current_location':
            const loc = await getCurrentLocation();
            return formatLocationForAI(loc);

        case 'open_app_settings':
            return await DeviceControl.openAppSettings();

        case 'send_local_notification':
            await sendLocalNotification(args.title, args.body);
            return 'Notifikace odeslána.';

        case 'share_text':
            return await DeviceControl.shareText(args.text);

        case 'set_app_badge':
            return await setAppBadge(args.count);

        case 'search_products':
            const products = await searchProducts(args.query, args.domains);
            return formatProductsForAI(products);

        case 'search_web':
            const webResults = await searchWeb(args.query);
            return formatSearchResultsForAI(webResults);

        case 'schedule_agent_task':
            const job = await scheduleAgentJob({
                title: args.title,
                agentId: args.agentId,
                collaborators: args.collaborators,
                interval: args.interval as ScheduleInterval,
                action: {
                    type: args.actionType as ScheduledActionType,
                    query: args.query,
                    message: args.message,
                },
                context: args.context,
                startAt: args.startAt,
            });
            return `Naplánováno ✅\nID: ${job.id}\nAgent: ${job.agentId}\nInterval: ${job.interval}\nDalší běh: ${new Date(job.nextRunAt).toLocaleString('cs-CZ')}`;

        case 'list_agent_tasks':
            const jobs = await listAgentJobs();
            if (!jobs.length) return 'Žádné naplánované tasky.';
            return jobs
                .map(j => `${j.id} | ${j.agentId} | ${j.title} | ${j.interval} | next: ${new Date(j.nextRunAt).toLocaleString('cs-CZ')} | runs: ${j.runCount}`)
                .join('\n');

        case 'cancel_agent_task':
            const removed = await cancelAgentJob(args.jobId);
            return removed ? `Task ${args.jobId} byl zrušen.` : `Task ${args.jobId} nebyl nalezen.`;

        default:
            throw new Error(`Neznámý nástroj: ${name}`);
    }
}
