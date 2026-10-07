# Handover — giving SpätiStock to the kiosk owner

Everything you need, in order. Written for the day you hand it over.

**The deal you're offering:** 7 days free trial → then **15 €/month (Basis)**, or
**20 €/month (Premium)** with the analytics.

**Since 02.10.2026 the app runs on license codes.** One build serves every customer; what a
customer may use (shop name, end date, Basis/Premium, trial or subscription) sits in a signed
code you generate on your Mac and send by WhatsApp. No more rebuild per customer per month.

---

## Before you leave the house (15 minutes)

### Step 1 — Keys, phone number, build

**Once, ever:** create the signing key pair.

```bash
cd ~/Desktop/apps/refill/spaetistock
npm run lizenz:init
```

This writes `scripts/keys/lizenz-privat.key` (NOT in git — back it up in your password
manager; without it you cannot issue codes for the deployed app) and the public key into
`lib/licensePublicKey.ts` (commit that one).

**Then build with your phone number** so the lock screen shows how to reach you:

```bash
EXPO_PUBLIC_CONTACT="Nodirbek, 0170 1234567" npm run build:pwa
```

Replace `0170 1234567` with your actual number. Keep the quotes. The number stays for every
later build until you change it. You'll see this at the end:

```
verify-build: ok, Build vom 2026-10-02T…, Lizenzschlüssel -BZbIhON….
```

### Step 1b — Issue his code

```bash
npm run lizenz -- --kunde "Brudi Späti" --test        # 7-day trial, Premium
```

The script prints the code plus a ready-made WhatsApp message and logs it in
`scripts/keys/lizenzen.csv`. Send him the message. Later, for a paying month:

```bash
npm run lizenz -- --kunde "Brudi Späti"               # 30 days, Premium
npm run lizenz -- --kunde "Brudi Späti" --basis       # 30 days, Basis
npm run lizenz -- --kunde "Brudi Späti" --tage 90     # 3 months prepaid
```

### Step 2 — Put the app on the internet

The app is now sitting in a folder called `dist`. Upload it:

```bash
npm run deploy
```

This uploads `dist` to **`brudispaeti.pages.dev`** and then checks that the address really
serves the new build. If the check fails, it stops with an error instead of pretending it
worked. Two safety locks are built in:

- It only runs from the Git branch **`main`**. New features are built on other branches and
  go to the playground (see below) — a customer deploy from there would ship unfinished work.
- It always uploads with **`--branch main`**. Without that, wrangler uses whatever Git branch
  you are on, and the upload silently lands in a preview — he gets nothing.

> **Never open `brudispaeti.pages.dev` yourself.** Web Analytics is switched on there, and
> with a single real user every visit of yours distorts his numbers. To know the upload
> worked, trust the automatic check above — it does not count as a visit.

`npm run deploy` uploads the same `dist` to **every** customer project (`spaetistock-app` for
new customers, `brudispaeti` for him); `DEPLOY_PROJECT=brudispaeti npm run deploy` does one.

**Playground:** new features are tried out on **`spaetistock.pages.dev`** before he gets them:

```bash
npm run deploy:playground
```

It builds into its own folder (`dist-playground`, never `dist`), needs no license code
(free Premium for a year from the build) and shows up on a phone as **"Späti TEST"**, so it
cannot be confused with his app. It has its own statistics too. A real code entered there
still counts — that is how you test the Basis view or the lock screen.

> The Cloudflare project `brudispaeti` is **already created and live** — this is his
> personal address, separate from any future customer. Each customer gets their own
> project, so renewing one never touches another.

When it finishes, wrangler prints **two** links. This matters — do not mix them up:

```
https://7f210571.brudispaeti.pages.dev   ← WRONG. Different after every deploy.
https://brudispaeti.pages.dev            ← RIGHT. Never changes. Send him THIS one.
```

The one with the random number in front is a snapshot of that single upload. Cloudflare
makes a new one every time you deploy.

> **Why this is critical:** if he installs the app from the numbered address, next month's
> renewal creates a _different_ numbered address. His app would stay stuck on the old
> version forever and **could never be unlocked again**. With the short address, his app
> updates itself.

**Always send, and always redeploy to, the short one:** `https://brudispaeti.pages.dev`

