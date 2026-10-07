# Offene To-dos

Stand: 07.09.2026. Was heute bewusst NICHT gebaut ist, und was es braucht,
sobald es mehr als einen Kunden gibt.

---

## Wo wir heute stehen

|                  |                                                                       |
| ---------------- | --------------------------------------------------------------------- |
| Kunden           | 1 (Brudi Späti)                                                       |
| URL              | https://brudispaeti.pages.dev                                         |
| Modell           | Ein eigener Cloudflare-Pages-Deploy pro Kunde                         |
| Zugangskontrolle | **Lizenzcode** je Kunde (signiert, offline geprüft) – seit 02.10.2026 |
| Ablaufdatum      | Im Lizenzcode; ein Build für alle Kunden                              |
| Daten            | Nur lokal im Browser des jeweiligen Handys                            |
| Verlängern       | `npm run lizenz -- --kunde "…"` → Code per WhatsApp                   |

**Warum das für einen Kunden reicht:** getrennte Deploys heißt getrennte Ablaufdaten.
Kunde A verlängern betrifft Kunde B nicht.

**Warum es ab ~3 Kunden kippt:** jeden Monat pro Kunde ein Build und ein Deploy von Hand.
Bei 5 Kunden sind das 5 Durchläufe im Monat, alle manuell, alle vergessbar.

---

## „Kann ich den Link jederzeit deaktivieren?" — getestet, Antwort: nein, nicht sofort

Kurze Antwort: **Nein, nicht direkt.** Die App ist offline-fähig gebaut (Service
Worker), damit sie im Späti auch ohne WLAN läuft. Das hat einen Nebeneffekt: eine
einmal installierte App braucht den Server danach nicht mehr, um weiterzulaufen.

**Getestet, nicht nur behauptet:** lokalen Server komplett abgeschaltet (`curl` bekam
keine Verbindung mehr), Handy-App neu geöffnet — sie lief weiter, alle 26 Test-Produkte
noch da. Der Server kann also weg sein, die installierte App merkt es nicht.

| Aktion              | Wirkung auf eine bereits installierte App                      |
| ------------------- | -------------------------------------------------------------- |
| Link/Deploy löschen | **Keine.** Läuft unbegrenzt weiter, komplett offline.          |
| Link löschen        | Verhindert nur **neue** Installationen.                        |
| Testphase läuft ab  | **Sperrt sich von selbst** — das ist der eigentliche Schalter. |

### Was wirklich funktioniert

1. **Das Ablaufdatum (schon eingebaut, Normalfall).** Braucht keine Internetverbindung,
   läuft automatisch am Stichtag ab. Zahlt der Kunde nicht, ist ohne dein Zutun Schluss.
   Für „regulär nicht verlängern" ist das bereits die Lösung — kein weiterer Schritt nötig.

2. **Sperrseite drüberdeployen (für den Ausnahmefall).** Für ein sofortiges Rauswerfen
   _mitten_ in einer bezahlten Laufzeit (z. B. Streit): eine Version deployen, die statt
   der App nur „Zugang beendet, melde dich bei …" zeigt. Wirkt nicht sofort, sondern beim
   nächsten Öffnen der App **mit Internet** — laut Test bis zu drei Öffnungen. Noch nicht
   gebaut; wäre ein `npm run block`-Befehl, ca. 15 Minuten Aufwand, jederzeit rückgängig
   über normales `npm run renew`.

3. **Cloudflare-Projekt löschen.** Stoppt nur neue Installationen, ändert nichts an
   bereits installierten Apps. Kein Ersatz für 1. oder 2.

**Fazit für den Alltag:** du musst nichts aktiv abschalten. Nicht zahlen = automatisch
gesperrt am Stichtag. Aktives Eingreifen (Option 2) ist nur für den seltenen Fall nötig,
dass jemand sofort raus soll, bevor die Zeit abgelaufen ist.

---

## Bekannte Lücken (heute akzeptiert)

