# Lokální LLM (MLX) – detailní návod

Aplikace počítá s nativním modulem `ErisLLM` (React Native bridge), který volá MLX/MLC runtime na iOS. Níže je postup, jak ho přidat, přilinkovat MLX a otestovat.

## Stručný checklist
- Expo prebuild: vygenerovat ios/ projekt (`npx expo prebuild --platform ios`).
- Přidat MLX/MLC knihovny (SwiftPM nebo pods) do iOS targetu.
- Vytvořit Swift modul `ErisLLM` s metodami `loadModel`, `generate`, `unload` a zaregistrovat do RN.
- Build na fyzické zařízení (Metal, iOS 17+; simulátor nefunguje).
- V appce stáhnout model a přepnout zdroj na „Lokální“.

## 1) Příprava iOS projektu
1. Ujisti se, že máš `npx expo prebuild --platform ios` (expo prebuild vytvoří ios/). 
2. Otevři `ios/` v Xcode (workspace). Deployment target min. iOS 17.0, bitcode off.
3. Testing musí probíhat na fyzickém iPhone/iPadu s Metal (A13+). Simulátor MLX neumí.

## 2) Přidej MLX / MLC závislosti
Varianty:
- **Swift Package Manager**: Xcode → Project → Package Dependencies → přidej `https://github.com/ml-explore/mlx-swift` (případně repozitář MLC, pokud používáš jejich runtime). Vyber jako závislost pro app target.
- **CocoaPods** (pokud používáš pods): do `ios/Podfile` přidej příslušné MLX/MLC pods a spusť `pod install`.
Po přidání proveď build, aby se knihovny stáhly.

## 3) Vytvoř RN modul `ErisLLM`
Umísti do `ios/` (např. složka `ErisLLM/`) Swift soubory:

```swift
@objc(ErisLLM)
class ErisLLM: NSObject {
  private var engine: YourMLXEngine?

  @objc(loadModel:resolver:rejecter:)
  func loadModel(params: NSDictionary, resolver: RCTPromiseResolveBlock, rejecter: RCTPromiseRejectBlock) {
    let modelId = params["modelId"] as? String ?? ""
    let modelPath = params["modelPath"] as? String ?? ""
    let tokenizerPath = params["tokenizerPath"] as? String
    // TODO: inicializuj MLX/MLC engine s modelPath (+ tokenizerPath)
    // engine = YourMLXEngine(modelPath: modelPath, tokenizerPath: tokenizerPath)
    resolver(nil)
  }

  @objc(generate:resolver:rejecter:)
  func generate(params: NSDictionary, resolver: RCTPromiseResolveBlock, rejecter: RCTPromiseRejectBlock) {
    guard let msgs = params["messages"] as? [[String: String]] else { rejecter("err", "messages missing", nil); return }
    let maxTokens = params["maxTokens"] as? NSNumber ?? 400
    let temperature = params["temperature"] as? NSNumber ?? 0.7
    let topP = params["topP"] as? NSNumber ?? 0.95
    // TODO: převeď msgs na formát enginu a zavolej generate
    // let text = try engine?.generate(messages: msgs, maxTokens: maxTokens.intValue, temperature: temperature.doubleValue, topP: topP.doubleValue)
    resolver("(stub)")
  }

  @objc(unload:rejecter:)
  func unload(resolver: RCTPromiseResolveBlock, rejecter: RCTPromiseRejectBlock) {
    engine = nil
    resolver(nil)
  }

  @objc static func requiresMainQueueSetup() -> Bool { false }
}
```

Registrace do RN (Objective-C bridging header, pokud není autolink):

```objc
// ErisLLM.m
#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(ErisLLM, NSObject)
RCT_EXTERN_METHOD(loadModel:(NSDictionary)params resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(generate:(NSDictionary)params resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(unload:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
```

> V JS se modul načítá jako `NativeModules.ErisLLM` (viz `services/local-llm.ts`).

## 4) Jak app předává modely
- `services/local-llm.ts` stahuje modely do `FileSystem.documentDirectory/local-llm/<modelId>/`.
- Pro každý vestavěný model je v kódu URL `.mlcb` a `tokenizer.json` (viz `BUILTIN_MODELS`).
- `prepareLocalLLM(modelId)` zkontroluje soubor, pak volá `ErisLLM.loadModel({ modelId, modelPath, tokenizerPath })`.
- `generateLocalResponse` volá `ErisLLM.generate({ messages, maxTokens, temperature, topP })`.

## 5) Build & run
1. `npm install` (v projektu) a `npx expo prebuild --platform ios` (pokud se změnily natívní části).
2. Otevři `ios/*.xcworkspace` v Xcode, zvol fyzické zařízení, build (⌘+B) a run (⌘+R).
3. V appce Nastavení → „Správa modelů“ → karta Lokální → Stáhnout model → Použít.
4. V chatu nahoře „Model: Lokální“. Pokud `prepareLocalLLM` vrátí ready, odpovědi jdou lokálně; jinak se přepne na cloud (pokud je modelSource „auto“).

### Rychlý checklist pro první build na Macu
- macOS + Xcode 15+ (Command Line Tools nainstalované).
- Fyzické iOS zařízení s A13+ (Metal), připojené k Macu, **Developer Mode** zapnutý.
- Apple ID / tým v Xcode: Project → Signing & Capabilities → vyber Team, zapni „Automatically manage signing“.
- Node + Yarn/NPM nainstalované; v repo: `npm install`.
- Prebuild: `npx expo prebuild --platform ios` (při změně nativních modulů).
- Otevřít `ios/*.xcworkspace` v Xcode (ne `.xcodeproj`), target „Release“ nebo „Debug“, zařízení = připojený iPhone.
- Přidat MLX/MLC dependency (SwiftPM/pod), poté `pod install` pokud používáš pods.
- Build (⌘+B), poté Run (⌘+R) na zařízení. Při prvním spuštění potvrď trust vývojáře na telefonu.
- V appce stáhni lokální model, přepni „Model: Lokální“, otestuj dotaz.

## 6) Tipy k MLX/MLC enginu
- Zvaž limit kontextu (4k) a velikost modelu – 1B (~1 GB), 3B (~2.4 GB), DeepSeek 1.5B (~1.6 GB).
- Pokud používáš tvl nebo kv-cache, drž ji v paměti mezi dotazy; případně přidej metodu `unload`.
- Hlídání teploty/topP: předáváme default 0.7 / 0.95, maxTokens 400.

## 7) Troubleshooting
- `NativeModules.ErisLLM` je `undefined`: modul není zaregistrován nebo app nebyla rebuildnuta (proveď prebuild + Xcode build na zařízení).
- Chybí model: stáhni v „Správa modelů → Lokální“; ověř, že `.mlcb` a tokenizer leží v `local-llm/<id>/`.
- Pád při loadu: zkontroluj cesty předávané v `prepareLocalLLM`, ověř, že MLX/MLC knihovny jsou kompatibilní s cílovým zařízením.
- Simulátor/Android: nepodporováno (Metal/MLX vyžaduje fyzické iOS zařízení).
