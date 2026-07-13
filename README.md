# DailyForge — PWA

A standalone, installable version of the DailyForge tracker. Runs as a real
app on your phone's home screen, works offline, and stores your data on-device.

## 1. Run it locally

```bash
npm install
npm run dev
```

Open the printed `localhost` URL — on your phone, use your computer's local
IP instead (e.g. `http://192.168.1.x:5173`) as long as your phone is on the
same Wi-Fi.

## 2. Deploy it for real (so it has a stable HTTPS URL)

PWAs need HTTPS to install and to use notifications/service workers.
**Vercel** is the easiest free option and already matches the `/api` folder
included here:

```bash
npm install -g vercel
vercel
```

Follow the prompts (creates a free project + gives you a `https://your-app.vercel.app` URL).

Alternatives: Netlify, Cloudflare Pages, GitHub Pages (GitHub Pages doesn't
support the `/api` serverless function — you'd need a separate backend for
the food-photo feature if you go that route).

## 3. Set your Anthropic API key (for the food-photo feature)

1. Get a key at https://console.anthropic.com/settings/keys
2. In your Vercel project: **Settings → Environment Variables** →
   add `ANTHROPIC_API_KEY` = `sk-ant-...`
3. Redeploy (`vercel --prod`)

This keeps the key on the server (`api/analyze-food.js`) — it's never sent
to the phone, so it can't be extracted from the app.

> Note: the Anthropic API is billed per use (this is a paid API, separate
> from any Claude.ai subscription). Photo analysis calls are small and
> cheap, but keep an eye on usage if you're logging every meal.

## 4. Install it on your phone

**Android (Chrome):** open the deployed URL → menu (⋮) → **"Install app"**.
It installs like a native app, gets a home-screen icon, and can request
background-friendly notification permissions.

**iPhone (Safari, iOS 16.4+):** open the URL → Share button → **"Add to
Home Screen"**. Then open the app *from the home screen icon* at least once
— iOS only allows notification permission prompts for apps opened this way,
not from a regular Safari tab.

## 5. Notifications — what to expect

- Local scheduled notifications (water/walk reminders) will fire even if
  the phone is locked, as long as the app has been opened recently and the
  OS hasn't force-killed it. Android is more reliable here than iOS.
- If you want *guaranteed* server-triggered push notifications regardless
  of app state, that requires push infrastructure (e.g. `web-push` library
  + a subscription stored server-side) — a bigger step up from this
  starter. Happy to help build that next if local notifications aren't
  reliable enough for you in practice.

## Project structure

```
daily-forge-pwa/
├── api/
│   └── analyze-food.js      # serverless proxy to Anthropic (keeps API key server-side)
├── public/
│   ├── icons/                # app icons
│   └── manifest.json          # installability config
├── src/
│   ├── App.jsx                # the app (same UI as the Claude artifact version)
│   ├── main.jsx                # React entry point
│   └── storage.js              # localStorage-based persistence
├── index.html
├── package.json
└── vite.config.js             # includes vite-plugin-pwa for service worker + install prompt
```

## Customizing

All your routine times, targets, and reminder intervals live in the
in-app **Settings** tab and persist via `localStorage` — no code changes
needed to adjust your schedule.
