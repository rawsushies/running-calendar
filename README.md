# Calenderify

A shared running calendar for two running buddies.

- **Propose a run** on any day: distance, target pace, start time, run type, location and notes.
- **Join** your buddy's proposal, or tap **"Can't make it: suggest another date"**.
- When your buddy suggests a different date, you get a banner. **"Remove mine & join"** deletes your proposal and moves you to their date in one tap.
- **Month totals:** km and runs done together, planned together, and both combined.
- **Road to race day:** every joint km from day one up to each race (Jakim 2027, JRF 2027, Bormar 2027, or any race you add), split into done and planned, with a countdown.

Only runs you're **both** in count toward the totals. A solo proposal shows on the calendar but isn't counted until the other person joins.

## Try it locally

```bash
npm start        # serves at http://localhost:8080
npm test         # unit tests for the totals
```

Running locally uses the same live Firebase database as the real site. To try things without touching real data, set `apiKey` back to `'PASTE_ME'` in `js/firebase-config.js`, and Calenderify switches to a demo mode that saves to your browser only.

## Firebase (already set up)

Calenderify is connected to the Firebase project **`calenderify-run`**. Its Firestore database is in `asia-southeast2` (Jakarta), on the free Spark plan.
The config lives in `js/firebase-config.js`. Firebase web keys are meant to be public, and access is controlled by `firestore.rules`.

To change the rules, edit `firestore.rules`, then run:

```bash
npx firebase-tools deploy --only firestore
```

> Anyone with the link can view and edit, since there's no login. Keep the link between the two of you.

## Put it online (GitHub Pages)

1. Merge into `main`.
2. In the repo, go to **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Each push to `main` runs the tests and deploys. Your site will be at `https://<your-username>.github.io/running-calendar/`.

## First use

- Each person opens the site and taps their name. The device remembers it, and the switch at the top changes it.
- Tap ⚙️ to set your real names.
- The race dates are **placeholders** marked "Date TBC". Tap a race, then **Edit**, to set the real date and tick *confirmed* once the organiser announces it. Use **+ Race** to add more.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `styles.css` | Page and styles |
| `js/app.js` | Calendar, dialogs and the proposal flow |
| `js/stats.js` | Month and race-day totals (pure functions, unit tested) |
| `js/store.js` | Saves to Firestore, or to localStorage in demo mode |
| `js/firebase-config.js` | Your Firebase keys |
| `firestore.rules` | Database security rules |