### 1. Jeder mit dem Link kann die App nutzen

Kein Login, keine Prüfung. Gibt der Kunde den Link weiter, nutzt der Empfänger die
App gratis bis zum selben Ablaufdatum.

**Kein Datenschutzproblem** — jeder hat seine eigenen, getrennten Daten im eigenen
Browser. Es ist reiner Umsatzverlust.

_Gegenmaßnahme heute:_ im Pilotvertrag festhalten „Link ist persönlich".

### 2. Keine Übersicht, wer die App benutzt

Du siehst nicht, wie viele Geräte aktiv sind oder ob überhaupt jemand die App öffnet.

_Teilweise Abhilfe heute:_ Cloudflare Web Analytics im Pages-Dashboard einschalten —
zeigt Besucherzahlen pro Projekt. Keine Identität, aber ein Signal, ob der Link
weitergegeben wurde (z. B. plötzlich 5 statt 1 Gerät).

### 3. Daten leben auf genau einem Handy

Kein Sync, kein zweites Gerät, kein Laptop-Zugriff. Handy weg = Daten weg, außer der
Kunde hat exportiert.

### 4. Backups sind manuell

Nur über **Einstellungen → Import & Export**. Niemand erinnert den Kunden daran.

### 5. Sperre ist umgehbar

Wer die Browser-Daten der PWA löscht, startet die Testphase neu — verliert dabei
allerdings seinen kompletten Bestand. Für einen Späti-Inhaber unrealistisch, für
einen technisch versierten Nutzer trivial.

### 6. Kein automatischer Zahlungseinzug

Du bist die Zahlungsstelle. Kein Stripe, keine Rechnung, keine Mahnung.

---

## Option C — Accounts + Server

**Wann anfangen:** sobald Kunde Nr. 2 ernsthaft anfragt. Nicht vorher — solange nur
ein Kunde da ist, ist der Aufwand nicht gerechtfertigt.

**Ziel:** eigener Account pro Kunde, du schaltest zentral frei, du siehst wer aktiv ist.

### Empfohlener Stack

**Supabase** (kostenlos bis weit über die erwartete Größe hinaus):

- Auth (E-Mail + Passwort) ist fertig eingebaut
- Postgres-Datenbank
- **Dashboard zum Klicken** — du brauchst kein eigenes Admin-Panel zu bauen

### Datenmodell (Minimum)

```
kunden
  id            uuid      (= Supabase auth user id)
  laden_name    text      "Brudi Späti"
  kontakt       text      Telefon/WhatsApp
  bezahlt_bis   date      ← DAS ist der Schalter
  notiz         text      freie Notizen
  angelegt_am   timestamp
```

Verlängern = `bezahlt_bis` im Supabase-Dashboard auf ein neues Datum setzen.
Ein Klick, kein Build, kein Deploy. **Das ersetzt den kompletten heutigen
`npm run renew` + Deploy-Ablauf.**

### Umbau in der App

1. **Login-Screen** vor dem Tab-Layout, analog zum heutigen `TrialGate`
2. **`lib/trial.ts` ersetzen** durch eine Server-Prüfung:
   - beim Start `bezahlt_bis` holen
   - Ergebnis lokal cachen mit **Karenzzeit (7 Tage)** — der Späti hat schlechtes WLAN,
     die App darf bei kurzem Ausfall nicht dichtmachen
   - nach Karenzzeit ohne Verbindung: sperren
3. **Sperrbildschirm wiederverwenden** — der existiert schon inkl. Datenexport
4. **Ein einziger Deploy für alle Kunden** — die URL wird wieder allgemein

### Wichtige Details, die man leicht übersieht

- **Karenzzeit ist Pflicht.** Ohne sie sperrt ein WLAN-Ausfall den Laden mitten im
  Verkauf aus. 7 Tage sind ein guter Startwert.
- **Gerätelimit** (z. B. 2 Geräte pro Account) gegen geteilte Passwörter. Sonst ersetzt
  ein geteiltes Passwort einfach den geteilten Link.
