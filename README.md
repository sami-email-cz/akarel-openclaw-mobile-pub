# OpenClaw Mobile – stav vývoje (březen 2026) 👋

Mobilní AI asistent v češtině se třemi záložkami: **Asistent** (chat/hlas + vizuální vstupy), **Mozek** (uložené konverzace a paměť) a **Nastavení** (modely, klíče, STT/TTS, watchlist, Gmail, notifikace). Postaveno na Expo Routeru.

## Rychlé spuštění

1) `npm install`
2) Spuštění dev serveru:
   - Pokud máš nainstalovaný **Expo Dev Client** (doporučeno): `npx expo start --dev-client`
   - Pokud zkoušíš jen UI v **Expo Go**: `npx expo start`

Primární cílová platforma je iOS (Apple Health, Reminders, iMessage/Phone/WhatsApp integrace). Android není zatím ověřen.

## Instalace a nastavení (detailně)

### Prerekvizity

- Node.js (LTS) + npm
- Účet v Expo (kvůli EAS buildům dev clientu)
- iOS zařízení (doporučeno) nebo iOS simulátor (vyžaduje macOS + Xcode)

### Instalace závislostí

1) `npm install`
2) Volitelně rychlá kontrola: `npm run test:quick`

### Konfigurace klíčů a integrací

- Většina klíčů se nastavuje **přímo v aplikaci** v záložce **Nastavení** (LLM provider/model, Tavily/Google Search, Azure Speech/STT/TTS, watchlist, atd.) a ukládá se do SecureStore.
- Gmail OAuth potřebuje **Google Client ID**:
  - buď přes env proměnnou `EXPO_PUBLIC_GOOGLE_CLIENT_ID`,
  - nebo přes `expo.extra.googleClientId` (v `app.json`).

#### Doporučené `.env` (lokální vývoj)

V kořeni projektu můžeš mít soubor `.env` (není povinný, ale hodí se pro lokální vývoj):

```bash
# Gmail OAuth (povinné jen pokud chceš Gmail sign-in)
EXPO_PUBLIC_GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com

# Volitelné override pro logger/Supabase (jinak se bere z app.json -> expo.extra.*)
EXPO_PUBLIC_SUPABASE_URL=https://...
EXPO_PUBLIC_SUPABASE_ANON_KEY=...
```
Pozn.: V projektu je Supabase URL/key už defaultně v `app.json` (pro override slouží env proměnné výše). Po změně `.env` restartuj `expo start`.

## Soubory pro distribuci a podepisovani

### iOS signing pro EAS / Apple Developer

Soubory:

- `credentials.json` (obsahuje cestu na .p12 a **heslo** k .p12)
- `credentials/ios/dist-cert.p12` (distribution cert + private key)
- `credentials/ios/profile.mobileprovision` (provisioning profile)
- `credentials/ios_distribution.cer` a `credentials/ios_distribution.cer.pem` (volitelné, pokud je používáš)

Jak je vytvořit (BYO credentials):

1) V Apple Developer portálu vytvoř / stáhni **iOS Distribution certificate** pro svůj tým.
2) Importuj certifikát do Keychainu a vyexportuj certifikát + private key jako `.p12` (nastav si heslo) do `credentials/ios/dist-cert.p12`.
3) V Apple Developer portálu vytvoř provisioning profile pro bundle id `com.samiemail.openclawmobile` a stáhni ho jako `credentials/ios/profile.mobileprovision`.
4) Vytvoř `credentials.json` (příklad – hodnoty doplň):

```json
{
  "ios": {
    "distributionCertificate": {
      "path": "credentials/ios/dist-cert.p12",
      "password": "<P12_PASSWORD>"
    },
    "provisioningProfilePath": "credentials/ios/profile.mobileprovision"
  }
}
```

Pozn.: Alternativa (nejjednodušší) je nechat signing spravovat EAS interaktivně při `npx eas build ...` a tyto soubory vůbec neřešit.

### Google OAuth (Gmail)

 iOS konfigurák z Google Cloud Console:

- `client_*.apps.googleusercontent.com.plist`

Jak ho vytvořit:

1) Google Cloud Console → APIs & Services → Credentials → Create credentials → OAuth client ID → **iOS**.
2) Nastav bundle id (pro iOS build) a stáhni `.plist`.

Pozn.: Pro běh této appky obvykle stačí mít jen `EXPO_PUBLIC_GOOGLE_CLIENT_ID` (např. v `.env` nebo přes EAS Secrets) — `.plist` soubor není potřeba, pokud ho žádná knihovna explicitně nevyžaduje.

## Expo Dev Client (doporučeno pro iOS integrace)

Tento projekt používá nativní moduly (např. `react-native-health`, `@react-native-voice/voice`), které **nejsou součástí Expo Go**. Pro plnohodnotný běh je tedy nejlepší použít **Expo Dev Client**.

### 1) Přihlášení do EAS

- `npx eas login`

### 2) Build dev clientu (iOS)

- `npx eas build --profile development --platform ios`

