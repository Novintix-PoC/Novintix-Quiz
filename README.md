# Quiz Live on Azure

A live quiz and learning platform for NovintiX:
- **Live quizzes** with a host screen, a meeting dashboard (board) and a single join link
- **Knowledge Tests** and **Self Assessments** from question banks
- **Crossroads** scenario checks
- **L&D courses** with approval, pilot testing and certificates

It runs on **Azure App Service (Node.js)** with **Microsoft Entra ID** sign-in and **MongoDB Atlas** storage.

## How it is put together
- **Server (`server.js`):** Express in front.
  - Security headers, including framing for the Microsoft Teams meeting stage.
  - Microsoft sign-in, the pages in `public/`, and live connections on `/ws`.
  - Keep **Instance count = 1** and **Web sockets = On**, so everyone in a live room reaches the same server.
- **The app (`src/hub.js` and the modules next to it):** every API route, live games, tests, Crossroads, host requests and courses.
- **Sign-in (`src/auth.js`):** one Microsoft sign-in (Authorization Code + PKCE, company tenant only, no external guests) for everyone.
  - **Players** sign in before they join. Their name and email come from Microsoft.
  - **Hosts, L&D and admins** get their rights from **Menu → Manage hosts**.
  - **The admin's backup password** works when Microsoft is down, at `/host?backup` (not shown on the site).
- **Data (`src/mongo-store.js`):** MongoDB Atlas, database `quiz_live`.
  - Collections: `quizzes`, `results`, `attempts`, `questionBanks`, `crossroads`, `groups`, `dashboards`, `sessions`, and `kv_store` for everything else (accounts, host requests, courses, …).
  - Uploaded pictures and music are kept on the App Service disk (`UPLOAD_DIR`, `/home/uploads`).
- **Accounts at start-up (`src/accounts.js`):** active admins and hosts from the older `roles` collection are moved into Manage hosts once. `INITIAL_ADMIN_EMAIL` always has an admin account.

## Deploy
Double-click **`Deploy to Azure.bat`**. It sends the build to GitHub (`main`), GitHub Actions (`.github/workflows/main_quiz-live.yml`) deploys it to App Service, and the file waits until the live site shows the new build number. See **[DEPLOY.md](DEPLOY.md)**.

## Settings
They are in Azure → App Service → Configuration → Application settings. `.env.example` lists them all, and none are new in this build. Locally, the same names go in a `.env` file next to `server.js`, which is never committed.

## Use it
- **Host:** open `/host` and sign in with Microsoft. Make quizzes, then **Host battle**. In a Teams meeting, share the **📊 dashboard** tab and paste the **🔗 join link** in the chat.
- **Players:** open the link, sign in with Microsoft, and play on a laptop or phone.
- **Results:** finished games, tests, self assessments and Crossroads launches are saved automatically. Export them as PDF, CSV or Excel from **Menu → Results**.
- **Add or remove hosts and L&D people:** **Menu → Manage hosts** (admin). People without access can ask at `/request`.
- **Load test:** with a game in the lobby, run `node scripts/simulate.js GAMECODE 120 https://<your-app>.azurewebsites.net`. Note that live players must be signed in on the real site.

## Files

| Path | What it is |
| --- | --- |
| `server.js` | Express server: headers, sign-in, API bridge, pages, `/ws` |
| `src/auth.js` | Microsoft Entra ID sign-in, and the token the pages use |
| `src/accounts.js` | Account moves at start-up |
| `src/db.js`, `src/mongo-store.js` | MongoDB connection and storage |
| `src/hub.js` | The app: routes, live games, accounts, results |
| `src/qbank.js`, `src/contest.js`, `src/courses.js`, `src/host-requests.js`, `src/handover.js` | Tests, Crossroads, L&D courses, host requests, handing content back |
| `src/insights.js`, `src/culture-insights.js`, `src/personal-feedback.js`, `src/azure-openai.js` | Reports and feedback (Azure OpenAI optional) |
| `public/` | Host, player, board, course and report pages |
| `Deploy to Azure.bat`, `scripts/deploy.ps1` | One-click deploy through GitHub |
| `VERSION.md`, `public/version.json` | Build log and the build number shown on every page |