- **Die Verlängerungs-Logik von heute nicht wegwerfen:** die Erkenntnis „kein klebriges
  `abgelaufen`-Flag speichern" gilt weiter. Siehe `lib/trial.ts`.
- **DSGVO:** sobald ein Server Kundendaten speichert, brauchst du Auftragsverarbeitung,
  Datenschutzerklärung und einen Löschprozess. Supabase in EU-Region wählen.
- **Migration der Bestandsdaten:** der bestehende Kunde hat Daten nur lokal. Sein
  JSON-Export muss importierbar bleiben, sonst verliert er beim Umstieg alles.

### Aufwand

Grobe Schätzung: **1–2 Tage** für Login + Freischaltprüfung + Karenzzeit, wenn die
Daten weiterhin lokal bleiben (kein Sync).

Echter Datensync über mehrere Geräte ist ein **deutlich** größerer Brocken (Konflikte,
Merge, Offline-Queue) — separat entscheiden, nicht mit reinmischen.

---

## Lizenzschlüssel — gebaut (02.10.2026)

Die Zwischenlösung ist umgesetzt: Ein Build für alle, jeder Kunde bekommt einen signierten
Code per WhatsApp (`npm run lizenz -- --kunde "…" --test`), die App prüft ihn offline mit dem
öffentlichen Schlüssel. Codes enthalten Laden, Enddatum, Paket, kostenlos-Flag und Testphase/Abo.
Details im [README](README.md#lizenzcodes-laufzeit-und-paket-je-kunde).

Was damit erledigt ist: Lücke 1 (Link weitergeben bringt nichts mehr ohne Code), der
monatliche Build-und-Deploy pro Kunde, und eine einfache Übersicht (`npm run lizenz -- --liste`).
Was bleibt: Codes lassen sich weitergeben (zwei Läden mit einem Code), keine Nutzungsübersicht,
kein Sync. Dafür bleibt Option C.

---

## Produktideen — priorisiert (Stand 14.09.2026)

Sortiert nach Alltagsnutzen für den Ladeninhaber geteilt durch Aufwand. Die Zeitangaben
sind grobe Schätzungen, keine Zusagen.

**Wichtig:** die gesamte erste Reihe kommt **ohne Server** aus. Sie kollidiert also nicht
mit der Entscheidung, Accounts und Sync erst ab Kunde 2 zu bauen (Option C weiter oben) —
sie lässt sich davor, danach oder parallel bauen.

### Erste Reihe

**1. Bestellung direkt an den Lieferanten schicken (+ Lieferanten-Stammdaten)** · ~½ Tag

Heute kopiert `app/(tabs)/bestellung.tsx:372` die Liste nur in die Zwischenablage, und ein
„Lieferant" ist ein reiner Textstring (`lib/catalog.ts`, `SUPPLIERS`). Ein echtes
Lieferanten-Objekt mit Telefonnummer, Liefertagen, Mindestbestellwert und Vorlaufzeit
bringt sofort zwei Dinge: `wa.me`-Deeplink statt Copy-und-selber-einfügen, und den Satz
„Metro liefert Mittwoch — heute bestellen". Das ist der Schritt von „Liste" zu „erledigt"
und kostet am wenigsten Arbeit von allem hier.

**2. Reichweite statt Meldebestand** · ~1–2 Tage

Der Meldebestand ist eine feste Zahl, die jemand einmal geschätzt hat. In `movements`
liegen aber längst Verkauf, Lieferung, Zählung und Schwund mit Zeitstempel — daraus lässt
sich der Ø-Verbrauch pro Tag rechnen und je Produkt anzeigen: „reicht noch ~4 Tage". Die
Bestellliste heißt dann nicht mehr „unter Meldebestand", sondern „leer, bevor der
Lieferant das nächste Mal kommt".

Das ist der Punkt, an dem die App vom Zettelersatz zum Assistenten wird — und das
stärkste Argument gegenüber MaintainX und SafetyCulture, die genau das nicht tun.

**3. Sicherung, die von selbst passiert** · ~½ Tag

Das größte reale Risiko steht im [HANDOVER.md](HANDOVER.md): ein Handy, Backup nur von
Hand, Handy weg = alles weg. Ein Banner im Bestand („Letzte Sicherung vor 12 Tagen") plus
ein Tap auf das Share-Sheet — `lib/fileTransfer.ts` kann das bereits — kostet fast nichts
und verhindert den einen Vorfall, der den Piloten beendet.

**4. Sortiment im Rundgang erfassen** · ~1 Tag

Laut Handover (Schritt 5) ist das gemeinsame Anlegen der Produkte der Schritt, an dem die
Einführung hängt. Ein Scan-Modus, der in der Kamera bleibt, unbekannte Barcodes in eine
Warteschlange legt und sie erst danach am Tresen benennen lässt, drückt die Einrichtung
von einer Stunde auf zehn Minuten.

Das senkt direkt die Kosten pro Neukunde — Voraussetzung dafür, dass du für Kunde 3 nicht
mehr selbst hinfahren musst.

**5. Verkaufsmodus (Scan = −1)** · ~½–1 Tag, **erst nach Rückfrage**

Heute gibt es nur „Verkauf −1" im Produktdetail (`app/produkt/[id].tsx:164`); zwischen
zwei Zählungen driftet der Bestand also weg. Durchgehendes Scannen mit laufender Liste und
Undo würde das lösen — **aber nur, wenn der Inhaber wirklich jeden Verkauf scannt.**

Klingt nach dem spannendsten Feature, ist in der Praxis das riskanteste. Beim nächsten
Besuch fragen, bevor ein Tag Arbeit reinfließt.

### Zweite Reihe

- **Leergut/Pfand als eigenes Modul** — Pfand ist heute nur eine €-Kennzahl in den
  Einstellungen. Leergutzählung, Pfandsaldo, Abgleich mit den Kisten des Lieferanten.
  Sehr Späti-spezifisch, genau deshalb ein Unterschied zu generischen Tools.
- **Preisschilder mit Grundpreis (€/l, €/kg)** — nach Preisangabenverordnung Pflicht, kann
  er sonst nur von Hand rechnen. `lib/labels.ts` druckt Preis und Pfand schon; es fehlt nur
  ein Größenfeld (`size_ml`) am Produkt.
- **Schwund-Report** — die Zähldifferenzen werden längst gebucht, aber nie ausgewertet.
  Eine Monatszahl in € je Kategorie gibt ihm überhaupt erst einen Grund zu zählen
  (`lib/excel.ts` ist dafür da).
- **Wareneingang mit Abgleich** — `receiveOrder` bucht die Bestellung so, wie sie bestellt
  wurde. Echte Lieferungen weichen ab: fehlt, ersetzt, mehr geliefert.
- **Name beim Buchen** (Inhaber / Aushilfe) — braucht keinen Login, nur einen Namens-Picker
  an der Buchung. Macht Schwund-Gespräche erst möglich. Die volle Rollen-Variante wartet
  auf Option C.
- **MHD für Kühlware und Snacks** — plausibel, aber erst nach Nachfrage bauen.
- **Mehrsprachigkeit (TR / AR / EN)** — die Stringmenge ist noch klein genug, dass es
  billig wäre. Erst wenn ein Kunde danach fragt.

### Kleinkram

- Ladenname pro Build vorbelegen (heute tippt der Kunde ihn selbst ein)

### Empfehlung

Wenn nur eine Sache: **1 + 3 zusammen** — beide ein halber Tag, beide sofort sichtbar,
beide ohne Abhängigkeiten. Danach **2**, weil es die Bestellliste von „Liste" auf
„Vorhersage" hebt. **5** erst, wenn der Inhaber gesagt hat, dass er scannen würde.
