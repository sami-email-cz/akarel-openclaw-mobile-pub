import { getWatchlistData } from './finance';
import { sendLocalNotification } from './notifications';
import { getCurrentWeather } from './weather';
import { callWhatsApp } from './whatsapp';

export type DemoStep = {
    message: string;
    delay: number;
    action?: () => Promise<void> | void;
};

export async function getDemoScenario(): Promise<DemoStep[]> {
    // Načteme reálná data pro demo, aby bylo "živé"
    const weather = await getCurrentWeather();
    const finance = await getWatchlistData();

    const weatherMsg = weather
        ? `3️⃣ POČASÍ & SVĚT: Právě teď je v ${weather.location} ${weather.condition} a ${weather.temp}. Dokážu ti najít počasí kdekoli na světě! 🌤️🌐`
        : "3️⃣ POČASÍ & SVĚT: Znám aktuální počasí kdekoli na světě a dokážu vyhledat nejnovější zprávy na webu. 🌤️🌐";

    const financeMsg = finance.length > 0
        ? `4️⃣ FINANCE & TRHY: Sleduji tvůj watchlist. Například ${finance[0].symbol} má aktuální novinky: "${finance[0].news.substring(0, 50)}...". 📈💰`
        : "4️⃣ FINANCE & TRHY: Sleduji tvůj investiční watchlist. Ráno ti podám report o stavu indexů a zajímavých příležitostech. 📈💰";

    return [
        {
            message: "Jasně! Předvedu ti, co všechno OpenClaw asistent dokáže. Připrav se na rychlou jízdu! 🚀",
            delay: 2000,
        },
        {
            message: "1️⃣ ZRAVÍ & POHYB: Mám přístup k tvým datům z Apple Health. Vidím tvé kroky, tep i spánek. Analyzuji trendy a motivuji tě k lepším výkonům! 🏃‍♂️💨",
            delay: 4000,
        },
        {
            message: "2️⃣ KALENDÁŘ & PŘIPOMÍNKY: Stačí říct a naplánuji ti schůzku nebo připomenu důležitý úkol. Vše se synchronizuje přímo s iOS aplikacemi. 📅⏰",
            delay: 4000,
        },
        {
            message: weatherMsg,
            delay: 4000,
            action: async () => {
                if (weather) {
                    await sendLocalNotification("Aktuální počasí", `V ${weather.location} je ${weather.temp} a ${weather.condition}.`);
                }
            }
        },
        {
            message: financeMsg,
            delay: 4000,
        },
        {
            message: "5️⃣ KOMUNIKACE: Umím otevřít WhatsApp, poslat iMessage nebo rovnou zavolat. Teď ti zkusím poslat iMessage s informací o počasí! 📱📞",
            delay: 6000,
            action: async () => {
            }
        },
        {
            message: "A co víc? Můžu ti taky vytočit hovor přes WhatsApp, pokud potřebuješ něco vyřídit hned! 📞",
            delay: 4000,
            action: async () => {
                console.log('[DEMO] Simulace WhatsApp volání');
                await callWhatsApp("123456789");
                await sendLocalNotification("Asistent OpenClaw", "Zahajuji hovor na WhatsApp... 📞");
            }
        },
        {
            message: "Ale teď se podrž. Představ si, že se děje něco opravdu urgentního a já ti potřebuji zavolat přímo. 🚨",
            delay: 4000,
        },
        {
            message: "TRIGGER_CALL",
            delay: 0,
        },
        {
            message: "A co kdybych ti takhle zavolal každé ráno? Udělám ti krátký briefing o tom, jaký byl včerejšek a co tě čeká dnes. ☕️🌅",
            delay: 4000,
        },
        {
            message: "MORNING_BRIEF",
            delay: 0,
        },
        {
            message: "A to nejlepší? Vše se ukládá do mé dlouhodobé paměti, takže tě s každou konverzací znám lépe. A na pozadí ti posílám vtipné notifikace! 😉",
            delay: 4000,
            action: async () => {
                await sendLocalNotification("OpenClaw Demo", "Takhle vypadá notifikace na pozadí! 🧠✨");
            }
        },
        {
            message: "Demo u konce! Co vyzkoušíme jako první? Zeptej se mě na cokoliv. 🤖✨",
            delay: 0,
        }
    ];
}
