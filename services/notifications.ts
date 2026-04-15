import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { getLastAIRequest } from './debug';
import { callLLMAPI } from './llm-base';
import { memoryService } from './memory';

// Konfigurace chování notifikací (když je app v popředí)
Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
    }),
});

const TELOS_PROFILE = {
    mission: 'Zůstat zdravý, produktivní a mít přehled o důležitých událostech.',
    goals: ['Denní pohyb a spánek v rovnováze', 'Práce bez promeškaných schůzek a úkolů', 'Rychlé reakce na důležité zprávy a hovory'],
    preferences: 'Stručné odpovědi, čeština, emoji ano, žádné dlouhé odbočky.'
};

async function generateMovementNotificationBodies(): Promise<string[]> {
    const now = new Date().toLocaleString('cs-CZ');
    const memories = memoryService.getMemories().slice(-5).map(m => `${new Date(m.timestamp).toLocaleDateString('cs-CZ')}: ${m.content}`);
    const lastReq = await getLastAIRequest();
    const conversation = lastReq
        ? lastReq.messages.map((m) => `${m.role}: ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`).join('\n').slice(0, 1200)
        : 'Žádná předchozí konverzace k dispozici.';

    const system = 'Jsi osobní pohybový kouč, který připravuje texty notifikací. Piš česky, max 120 znaků, 1-2 emoji, žádné oslovení ani uvozovky. Stručně navrhni malou akci, žádné moralizování.';
    const userPrompt = `Potřebuji tři různá těla notifikací pro pohyb během dne. Časy: ráno, poledne, večer. Zohledni uživatelovy cíle a kontext. Vrať JSON pole se 3 řetězci (bez dalších komentářů).

Aktuální čas: ${now}
Profil TELOS:
- Mise: ${TELOS_PROFILE.mission}
- Cíle: ${TELOS_PROFILE.goals.join('; ')}
- Preference: ${TELOS_PROFILE.preferences}

Poslední konverzace (zkráceně):
${conversation}

Naposledy uložené vzpomínky:
- ${memories.join('\n- ') || 'Žádné'}

Požadavky: Buď konkrétní, krátký, optimistický, s jemným humorem. Vyhni se opakování stejných frází.}`;

    try {
        const message = await callLLMAPI([
            { role: 'system', content: system },
            { role: 'user', content: userPrompt }
        ]);

        const raw = message?.content ?? '';
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (Array.isArray(parsed)) {
            const cleaned = parsed
                .filter((v) => typeof v === 'string')
                .map((v: string) => v.trim())
                .filter((v) => v.length > 0)
                .slice(0, 3);
            if (cleaned.length === 3) return cleaned;
        }
    } catch (e) {
        console.warn('[NOTIFICATIONS] AI generation for movement tips failed', e);
    }

    return [
        'Ranní check: protáhni ramena, voda a 1k kroků. 👟',
        'Poledne: zvedni se, 10 dřepů a krátká procházka. 💪',
        'Večer: lehký stretch + pár hlubokých nádechů venku. 🌆'
    ];
}

export async function registerForPushNotificationsAsync() {
    let token;

    if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
            name: 'default',
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#FF231F7C',
        });
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
    }

    if (finalStatus !== 'granted') {
        console.log('[NOTIFICATIONS] ❌ Oprávnění k notifikacím zamítnuto.');
        return;
    }

    console.log('[NOTIFICATIONS] ✅ Oprávnění k notifikacím uděleno.');

    // Poznámka: token na fyzickém zařízení získáte přes Notifications.getExpoPushTokenAsync()
    // Pro lokální notifikace ho nepotřebujeme.
}

/**
 * Odešle okamžitou lokální notifikaci.
 */
export async function sendLocalNotification(title: string, body: string, data: any = {}) {
    await Notifications.scheduleNotificationAsync({
        content: {
            title,
            body,
            data,
            sound: true,
        },
        trigger: null, // null znamená "hned"
    });
}

/**
 * Naplánuje každodenní "simulovaný hovor" – při tapnutí se v appce otevře call overlay (data.type = "call").
 * iOS: funguje jen pokud uživatel povolil notifikace a systém dovolí trigger.
 */
export async function scheduleDailyCallNotification(
    body: string,
    hour: number = 7,
    minute: number = 0,
) {
    await Notifications.scheduleNotificationAsync({
        content: {
            title: '📞 Ranní hovor (OpenClaw)',
            body,
            data: { type: 'call', body },
            sound: true,
        },
        trigger: {
            hour,
            minute,
            repeats: true,
            // Expo Notifications uses local device time
        },
    });
}

/**
 * Naplánuje tři denní pohybové notifikace (ráno, poledne, večer).
 * Text je lehce motivační; můžeš později nahradit dynamickými daty.
 */
export async function scheduleDailyMovementNotifications(
    morningHour: number = 7,
    noonHour: number = 12,
    eveningHour: number = 19,
) {
    const bodies = await generateMovementNotificationBodies();
    const notifications = [
        { hour: morningHour, minute: 0, body: bodies[0] },
        { hour: noonHour, minute: 0, body: bodies[1] },
        { hour: eveningHour, minute: 0, body: bodies[2] },
    ];

    for (const n of notifications) {
        await Notifications.scheduleNotificationAsync({
            content: {
                title: '👟 Pohyb & zdraví',
                body: n.body,
                data: { type: 'movement-tip' },
                sound: true,
            },
            trigger: {
                hour: n.hour,
                minute: n.minute,
                repeats: true,
            },
        });
    }
}

export async function cancelMovementNotifications() {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const ids = scheduled
        .filter((n) => n.content?.data?.type === 'movement-tip')
        .map((n) => n.identifier);
    await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
}

export async function cancelScheduledNotificationsByIds(ids: string[]) {
    await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
}

export async function setAppBadge(count: number) {
    try {
        await Notifications.setBadgeCountAsync(Math.max(0, Math.floor(count)));
        return `Badge nastaven na ${Math.max(0, Math.floor(count))}.`;
    } catch (e) {
        console.warn('[NOTIFICATIONS] Nastavení badge selhalo', e);
        return 'Nepodařilo se nastavit badge.';
    }
}
