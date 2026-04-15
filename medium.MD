# Life in My iPhone: Agent Takes Care of Me

*Jak vznikal osobní multiagentní systém v iPhonu, který je se mnou každý den, chápe kontext a pomáhá mi fungovat chytřeji — s maximálním důrazem na soukromí.*

Když jsem s projektem začínal, spousta lidí kolem mě instalovala OpenClaw na VPS a Mini Macy.
Já jsem si tehdy řekl: **proč nepostavit vlastní multiagentní systém ještě blíž ke mně — přímo v iPhonu?**

Nechtěl jsem další chatbot. Chtěl jsem asistenta, který něco opravdu udělá.
Asistenta, který zná můj den, moje návyky a pomáhá mi rozhodovat v reálném čase.

Celé to vzniklo z jednoduché ambice: aspoň trochu změnit svět kolem sebe tím, že technologie bude lidem šetřit čas, energii a mentální kapacitu.

Velké poděkování patří GitHub Copilotu, který mi neúnavně stál po boku, pomáhal psát kód a procházet slepé uličky.
A důležitý milník? Rozchodit celou appku na iPhonu přes Expo.dev i v době, kdy jsem neměl přístup k Macu.

---

## Proč to celé vzniklo

Chtěl jsem agenta, který je se mnou každý den. Ne jen na povel, ale průběžně.
Agenta, který rozumí kontextu a umí doporučit další krok podle toho, co se reálně děje.

iPhone má spoustu omezení. Zároveň má ale obrovské výhody: je pořád u mě, má kvalitní senzory a data, která v běžném životě skutečně používám.

Podařilo se mi obejít část omezení iPhonu tak, aby agent díky procesům na pozadí sledoval dění, posílal mi zprávy a uměl mě aktivně „probudit“ hovorem.

Každý den řešíme stejné mikro-úkoly:

- co mě čeká dnes,
- co nesmím zapomenout,
- co je důležité z mailu,
- jaké mám priority,
- co mám udělat teď hned.

Běžné aplikace to řeší odděleně.
Já chtěl jeden „mozek“, který to propojí přes chat i hlas — a pokud možno co nejvíc soukromě přímo v telefonu.

---

## Jak je aplikace postavená

Technicky je to Expo/React Native aplikace se třemi hlavními částmi:

1. **Assistant** – chat a hlasová interakce
2. **Brain** – historie sezení, paměť, přehled naplánovaných věcí
3. **Settings** – konfigurace modelů, providerů, hlasu, notifikací a integrací

Architektura je modulární: každá schopnost (kalendář, reminders, weather, search, finance, Gmail, voice…) má vlastní service vrstvu.
AI orchestrátor je spojuje přes akční tokeny. Díky tomu lze systém rozšiřovat bez rozbití hlavního flow.

---

## Co appka umí dnes

### 1) Konverzační asistent s kontextem

Asistent neodpovídá „ve vakuu“.
Před odpovědí skládá kontext ze zdraví, kalendáře, připomínek, počasí a financí.

### 2) Akce místo teorie

Z odpovědi umí rovnou spustit akci:

- vytvořit událost v kalendáři,
- založit připomínku,
- udělat web search a vrátit shrnutí,
- načíst počasí,
- pracovat s Gmailem (čtení/search),
- spustit komunikační akce (volání/SMS/WhatsApp).

Tady se láme rozdíl mezi „chatem“ a „agentem“.

### 3) Hlas, který je použitelný každý den

Appka má hlasový pipeline (STT/TTS), včetně offline syntézy a rozpoznávání řeči.
Součástí je i Agent Call Overlay, který simuluje živý hovor a drží plynulý loop mluvení/poslechu.

### 4) Paměť napříč sezeními

Konverzace se ukládají a průběžně sumarizují do dlouhodobé paměti.
Asistent si tak drží důležité body i mezi jednotlivými dny.

### 5) Reálné použití v běžném dni

Nejde o demo. Jde o denní rytmus:

- ranní přehled dne,
- operativní rozhodování,
- rychlé zachycení úkolů,
- večerní rekapitulaci.

Agent navíc umí pracovat se zdravím a počasím, připojit Gmail, připravit zprávu i spustit simulovaný hovor.
Výsledek: asistent není jen „na vyžádání“, ale je přítomný během dne.

---

## Co bylo nejtěžší

Nejtěžší nebylo UI ani model, ale spolehlivá orchestrace:

- přesnost a bezpečnost akcí,
- stabilita hlasového flow (timer/mic lifecycle),
- elegantní práce s permission-denied scénáři,
- paměť, která pomáhá a neruší.

Druhá velká výzva byl „human feel“: osobnost, tón odpovědí a užitečnost bez zbytečného balastu.

---

## Co bude dál

První verze používá cloudové AI.
Další krok je vlastní AI model přímo v iPhonu, více offline režimu a ještě vyšší úroveň soukromí.

A tím to nekončí.
Stejný multiagentní princip chci převést i do dalších oblastí:

- **Výuka jazyků**: trpělivý agent, který vede studenta, sleduje pokrok a adaptuje tempo.
- **Fitness a zdraví**: agent, který sleduje vývoj, navrhuje lepší tréninky a pomáhá dlouhodobě držet výsledky.

Možností je spousta. Tohle je první krok.

---

## Inspirace

Silnou inspiraci mi dal román Leoše Kyši **Syndikát**.
Po jeho přečtení jsem se rozhodl „zhmotnit“ Saturnina alias Karla do reálného asistenta pro každodenní rozhodování.

Podle prvních výsledků to vypadá, že se to povedlo.

---

## Závěr

Tenhle projekt začal otázkou:
**„Co kdyby se iPhone staral o mě, ne já o iPhone?“**

Dnes je to funkční asistent, který umí mluvit, pamatovat si, plánovat a konat.
A to nejlepší na tom je, že jsme teprve na začátku.

**Life in My iPhone. Agent takes care of me.**

---

## Publish balíček (Medium)

### Varianty titulku

1. **Life in My iPhone: How I Built a Private Multi-Agent Assistant**
2. **From VPS to iPhone: Building a Daily AI Agent That Actually Acts**
3. **Agent in My Pocket: Building a Multi-Agent iPhone Assistant with Expo**

### Perex (2–3 věty)

Začalo to jednoduchou otázkou: proč mít osobního agenta na serveru, když může být přímo v iPhonu? V tomhle článku popisuju, jak vznikala multiagentní aplikace postavená přes Expo, která pracuje s hlasem, kalendářem, Gmailem, zdravím i kontextovou pamětí. Cíl je jasný: praktický AI asistent pro každý den, s co nejvyšším soukromím a postupným přechodem do offline režimu.

### CTA do závěru článku

Pokud tě podobný směr zajímá, napiš mi do komentářů, kterou část chceš rozebrat příště do hloubky: voice stack, multi-agent orchestrace, nebo cesta k plně offline modelu v iPhonu.
