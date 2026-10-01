# Handover — giving SpätiStock to the kiosk owner

Everything you need, in order. Written for the day you hand it over.

**The deal you're offering:** 30 days free trial → then **15 €/month (Basis)**, or
**20 €/month (Premium)** with the analytics.

---

## Before you leave the house (15 minutes)

### Step 1 — Put your phone number in the app

When the app locks, it shows a screen saying "contact ‹name›". Right now that says only
`Nodirbek`. Put your real number in so he can reach you.

Open Terminal, then:

```bash
cd ~/Desktop/apps/refill/spaetistock
EXPO_PUBLIC_CONTACT="Nodirbek, 0170 1234567" npm run renew
```

Replace `0170 1234567` with your actual number. Keep the quotes.

**What this does:** builds the app fresh, sets the lock date to exactly 30 days from
today, and puts your number on the lock screen. Takes about a minute.

**Run this on the day you hand it over**, not earlier — the 30 days start counting from
the moment you run this command. Run it the morning of, and he gets the full month.

You'll see this at the end:

```
verify-build: ok, Testphase endet 2026-10-08.
```

That date is when it locks. Write it down.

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

**Playground:** new features are tried out on **`spaetistock.pages.dev`** before he gets them:

```bash
npm run deploy:playground
```

It builds into its own folder (`dist-playground`, never `dist`), runs for 365 days and shows
up on a phone as **"Späti TEST"**, so it cannot be confused with his app. It has its own
statistics too.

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
- [ ] Einstellungen shows "Testphase bis …" with the right date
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

> **There is no automatic install button on iPhone** — Apple doesn't allow it, and on
> Android Chrome only shows one sometimes. The app now displays a hint with the right
> steps for his phone after a few seconds. The manual way above always works.

**This step matters.** Tell him: always open it from the home screen icon, not from the
browser. In the browser the phone can throw his data away after a while. As an installed
app it's safe.

### Step 4b — Say that the link is personal

There is **no login and no password**. Anyone he forwards the link to can use the app for
free until the same expiry date. Their data would be separate (no privacy problem), but
you'd earn nothing.

Say one sentence: _"Der Link ist für dich persönlich, bitte nicht weitergeben."_

See [ROADMAP.md](ROADMAP.md) for how to fix this properly once there's a second customer.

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

> "Du hast jetzt 30 Tage kostenlos, bis zum **8.10.** Danach kostet es **15 € im Monat**.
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
npm run renew
npm run deploy
```

Two commands. `npm run renew` always sets the lock 30 days from **today**, so you never
calculate a date. Same project name = same link = his app just updates itself.

Then message him:

> "Ist verlängert. Mach die App einmal auf, schließ sie, und mach sie nochmal auf."

**Why twice:** the phone only notices the new version when the app is opened while online,
and sometimes needs a second open to actually switch over. I tested this — it can take up
to three opens. If he's impatient, tell him to wait a minute and open it again.

**If he doesn't pay:** do nothing. It locks itself on day 30. You never have to "switch it
off" — that's automatic.

---

## What happens when it locks

He sees a screen: **"Testphase beendet"** with your phone number, and a button
**"Komplette Sicherung exportieren (JSON)"**.

- **His data is NOT deleted.** Everything stays on his phone.
- He should **not** delete or reinstall the app — that IS the only thing that would lose
  his data.
- When you renew, everything comes back exactly as it was.

Tell him this in advance so the lock screen doesn't panic him.

---

## If something goes wrong

| Problem                            | What to do                                                                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Camera / scanner doesn't work      | Link must be **https**. In the browser: allow camera for this page. On iPhone: Einstellungen → Safari → Kamera → Erlauben         |
| He renewed but it's still locked   | He must open the app **with internet**, then close and reopen. Up to 3 times.                                                     |
| App looks broken / white screen    | Close the app fully (swipe away) and reopen                                                                                       |
| He lost his phone                  | Data is gone unless he exported a backup. Tell him to hit the export button in Import & Export once a week and mail it to himself |
| He wants it on a second phone      | Not possible right now — data lives on one phone only. This needs a server, tell me if he asks                                    |
| You typed the wrong contact number | Just run the `EXPO_PUBLIC_CONTACT=...` command again and redeploy                                                                 |

---

## Honest limits — know these before he asks

- **One phone only.** No sync, no second device, no laptop view. Data lives in that one
  phone's browser storage.
- **It is not a till.** Sales are not tracked automatically. He books stock changes
  himself (or counts). If he expects an automatic cash register, this is not that.
- **If he wipes his browser data, the trial resets** and he'd get it free again. He'd also
  lose all his stock data doing it, which is why it doesn't really happen. If you ever
  sell this for real money to strangers, you need a server check instead.
- **Backups are manual.** Nothing is saved to the cloud. The export button is the only
  backup.

---

## Quick reference

```bash
# folder
cd ~/Desktop/apps/refill/spaetistock

# renew for 30 days from today (+ set your number)
EXPO_PUBLIC_CONTACT="Nodirbek, 0170 1234567" npm run renew

# renew only — keeps the number AND the package from last time
npm run renew

# switch him to Premium (stays Premium for every renewal after that)
EXPO_PUBLIC_PREMIUM=1 npm run renew

# back to Basis (also stays)
EXPO_PUBLIC_PREMIUM=0 npm run renew

# free customer (neighbour, pilot): hides all prices in his app, shows "kostenlos" (stays)
EXPO_PUBLIC_FREE=1 npm run renew

# put it online for him, checked (same command every time, only from branch main)
# — prints BASIS or PREMIUM first, so you see which package he is about to get
npm run deploy

# try new features on the playground spaetistock.pages.dev
npm run deploy:playground

# fallback if the script is broken — only his app, branch fixed
npx wrangler pages deploy dist --project-name brudispaeti --branch main

# different trial length, just this once
EXPO_PUBLIC_TRIAL_DAYS=14 npm run renew
```
