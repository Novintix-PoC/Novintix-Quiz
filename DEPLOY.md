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

## Putting a new build in
1. Open the `Novintix-Quiz` folder.
2. Delete everything in it **except** the hidden `.git` folder and your `.env` file, if you have one.
3. Unzip the new build into it.

## Deploying
1. Check that `public/version.json` has a new build number, and that `VERSION.md` has its entry. Builds from Claude already do.
2. Double-click **`Deploy to Azure.bat`**. It will:
   - check that this is the right repository, and that `.env` (secrets) is not being sent
   - remove old Cloudflare files if any are left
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

## If something goes wrong
- **"GitHub refused the push"**
  - If the branch is behind, someone deployed meanwhile. Run `git pull --rebase origin main` in the folder, then deploy again.
  - If it says you have no permission, ask the repository owner for write access.
- **The live site does not show the new build:** open the Actions page and the newest run. A red step shows the error.
- **Players see "Microsoft sign-in is not set up":** the App Service settings are missing the `ENTRA_*` values. Send this to whoever manages Azure.
- **To go back to the previous build:** on GitHub, open the previous commit and choose **Revert**, or ask for help. The live data in MongoDB is not changed by deploying.

## For whoever manages Azure (nothing needs changing for this build)
The App Service must keep:
- Node 24 LTS
- startup command `npm start`
- **Web sockets: On**
- **Instance count: 1**
- **HTTPS only: On**

It also needs these settings: `MONGODB_URI`, `SESSION_SECRET`, `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `ENTRA_REDIRECT_URI` (`https://<site>/auth/redirect`), `BASE_URL`, `INITIAL_ADMIN_EMAIL`, `UPLOAD_DIR=/home/uploads`.