> Alternative if you prefer Netlify: `npx netlify deploy --prod --dir dist`

### Step 3 — Test it yourself first

Run `npm run deploy:playground` and open **`https://spaetistock.pages.dev`** on your own
phone, before you go — not his address (see above). Right after a customer deploy from
`main` it runs the same code, only with a longer trial and the name "Späti TEST". Check:

- [ ] The stock list loads
- [ ] Bottom tabs work (Bestand / Zählen / Bestellung / Einstellungen)
- [ ] Einstellungen → Lizenz shows "Playground · Lizenz bis …"
- [ ] Paste a real code there (Neuen Code eingeben → Einfügen → Freischalten) and the block updates
- [ ] The scan button opens the camera (say yes to the camera permission)

If the camera doesn't work, check the link starts with **https://** — cameras are blocked
on plain http.

---

## At the kiosk

### Step 4 — Install it on his phone

Send him the link by WhatsApp. Then, standing next to him:

1. He opens the link in **Safari** (iPhone — Chrome does not work reliably there) or
   **Chrome** (Android)
2. **iPhone:** tap Share (square with arrow up) → scroll → **"Zum Home-Bildschirm"** → **Hinzufügen**
   **Android:** menu **⋮** top right → **"App installieren"**
3. The SpätiStock icon is now on his home screen — he opens it from there from now on
4. The app asks for the license code: he long-presses the code in your WhatsApp message →
   Kopieren, then taps **Einfügen** → **Freischalten**. Done, once.

> **There is no automatic install button on iPhone** — Apple doesn't allow it, and on
> Android Chrome only shows one sometimes. The app now displays a hint with the right
> steps for his phone after a few seconds. The manual way above always works.

**This step matters.** Tell him: always open it from the home screen icon, not from the
browser. In the browser the phone can throw his data away after a while. As an installed
app it's safe.

### Step 4b — Say that the code is personal

There is no login, but without a code the app does nothing. A code he forwards would unlock
another phone with his shop name on it until the same date. Say one sentence:
_"Der Code ist für deinen Laden, bitte nicht weitergeben."_

### Step 5 — Set it up with him (20 minutes)

Do this together, it's the difference between him using it and forgetting it:

1. **Einstellungen** → type his shop name
2. **Bestand** → tap **"+ Produkt"** and add 5–10 of his real bestsellers together.
   For each one: name, category, how many he has now, and **Meldebestand** (the number
   where he wants to be warned) and **Sollbestand** (how full it should be).
3. Let him add two or three himself while you watch — that's how he learns it
4. Show him **Bestellung**: it already lists what needs reordering, grouped by supplier
5. Show him the **copy button** in Bestellung — it copies the order list so he can paste
   it into WhatsApp to his supplier

Don't try to teach him everything. Bestand + Bestellung is 90 % of the value. Zählen,
Preisvergleich, Etiketten and Excel can wait for a second conversation.

Hand him the printed **ANLEITUNG.md** (the German one-pager) to keep by the till.

### Step 6 — The money conversation

Say it plainly, before you leave:

> "Du hast jetzt 7 Tage kostenlos, bis zum **9.10.** Danach kostet es **15 € im Monat**.
> Mit der Auswertung — die App sagt dir, was in den nächsten Tagen leer wird — sind es
> **20 €**. Wenn du weitermachen willst, sag mir Bescheid und ich schalte es weiter frei.
> Wenn nicht, passiert nichts Schlimmes — die App macht einfach zu, deine Daten bleiben drin."

**Basis, 15 €/month:**

- everything the app does today, unlimited products, no limits of any kind
- you on WhatsApp if something breaks
- improvements land automatically

