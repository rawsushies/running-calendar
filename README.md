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

Without Firebase, Calenderify runs in **demo mode** and saves data in your browser only.

## Share it with your buddy (Firebase, free)

1. Go to <https://console.firebase.google.com>, then **Add project**. Google Analytics isn't needed.
2. In the project, click the **web icon `</>`** to add a web app. Copy the `firebaseConfig` it shows.
3. Paste those values into `js/firebase-config.js`, replacing the `PASTE_ME` placeholders.
4. **Build → Firestore Database → Create database**. Pick a region close to you, e.g. `asia-southeast2` (Jakarta), and start in *production mode*.
5. In Firestore, open the **Rules** tab, paste the contents of [`firestore.rules`](firestore.rules), and click **Publish**.
6. Commit and push. The first visit creates the race list and default names.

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
