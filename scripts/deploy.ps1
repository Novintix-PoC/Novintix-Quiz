# Deploy to Azure: sends this folder to GitHub (branch main); GitHub Actions then puts it on Azure App Service.
# Run it with "Deploy to Azure.bat". Works with Windows PowerShell 5.1 and PowerShell 7.
# 'Continue': git writes progress to stderr, which Windows PowerShell 5.1 would otherwise treat as an error.
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path -Parent $PSScriptRoot)
function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }
function Stop-Here($t) { Say ''; Say $t 'Red'; Say ''; Read-Host 'Press Enter to close'; exit 1 }
function Invoke-Git { & git @args 2>&1; if ($LASTEXITCODE -ne 0) { Stop-Here "git $($args -join ' ') failed. See the message above." } }

Say ''; Say '=== Quiz Live: deploy to Azure ===' 'Cyan'; Say ''

# 1. Git and this repository
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Stop-Here 'Git is not installed. Install "Git for Windows" from https://git-scm.com/download/win, then run this again.' }
if (-not (Test-Path '.git')) { Stop-Here 'This folder is not the GitHub repository. Follow DEPLOY.md, step 1 (get the repository), then copy the files in.' }
$origin = (& git remote get-url origin 2>$null)
if ($origin -notmatch 'Novintix-Quiz') { Stop-Here "This folder is linked to '$origin', not Novintix-PoC/Novintix-Quiz." }

# 2. Never send the secret settings file
if (Test-Path '.env') {
  & git ls-files --error-unmatch .env *> $null
  if ($LASTEXITCODE -eq 0) { Stop-Here '.env is in the repository. It holds secrets and must not be sent. Ask for help before going on.' }
}

# 3. Files from older builds that are no longer used
foreach ($old in @('src/worker.js', 'wrangler.toml', 'Deploy to Cloudflare.bat', 'Change host PIN.bat', 'server/index.mjs', 'server/store.mjs')) {
  if (Test-Path $old) { Remove-Item -Force $old; Say "Removed old file: $old" }
}

# 4. The build number must be new
$ver = Get-Content 'public/version.json' -Raw | ConvertFrom-Json
Say "This build:   $($ver.version)  ($($ver.summary))" 'White'
Invoke-Git fetch origin main | Out-Null
$liveJson = (& git show origin/main:public/version.json 2>$null) -join "`n"
$liveVer = if ($liveJson) { ($liveJson | ConvertFrom-Json).version } else { '' }
Say "On GitHub:    $liveVer"
if ($liveVer -eq $ver.version) { Stop-Here 'The build number is the same as on GitHub. Update public/version.json (and add a VERSION.md entry) before deploying.' }

# 5. What will be sent
Say ''; Say 'Changes to send:' 'White'
& git status --short
Say ''
$go = Read-Host 'Send this build to the live site now? Type Y and press Enter'
if ($go -notmatch '^[Yy]') { Stop-Here 'Nothing was sent.' }

# 6. Commit and push to main (this starts the deployment on GitHub)
Invoke-Git add -A | Out-Null
& git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { Invoke-Git commit -m "Build $($ver.version): $($ver.summary)" | Out-Null }
Say 'Sending to GitHub...'
& git push origin HEAD:main
if ($LASTEXITCODE -ne 0) { Stop-Here "GitHub refused the push. If it says the branch is behind, someone else deployed meanwhile: run  git pull --rebase origin main  in this folder, then run this again. If it asks you to sign in, sign in with the GitHub account that has access to Novintix-PoC." }
Say 'Sent. GitHub is now building and deploying (usually 3 to 6 minutes).' 'Green'
Say 'Progress: https://github.com/Novintix-PoC/Novintix-Quiz/actions'

# 7. Wait until the live site shows the new build
$url = ''
if (Test-Path '.env') { $line = Select-String -Path '.env' -Pattern '^\s*BASE_URL\s*=' | Select-Object -First 1; if ($line) { $url = ($line.Line -split '=', 2)[1].Trim().Trim('"') } }
if (-not $url -and (Test-Path '.deploy-url')) { $url = (Get-Content '.deploy-url' -Raw).Trim() }
if (-not $url) { $url = (Read-Host 'Address of the live site (for example https://quiz-live.azurewebsites.net), or Enter to skip').Trim(); if ($url) { Set-Content '.deploy-url' $url } }
if ($url) {
  $url = $url.TrimEnd('/')
  Say "Waiting for $url to show build $($ver.version)..."
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Seconds 20
    try { $live = Invoke-RestMethod -Uri "$url/version.json?t=$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())" -TimeoutSec 15 } catch { $live = $null }
    if ($live -and $live.version -eq $ver.version) { Say ''; Say "Live build $($live.version) is on $url" 'Green'; Say ''; Read-Host 'Done. Press Enter to close'; exit 0 }
    Write-Host '.' -NoNewline
  }
  Say ''; Say 'The site does not show the new build yet. Check the progress page above; if the run failed, open it to see why.' 'Yellow'
}
Read-Host 'Press Enter to close'