**Premium, 20 €/month:** Basis plus the **Auswertung** (Bestand → tap a tile): which products
run out in the next days, based on his real sales. A Basis customer who opens it sees a
locked page with one real number from his own data ("In den nächsten 7 Tagen werden 3
Produkte leer") — the best sales argument you have. His data is collected either way, so
after switching he sees the past weeks immediately.

**Optional, worth offering:** 3 months Premium prepaid for 50 € instead of 60 €. Saves you
two renewal rounds and most shop owners prefer fewer payments to track.

---

## Every month after that

When he pays:

```bash
cd ~/Desktop/apps/refill/spaetistock
npm run lizenz -- --kunde "Brudi Späti"
```

One command, no build, no deploy. Send him the printed WhatsApp message. He pastes the new
code under **Einstellungen → Lizenz → Neuen Code eingeben** (or on the lock screen if it
already locked) — it unlocks on the spot, no internet needed.

**If he doesn't pay:** do nothing. It locks itself on the last day. You never have to
"switch it off" — that's automatic.

**When you ship new features:** `npm run build:pwa` then `npm run deploy`. His phone picks the
new build up over the service worker: open the app **with internet**, close, reopen — up to
three times. His code keeps working across builds.

---

## What happens when it locks

He sees a screen: **"Testphase beendet"** (or "Lizenz abgelaufen") with your phone number,
the field for a new code, and a button **"Komplette Sicherung exportieren (JSON)"**.

- **His data is NOT deleted.** Everything stays on his phone.
- He should **not** delete or reinstall the app — that IS the only thing that would lose
  his data.
- When he pastes a new code, everything comes back exactly as it was.

Tell him this in advance so the lock screen doesn't panic him.

---

## If something goes wrong

| Problem                                   | What to do                                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Camera / scanner doesn't work             | Link must be **https**. In the browser: allow camera for this page. On iPhone: Einstellungen → Safari → Kamera → Erlauben         |
| Code says "ungültig"                      | He copied only part of it. Long-press the code in WhatsApp → Kopieren → Einfügen again. Whole message is fine too.                |
| New build but he still sees the old one   | He must open the app **with internet**, then close and reopen. Up to 3 times.                                                     |
| App looks broken / white screen           | Close the app fully (swipe away) and reopen                                                                                       |
| He lost his phone                         | Data is gone unless he exported a backup. Tell him to hit the export button in Import & Export once a week and mail it to himself |
| He wants it on a second phone             | Not possible right now — data lives on one phone only. This needs a server, tell me if he asks                                    |
| You typed the wrong contact number        | Run `EXPO_PUBLIC_CONTACT=... npm run build:pwa` again and redeploy                                                                |
| You lost `scripts/keys/lizenz-privat.key` | Restore it from your backup. No backup: `npm run lizenz:init --force` + rebuild + redeploy, and every customer needs a new code   |

---

## Honest limits — know these before he asks

- **One phone only.** No sync, no second device, no laptop view. Data lives in that one
  phone's browser storage.
- **It is not a till.** Sales are not tracked automatically. He books stock changes
  himself (or counts). If he expects an automatic cash register, this is not that.
- **Codes can be forwarded.** A code unlocks any phone until its date, with his shop name
  on it. Two shops sharing one code is the remaining loophole; a server check (ROADMAP,
  Option C) is the fix if that ever happens.
- **Backups are manual.** Nothing is saved to the cloud. The export button is the only
  backup.

---

## Quick reference

```bash
# folder
cd ~/Desktop/apps/refill/spaetistock

# once: signing keys (back up scripts/keys/lizenz-privat.key!)
npm run lizenz:init

# codes — printed with a ready WhatsApp message, logged in scripts/keys/lizenzen.csv
npm run lizenz -- --kunde "Späti Kreuzberg" --test          # 7-day trial, Premium
npm run lizenz -- --kunde "Späti Kreuzberg"                 # 30 days, Premium
npm run lizenz -- --kunde "Späti Kreuzberg" --basis         # 30 days, Basis
npm run lizenz -- --kunde "Späti Kreuzberg" --tage 90       # 3 months
npm run lizenz -- --kunde "Nachbar" --bis 2027-12-31 --kostenlos
npm run lizenz -- --liste                                   # who has what, until when
npm run lizenz -- --pruefen <code>                          # read a code

# build (+ set your number, stays) and put it online — same dist for every customer
EXPO_PUBLIC_CONTACT="Nodirbek, 0170 1234567" npm run build:pwa
npm run deploy                                              # all customer projects
DEPLOY_PROJECT=brudispaeti npm run deploy                   # one project

# try new features on the playground spaetistock.pages.dev (no code needed there)
npm run deploy:playground

# fallback if the script is broken — one project, branch fixed
npx wrangler pages deploy dist --project-name brudispaeti --branch main
```
