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

## Lizenzcodes (Laufzeit und Paket je Kunde)

Ein Build ist für alle Kunden derselbe. Was ein Kunde darf, steht in seinem **Lizenzcode**:
Laden, Enddatum, Paket (Basis/Premium), kostenlos ja/nein, Testphase oder Abo. Der Code ist
Ed25519-signiert (`lib/licenseKey.ts`, tweetnacl); die App kennt nur den öffentlichen
Schlüssel (`lib/licensePublicKey.ts`) und prüft offline. Ohne gültigen Code zeigt die App den
Sperrbildschirm mit Eingabefeld, auf dem die Daten weiterhin als JSON-Sicherung exportiert
werden können. Es werden nie Daten gelöscht.

### Einmalig: Schlüsselpaar

```bash
npm run lizenz:init
```

Legt `scripts/keys/lizenz-privat.key` an (nicht im Git – **sichern**, ohne ihn gibt es keine
neuen Codes) und schreibt den öffentlichen Schlüssel nach `lib/licensePublicKey.ts`
(einchecken, steckt im Build).

### Code ausstellen

```bash
npm run lizenz -- --kunde "Späti Kreuzberg" --test      # 7 Tage Testphase, Premium
npm run lizenz -- --kunde "Späti Kreuzberg"             # 30 Tage Abo, Premium
npm run lizenz -- --kunde "Späti Kreuzberg" --basis     # ohne Auswertung
npm run lizenz -- --kunde "Brudi Späti" --bis 2027-12-31 --kostenlos
npm run lizenz -- --tage 90 --kunde "Späti Kreuzberg"   # andere Laufzeit
npm run lizenz -- --pruefen <code>                      # Code lesen
npm run lizenz -- --liste                               # alle ausgestellten Codes
```

Das Skript druckt den Code samt fertiger WhatsApp-Nachricht und notiert ihn in
`scripts/keys/lizenzen.csv`. Der Kunde kopiert den Code aus der Nachricht und tippt in der
App auf „Einfügen“ → „Freischalten“ (beim Start oder unter Einstellungen → Lizenz). Die
ganze Nachricht darf mit in der Zwischenablage sein, der Code wird herausgelesen.

Verlängern = neuer Code mit späterem Datum. Ein gültiger Code schaltet eine gesperrte
Installation sofort wieder frei; der gemerkte Zeitstempel gegen verstellte Uhren hängt am
jeweiligen Code und wird bei einem neuen verworfen.

### Bauen und ausliefern

```bash
EXPO_PUBLIC_CONTACT="Nodirbek, 0170 1234567" npm run build:pwa   # Kontakt bleibt danach
npm run deploy                                                   # alle Kundenprojekte
```

`npm run build:pwa` bricht ab, wenn der Build-Zeitstempel oder der öffentliche Schlüssel
nicht im fertigen Bundle landet (`scripts/verify-build.mjs`). Der Playground
(`npm run deploy:playground`) läuft ohne Code als kostenloses Premium, ein Jahr ab Build.

### Was der Ladeninhaber merkt

- **Verlängern braucht kein Internet und keinen neuen Build:** Code per WhatsApp, in der App
  einfügen, fertig. Ein neuer Build (Funktionen) kommt über den Service Worker; dafür waren
  in der Praxis bis zu **drei Starts** mit Internet nötig.
- Drei Tage (Testphase) bzw. sieben Tage (Abo) vor Schluss erscheint ein Hinweis im Bestand,
  die Einstellungen zeigen dauerhaft „Laden · Testphase bis … · noch N Tage“.
- Geht die Geräteuhr offensichtlich falsch (vor dem Build oder vor der Ausstellung des
  Codes), zeigt die App „Datum prüfen“ statt einer falschen Ablaufmeldung.

### Grenzen — ehrlich

Die Sperre schützt gegen Vergessen und gegen simples Zurückstellen der Uhr, **nicht**
gegen einen entschlossenen Nutzer: Wer die Browser-Daten der PWA löscht, startet die
Testphase neu — verliert dabei allerdings seinen kompletten Bestand. Wer wirklich
abschaltbar ausliefern will, braucht eine Server-Prüfung mit Karenzzeit statt dieser
Variante.
