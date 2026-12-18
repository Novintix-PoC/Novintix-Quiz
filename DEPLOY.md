# Deploying Quiz Live to Azure

You do not need Azure access. The live site (`quiz-live` on Azure App Service) is linked to this GitHub repository: every change sent to the `main` branch is deployed automatically by GitHub Actions in 3 to 6 minutes.

## What you need (once)
1. **Git for Windows:** https://git-scm.com/download/win (the default options are fine).
2. **Access to the repository** `Novintix-PoC/Novintix-Quiz` on GitHub (write access). The first time you deploy, a GitHub sign-in window may open. Sign in with that account.
3. **A copy of the repository on your PC.** Open a Command Prompt in the folder where you want it, and run:
   ```
   git clone https://github.com/Novintix-PoC/Novintix-Quiz.git
   ```
   This makes a `Novintix-Quiz` folder. That folder is where builds go and where you deploy from.

## Deploying a new build (one click)
1. Download the new build zip (`novintix-quiz-azure-<version>.zip`) into your **Downloads** folder. Leave the name as it is.
2. Double-click **`Deploy to Azure.bat`** in the `Novintix-Quiz` folder. It will:
   - find the newest build zip in Downloads. If it is newer than what is in the folder, it asks to put it in (type **Y**). It replaces everything in the folder **except** `.git` and `.env`, so nothing needs deleting by hand
   - tidy your **Downloads**: it keeps the 2 build zips you downloaded last and moves older `novintix-quiz-azure-*.zip` files to the **Recycle Bin** (restore one from there if you ever need it). Nothing else in Downloads is touched
   - check that this is the right repository, and that no settings file, key or certificate (`.env`, `env`, …) is being sent
   - refuse if the build number is the same as on GitHub
   - show the changes and ask you to type **Y**
   - send the build to GitHub `main`, which starts the deployment
   - wait until the live site shows the new build number, and say **"Live build … is on …"**
3. To watch progress, open https://github.com/Novintix-PoC/Novintix-Quiz/actions.

The file reads the site address from `BASE_URL` in your `.env`. Without a `.env`, it asks once and remembers it.

## Your `.env` file
- It holds the same settings as the live site: database, Microsoft sign-in, session secret.
- It is only for running the app on your own PC. **Deploying does not use it**, because the live site has its own copy of these settings in Azure.
- Keep it in the `Novintix-Quiz` folder next to `server.js`. It is listed in `.gitignore`, so git never sends it, and `Deploy to Azure.bat` stops if it ever would.
- `.env.example` shows the names it should have.

## The admin's backup sign-in
It is not shown on the site. When Microsoft sign-in is down, the admin opens **`/host?backup`** (for example `https://<site>/host?backup`) and signs in with the work email and the backup password set in Manage hosts. Keep this link to the admins. Five wrong passwords pause it for 15 minutes, and every try is recorded (Manage hosts → backup sign-in log).

## Teams alerts for the admin (once, after deploying)
1. In Teams, open the channel that should get the alerts (a private "Quiz Live admin" channel works well).
2. Choose **⋯** next to the channel name → **Workflows** → **Post to a channel when a webhook request is received**. Name it "Quiz Live", choose **Next**, then **Add workflow**, and copy the web address it shows.
3. On the site: **/host** → Menu → **Teams alerts**. Paste the address, tick the alerts you want, and choose **Save and send a test message**.
Keep that address private. To stop the alerts, choose **Turn off** on the same page.

## Telling people in Teams when a quiz opens
- **Group chats:** in Teams, open the group chat → **⋯** → **Workflows** → **Send webhook alerts to a chat** → Next → Add workflow, and copy the address. In the site: **Groups → Edit group → Link a Teams chat to this group**, paste it, and save.
- **Personal messages:** the admin builds one Power Automate flow, once. The steps are on **Menu → Teams alerts**, section 3. Paste its address there and use **Send me a test message**.
- **Hosts** then use **📣 Tell people in Teams** in the battle lobby, on a Self Assessment, or on a launched Knowledge Test.

## My results for players
Players open **/me** (or "My results" on the home page) and sign in with Microsoft. Nothing to set up.

## If something goes wrong
- **"GitHub refused the push"**
  - If the branch is behind, someone deployed meanwhile. Run `git pull --rebase origin main` in the folder, then deploy again.
  - If it says you have no permission, ask the repository owner for write access.
- **The live site does not show the new build:** open the Actions page and the newest run. A red step shows the error.
- **Players see "Microsoft sign-in is not set up":** the App Service settings are missing the `ENTRA_*` values. Send this to whoever manages Azure.
- **To go back to the previous build:** on GitHub, open the previous commit and choose **Revert**, or ask for help. The live data in MongoDB is not changed by deploying.

## For whoever manages Azure
The App Service plan must be **Basic (B1) or higher**. The Free plan allows only 5 live connections, so only about
3 players could join a game. The App Service must keep:
- Node 24 LTS
- startup command `npm start`
- **Web sockets: On** (live games)
- **Always On: On** (no slow first start in the morning)
- **Instance count: 1** (a live game lives in one server's memory; never scale out)
- **HTTPS only: On**

It also needs these settings: `MONGODB_URI`, `SESSION_SECRET`, `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `ENTRA_REDIRECT_URI` (`https://<site>/auth/redirect`), `BASE_URL`, `INITIAL_ADMIN_EMAIL`, `UPLOAD_DIR=/home/uploads`.