Poznámky:
- Profil `development` je připravený v `eas.json` (má `developmentClient: true`).
- Pro instalaci na fyzický iPhone obvykle potřebuješ Apple Developer Program (EAS si vyžádá signing credentials a případně registraci zařízení).

### 3) Spuštění proti dev clientu

1) Spusť Metro: `npx expo start --dev-client`
2) Otevři appku **OpenClaw Mobile (Dev Client)** na zařízení a připoj se na běžící bundler (QR / Recent projects).

## Spuštění přes Expo Go (jen rychlý náhled)

Pokud chceš jen rychle ověřit UI a routing:

- `npx expo start`

Některé funkce (Health/Voice a další nativní integrace) v Expo Go nebudou dostupné.

## Co je dnes funkční

- Chat/hlas asistent (CZ) s personami, přepínačem „blízká budoucnost“ a podporou obrázků (Vision přes base64).
- Kontextové zdroje: Apple Health (den + 7denní historie), kalendář na 7 dní, připomínky, počasí, finanční watchlist, dlouhodobá paměť (auto-sumarizace každé 3 zprávy).
- Akce z odpovědí modelu: kalendářní události, připomínky, web search (Tavily/Google), počasí, Spotify search, finance/akcie, WhatsApp zprávy/volání, nativní dialer/SMS/iMessage.
- Gmail readonly OAuth: přihlášení/odhlášení, stav tokenu, hledání (Gmail syntaxe) a detail zprávy.
- Hlas: přepínatelné STT (OpenAI Whisper, Azure Whisper/Speech, iOS native/standard) a TTS (system/Azure Neural); advanced vs native voice engine.
- Agent Call Overlay: in-app hovor, auto TTS + následný poslech; lze spustit z AI odpovědi nebo přes notifikaci.
- Notifikace: denní simulovaný hovor (7:00), pohybové tipy (ráno/poledne/večer), push registrace, výpis/zrušení naplánovaných notifikací v Mozku.
- Mozek: ukládání/načítání konverzací, správa pamětí, přehled naplánovaných notifikací.
- Nastavení: výběr LLM providera (OpenAI/Azure + custom API URL/deployment/version/model), klíče pro Tavily/Google Search, watchlist, Rohlik.cz MCP přihlašovací údaje, usage statistiky a poslední AI request.
- Demo a diagnostika: `/demo` pro scénář s hovorem/briefingem, `/diag` pro rychlý healthcheck + test call overlay.

## Známé limity / TODO

- Android podpora neprošla validací; mnoho integrací je iOS-only.
- Gmail scope je readonly, žádné odesílání e-mailů.
- Vyhledávání (Tavily/Google) a Azure služby vyžadují ručně doplnit klíče v záložce Nastavení.
- Call overlay je best-effort: pokud selže mikrofon/TTS, zobrazí se textová bublina.
- Health/Reminders/Calendar vyžadují oprávnění; bez nich padá kontext na prázdné hodnoty.
- integrace je potřeba ověřovat ručně.

## Hlavní obrazovky

- **Asistent**: chat/hlas, widgety (počasí/finance/zdraví), upload fotky, proaktivní call overlay, osobnostní režimy, slash příkazy (/demo, /diag).
- **Mozek**: uložené konverzace (load/save), přehled pamětí, naplánované notifikace (zrušení), refresh on focus.
- **Nastavení**: výběr providerů/modelu, klíče (LLM, search, Azure Speech/STT/TTS), watchlist, Gmail status, plánování denního hovoru a pohybových notifikací, výpis usage/memory/last AI request, přepínač voice enginu a STT/TTS.

## Debug / slash příkazy (/help)

- `/help` – vypíše seznam příkazů.
- `/logs` – poslední lokální logy.
- `/env` – klíčové env proměnné (jen zda jsou nastavené).
- `/net` – test konektivity (Supabase, Tavily/SerpAPI).
- `/notify` – test lokální notifikace.
- `/badge <n>` – nastaví badge číslo.
- `/loc` – získá polohu.
- `/weather` – test aktuálního počasí.
- `/search <dotaz>` – web search (Tavily/Google fallback).
- `/products <dotaz>` – produktové vyhledávání (kosik/rohlik atd.).
- `/calendar today` – vypíše dnešní události z kalendáře.
- `/calendar week` – vypíše události na týden dopředu.
- `/haptic` – krátká haptika.
- `/brightness <0-1>` – nastaví jas.
- `/stt-test` – otestuje aktuální STT provider, vypíše transkript.
- `/stt-provider <openai-whisper|azure-whisper|azure-speech|native|standard>` – přepne STT provider.
- `/tts-test "text"` – přehraje text přes aktuální TTS provider.
- `/tts-provider <native|azure>` – přepne TTS provider.
- `/reset` – resetuje cache loggeru (device id) a další lokální cache.
- `/version` – verze appky, platforma, executionMode.
- `/demo` – spustí ukázkové demo asistenta včetně simulovaného volání přes overlay.
