# Dostupné nástroje (agent)

| Nástroj | Popis | Oprávnění / poznámky |
| --- | --- | --- |
| get_health_data | Získá kroky/kalorie/spánek (HealthKit). | iOS: HealthKit permission (read); na simulátoru data nejsou. |
| get_calendar_events | Nadcházející události kalendáře. | Přístup ke kalendáři. |
| get_weather_info | Počasí (interní API, využívá polohu pokud chybí město). | Poloha volitelně. |
| set_brightness | Nastaví jas 0.0–1.0. | Permission pro brightness (Expo vyžádá), nefunguje v Expo Go. |
| trigger_haptic | Haptická odezva. | Bez oprávnění, jen fyzické zařízení. |
| get_current_location | Aktuální GPS + reverse geocode. | Location foreground permission. |
| send_local_notification | Okamžitá lokální notifikace. | Notification permission; iOS musí mít povoleno. |
| share_text | Otevře nativní share sheet. | Bez zvláštních oprávnění. |
| set_app_badge | Nastaví badge na ikoně appky. | Notification permission; na Androidu channel s badgem. |

## Jak povolit oprávnění
- Notifikace: zavolejte `registerForPushNotificationsAsync()` (už je v appce) a potvrďte dialog na zařízení.
- Poloha: první volání `get_current_location` vyžádá foreground permission.
- HealthKit: při prvním použití `get_health_data` musí uživatel povolit přístup v iOS dialogu.
- Jas/haptics/badge: haptics fungují jen na zařízení; jas nemusí fungovat v Expo Go; badge vyžaduje notifikační práva.

## Poznámka pro AI agenta
- Názvy funkcí musí přesně odpovídat `TOOL_DEFINITIONS` v `services/tools.ts`.
- Argumenty: `set_brightness.level` (0–1), `trigger_haptic.type` ('success'|'warning'|'error'), `send_local_notification.title/body`, `share_text.text`, `set_app_badge.count` (int >=0).
