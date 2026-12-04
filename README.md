# Quiz Live on Cloudflare (free)

A live quiz with a host control screen, a live dashboard and a join link for players.
It runs on Cloudflare's free plan, so there is no laptop to keep on and the address never changes.
Players join from any browser or phone, so no Teams admin approval is needed: paste the link in the meeting chat.

## Put it online (once, about 10 minutes)

1. Install [Node.js LTS](https://nodejs.org) if you haven't already.
2. Create a free Cloudflare account at https://dash.cloudflare.com/sign-up and confirm your email.
3. Unzip this folder somewhere easy, for example `Documents\quiz-live-cloudflare`.
4. Double-click **Deploy to Cloudflare.bat** and follow the three steps in the window:
   - Sign in: a browser opens, sign in, click **Allow**, and come back.
   - Upload: the first time, Cloudflare asks you to choose a `workers.dev` name (for example your company name).
   - Host PIN: type the PIN you want to use on the host screen.
5. When it says **Done**, copy the `https://quiz-live.YOURNAME.workers.dev` address it printed.

## Run a quiz

- Host screen: `https://quiz-live.YOURNAME.workers.dev/host` → enter your PIN → write or edit quizzes → **Launch**.
- In the Teams meeting: **Share** the browser tab with the dashboard (**📊 Open dashboard**), and paste the **🔗 join link** in the chat.
- Players open the link, type their name and play on their laptop or phone.
- At the end: **Download results (CSV)**.

Players type their name and work email before joining. Only addresses ending in the company domain are accepted (set in `wrangler.toml` as `ALLOWED_EMAIL_DOMAIN`). The email is not checked by a code, so it relies on players entering their own address. The results CSV includes each player's email, which is what you need to add up scores over several weeks.

Quizzes are saved on Cloudflare, so they are there next time from any computer.

## Later

- **Change the PIN:** double-click **Change host PIN.bat**.
- **Update the app** (if Claude sends you a new version): replace the files and double-click **Deploy to Cloudflare.bat** again.
- **Load test:** with a game in the lobby, run `node scripts/simulate.js GAMECODE 120 https://quiz-live.YOURNAME.workers.dev`. The bots use random emails.

## Free plan limits (Cloudflare Workers Free)

100,000 requests per day and 13,000 GB-seconds of Durable Object time per day. A 120-player, 20-question quiz uses a few thousand requests. Finished games are closed after 30 minutes so the app goes idle.

## Files

| Path | What it is |
| --- | --- |
| `src/worker.js` | The server: game engine, scoring, quiz storage (Cloudflare Durable Object) |
| `public/` | Host, player and dashboard pages |
| `public/rt.js` | Live connection to the server (WebSocket with auto-reconnect) |
| `wrangler.toml` | Cloudflare settings |
| `Deploy to Cloudflare.bat` | One-click upload |
| `Change host PIN.bat` | Change the host PIN |
| `scripts/simulate.js` | Bot players for load testing |

