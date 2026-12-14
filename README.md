# Quiz Live on Azure

A live quiz and assessment platform with a host control screen, a live meeting dashboard, and a single join link for players.
It runs on **Azure App Service (Node.js)** with **Microsoft Entra ID** authentication and **MongoDB Atlas** storage.
Players join from any browser or phone using their organizational Microsoft account—no Teams admin approval or manual email entry is needed.

## Architecture & Hosting

- **Compute & Real-Time Sync:** Azure App Service (Linux, Node.js 24 LTS) running Express and native WebSockets (`/ws`) for live room state. Keep **Instance count = 1** and **Web sockets = On** so all players in a live room connect to the same in-memory game hub.
- **Authentication & Roles:** Single-tenant **Microsoft Entra ID** (OAuth 2.0 Authorization Code + PKCE). External guest accounts (`#EXT#`) are blocked. Admin and Host roles are stored in MongoDB (`roles` collection) and checked live on every request.
- **Database:** **MongoDB Atlas** (`quiz_live` database) with dedicated collections for `quizzes`, `results`, `attempts`, `groups`, `questionBanks`, `crossroads`, `dashboards`, `roles`, `sessions`, and `kv_store`.
- **Media Storage:** Uploaded question images and audio tracks are stored on persistent App Service disk (`/home/uploads`) so redeployments do not clear media files.

## Put it online (Azure App Service + GitHub Actions)

1. **MongoDB Atlas:** Create a cluster with a `quiz_live` database and allow Azure App Service's outbound IP addresses under **Network Access**.
2. **Microsoft Entra ID:** Register a single-tenant Web application and add `https://<your-app>.azurewebsites.net/auth/redirect` under **Authentication → Web → Redirect URIs**.
3. **Azure App Service:** Create a Linux **Node 24 LTS** Web App (Basic B1 or higher recommended for **Always On**), set **Startup Command** to `npm start`, and turn **Web sockets** and **HTTPS Only** to **On**.
4. **Environment Variables (App Settings):**
   - `NODE_ENV` = `production`
   - `SCM_DO_BUILD_DURING_DEPLOYMENT` = `false`
   - `BASE_URL` = `https://<your-app>.azurewebsites.net`
   - `ENTRA_REDIRECT_URI` = `https://<your-app>.azurewebsites.net/auth/redirect`
   - `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`
   - `MONGODB_URI` = `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/quiz_live?retryWrites=true&w=majority`
   - `SESSION_SECRET` = random 64-character hex string
   - `INITIAL_ADMIN_EMAIL` = primary admin's organizational email
   - `UPLOAD_DIR` = `/home/uploads`
5. **Deploy:** Push to the `main` branch on GitHub. The workflow in `.github/workflows/main_quiz-live.yml` installs production dependencies, packages `release.zip`, and deploys to Azure automatically.

## Run a quiz

- **Host screen:** Open `https://<your-app>.azurewebsites.net/host` → sign in with your Novintix Microsoft account → create or edit quizzes → **Host battle**.
- **In the Teams meeting:** **Share** the browser tab with the dashboard (**📊 Open dashboard**), and paste the **🔗 join link** in the chat.
- **Players:** Open the link, sign in with their organizational Microsoft account (verified name and email are applied automatically by the server), and play on their laptop or phone.
- **Results:** Finished Quiz Battles, Knowledge Tests, Self Assessments, and Crossroads launches save automatically to MongoDB and can be exported as **PDF reports**, **CSV**, or **Excel** from **Menu → Results**.

## Later

- **Add or remove hosts:** Open `/host` → **Menu → Manage hosts** (Admin only) and grant or revoke access by organizational email. No PINs or separate passwords are used.
- **Update the app:** Commit and push changes to the `main` branch; GitHub Actions builds and deploys the update automatically.
- **Load test:** With a game in the lobby, run `node scripts/simulate.js GAMECODE 120 https://<your-app>.azurewebsites.net` (note: production `/ws` connections require an authenticated Entra ID session).

## Files

| Path | What it is |
| --- | --- |
| `server.js` | Express entry point, session middleware, security headers, API bridge, and WebSocket server (`/ws`) |
| `src/auth.js` | Microsoft Entra ID PKCE login, tenant/guest validation, and live role middleware |
| `src/db.js` | MongoDB connection pool and collection index setup |
| `src/mongo-store.js` | Storage adapter routing prefixes to dedicated MongoDB collections and `/home/uploads` |
| `src/worker.js` | Core live game engine, scoring, WebSocket hub, and REST routes |
| `src/qbank.js` | Knowledge Tests and Self Assessment engine |
| `src/contest.js` | Crossroads scenario check engine |
| `src/insights.js` | Team insights facts and report generator |
| `src/culture-insights.js` | Crossroads dashboard insights generator |
| `src/personal-feedback.js` | Per-player quiz feedback generator |
| `public/` | Host, player, dashboard, jury, and panel frontend pages |
| `public/rt.js` | Live WebSocket client with auto-reconnect |
| `.github/workflows/main_quiz-live.yml` | GitHub Actions CI/CD workflow for Azure App Service |
| `scripts/simulate.js` | Bot players for load testing |