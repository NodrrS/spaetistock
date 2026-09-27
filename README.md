# SpätiStock

Bestand, Inventur, Nachbestellung und Etiketten für einen Späti / Kiosk.
Läuft als iPhone-/Android-App und als installierbare Web-App (PWA). Alle Daten
bleiben auf dem Gerät; die App funktioniert offline.

## Was drin ist

- **Bestand** – Produktliste mit Suche, Kategorien, Warenwert, Schnellkorrektur, Kamera-Scan
- **Lieferanten** – selbst eingetippte Namen merkt sich die App und schlägt sie beim nächsten
  Produkt als Chip vor, zuletzt benutzte zuerst; über **+** direkt anlegen, über
  „Liste bearbeiten" wieder entfernen (mit Rückgängig)
- **Zählen** – Inventur pro Bereich, Eingaben bleiben gespeichert, Abweichungen werden gebucht
- **Bestellung** – Vorschlag bis Sollbestand, auf Gebinde gerundet, je Lieferant; Suche über
  das ganze Sortiment mit „Hinzufügen“ für gut gefüllte Produkte; Wareneingang buchen
- **Notizen** – eigener Tab für freien Text; Produkte und Bestellungen lassen sich mit einem
  Tipp als vorausgefüllte Notiz anlegen
- **Scanner** – QR-Codes und EAN/UPC/Code-128 per Kamera, in der nativen App (expo-camera) und im Browser (ZXing)
- **Extras** – Preisvergleich mehrerer Lieferanten, A4-Etikettenbogen mit EAN-13, Excel-Bericht,
  CSV-Import/-Export, JSON-Sicherung

## Entwickeln

```sh
npm install
npm run web        # Browser unter http://localhost:8081
npm start          # QR-Code für Expo Go / Dev-Client
```

## Web-Build (PWA) veröffentlichen

```sh
npm run build:pwa  # schreibt dist/ inkl. Service Worker
```

`dist/` auf einen statischen Host legen (Cloudflare Pages, Netlify, …). Der Host
muss unbekannte Pfade auf `index.html` umleiten (SPA-Fallback). Die Kamera im
Browser braucht HTTPS.

## Native Builds

```sh
npx eas build -p android --profile preview   # APK zum Direktinstallieren
npx eas build -p ios --profile preview       # TestFlight, braucht Apple-Developer-Konto
```

## Stack

Expo SDK 54, Expo Router, React Native 0.81, TypeScript, zustand + AsyncStorage,
heroui-native + uniwind (Tailwind), xlsx, ZXing (Web-Scanner).

## Testphase (harte Ablaufsperre)

Das Enddatum wird beim Build als Quelltext nach `lib/trialConfig.ts` geschrieben
(`scripts/set-trial.mjs`) und ist damit fest im Artefakt. Nach dem Datum zeigt die App
nur noch einen Sperrbildschirm, auf dem die Daten weiterhin als JSON-Sicherung
exportiert werden können. Es werden nie Daten gelöscht.

### Verlängern nach Zahlung (Standardfall)

```bash
npm run renew
```

Ohne Angaben läuft die Testphase ab **heute** 30 Tage. Das ist bewusst der ganze
Verlängerungs-Workflow: Kunde zahlt → dieser eine Befehl → `dist/` neu veröffentlichen.
Jede Verlängerung ist damit immer nur ein festes 30-Tage-Fenster ab dem Zahltag, nie aus
Versehen unbegrenzt — zahlt er nächsten Monat nicht, läuft die App von selbst wieder ab,
ohne dass irgendwer manuell nachsperren muss.

Andere Laufzeit für dieses eine Mal:

```bash
EXPO_PUBLIC_TRIAL_DAYS=14 npm run renew
```

### Festes Datum (Sonderfall)

Für ein Enddatum, das nicht mit dem Build-Tag zusammenhängt (z. B. ein vereinbartes
Pilot-Ende):

```bash
EXPO_PUBLIC_TRIAL_ENDS_AT=2026-11-30 EXPO_PUBLIC_CONTACT="Nodirbek, 0170 1234567" npm run build:pwa
```

In beiden Fällen: Ein Build mit späterem Enddatum entsperrt eine bereits gesperrte
Installation zuverlässig — der gemerkte Zeitstempel hängt am Enddatum des jeweiligen
Builds und wird bei einem neuen Datum verworfen. `npm run build:pwa` (und damit auch
`npm run renew`) bricht ab, wenn das Datum ungültig ist oder nicht im fertigen Bundle
landet (`scripts/verify-build.mjs`).

### Was der Ladeninhaber merkt

- **Verlängerung braucht einmal Internet.** Die PWA lädt den neuen Build über den Service
  Worker. In der Praxis waren dafür bis zu **drei Starts** nötig, bis der neue Stand aktiv
  war. Beim Ausliefern also sagen: App online öffnen, einmal schließen, nochmal öffnen.
- Sieben Tage vor Schluss erscheint ein Hinweis im Bestand, die Einstellungen zeigen
  dauerhaft „Testphase bis … · noch N Tage“.
- Geht die Geräteuhr offensichtlich falsch (vor dem Build-Zeitpunkt), zeigt die App
  „Datum prüfen“ statt einer falschen Ablaufmeldung.

### Grenzen — ehrlich

Die Sperre schützt gegen Vergessen und gegen simples Zurückstellen der Uhr, **nicht**
gegen einen entschlossenen Nutzer: Wer die Browser-Daten der PWA löscht, startet die
Testphase neu — verliert dabei allerdings seinen kompletten Bestand. Wer wirklich
abschaltbar ausliefern will, braucht eine Server-Prüfung mit Karenzzeit statt dieser
Variante.
