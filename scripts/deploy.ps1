# Deploy to Azure: puts the newest build from Downloads into this folder (if there is one), tidies older build zips in
# Downloads (keeps the 2 newest), then sends this folder to GitHub (branch main); GitHub Actions then puts it on Azure.
# Run it with "Deploy to Azure.bat". Works with Windows PowerShell 5.1 and PowerShell 7.
# 'Continue': git writes progress to stderr, which Windows PowerShell 5.1 would otherwise treat as an error.
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path -Parent $PSScriptRoot)
function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }
function Stop-Here($t) { Say ''; Say $t 'Red'; Say ''; Read-Host 'Press Enter to close'; exit 1 }
function Invoke-Git { & git @args 2>&1; if ($LASTEXITCODE -ne 0) { Stop-Here "git $($args -join ' ') failed. See the message above." } }

Say ''; Say '=== Novintix Quiz Platform: deploy to Azure ===' 'Cyan'; Say ''

# 1. Git and this repository
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Stop-Here 'Git is not installed. Install "Git for Windows" from https://git-scm.com/download/win, then run this again.' }
if (-not (Test-Path '.git')) { Stop-Here 'This folder is not the GitHub repository. Follow DEPLOY.md, step 1 (get the repository), then copy the files in.' }
$origin = (& git remote get-url origin 2>$null)
if ($origin -notmatch 'Novintix-Quiz') { Stop-Here "This folder is linked to '$origin', not Novintix-PoC/Novintix-Quiz." }

# 1b. A newer build in Downloads? Put it in this folder first (everything here is replaced except .git and .env).
function Get-ZipVersion($zipPath) {
  try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $z = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
    try {
      $e = $z.Entries | Where-Object { $_.FullName -eq 'public/version.json' } | Select-Object -First 1
      if (-not $e) { return $null }
      $r = New-Object System.IO.StreamReader($e.Open())
      try { return ($r.ReadToEnd() | ConvertFrom-Json) } finally { $r.Close() }
    } finally { $z.Dispose() }
  } catch { return $null }
}
$downloads = $null
try { $downloads = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path } catch { }
if (-not $downloads -or -not (Test-Path $downloads)) { $downloads = Join-Path $env:USERPROFILE 'Downloads' }
$here = $null
if (Test-Path 'public/version.json') { try { $here = (Get-Content 'public/version.json' -Raw | ConvertFrom-Json).version } catch { } }
$newest = $null
# The build you downloaded last (by the time the file arrived), whatever its number.
if (Test-Path $downloads) {
  $zips = Get-ChildItem -Path $downloads -Filter 'novintix-quiz-azure-*.zip' -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending
  foreach ($z in $zips) {
    $v = Get-ZipVersion $z.FullName
    if ($v -and $v.version) { $newest = @{ File = $z; Info = $v }; break }
  }
}
if ($newest -and (-not $here -or $newest.Info.version -ne $here)) {
  Say "The build you downloaded last: $($newest.File.Name)" 'White'
  Say "  $($newest.Info.version)  ($($newest.Info.summary))"
  Say "  This folder has: $here"
  if ($here -and [string]::CompareOrdinal($newest.Info.version, $here) -lt 0) { Say '  Note: its number is lower than the one in this folder. Put it in only if it is the build you mean to send.' 'Yellow' }
  $put = Read-Host 'Put it in this folder now? (everything here is replaced except .git and .env) Type Y and press Enter'
  if ($put -match '^[Yy]') {
    $keep = @('.git', '.env', '.deploy-url')
    Get-ChildItem -Force | Where-Object { $keep -notcontains $_.Name } | Remove-Item -Recurse -Force
    Expand-Archive -Path $newest.File.FullName -DestinationPath . -Force
    if (-not (Test-Path 'server.js') -or -not (Test-Path 'public/version.json')) { Stop-Here 'The zip did not unpack as expected. Download it again and run this again.' }
    Say "Build $($newest.Info.version) is now in this folder." 'Green'; Say ''
  } else { Say 'Keeping the files that are in this folder.'; Say '' }
}

# 1c. Tidy Downloads: keep the 2 build zips downloaded last; older ones go to the Recycle Bin (they can be restored
#     from there). Only files named novintix-quiz-azure-*.zip are touched.
if (Test-Path $downloads) {
  $all = @(Get-ChildItem -Path $downloads -Filter 'novintix-quiz-azure-*.zip' -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending)
  if ($all.Count -gt 2) {
    $old = $all | Select-Object -Skip 2
    $moved = 0
    try { Add-Type -AssemblyName Microsoft.VisualBasic } catch { }
    foreach ($f in $old) {
      try {
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($f.FullName, 'OnlyErrorDialogs', 'SendToRecycleBin')
        $moved++
      } catch { Say "  Could not move $($f.Name) to the Recycle Bin: $($_.Exception.Message)" 'Yellow' }
    }
    if ($moved) { Say "Tidied Downloads: $moved older build zip$(if ($moved -ne 1) { 's' }) moved to the Recycle Bin (kept the 2 newest: $($all[0].Name), $($all[1].Name))."; Say '' }
  }
}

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
& git status --short | Out-Host
Say ''
$go = Read-Host 'Send this build to the live site now? Type Y and press Enter'
if ($go -notmatch '^[Yy]') { Stop-Here 'Nothing was sent.' }

# 6. Commit and push to main (this starts the deployment on GitHub)
Invoke-Git add -A | Out-Null
# Never send secrets: settings files (env, .env, .env.local, ...), keys and certificates are taken back out.
$risky = @(& git diff --cached --name-only | Where-Object { $_ -match '(^|/)\.?env(\.[^/]*)?$' -and $_ -notmatch '\.env\.example$' -or $_ -match '\.(pem|pfx|p12|key)$' -or $_ -match '(^|/)(id_rsa|id_ed25519)' })
if ($risky.Count -gt 0) {
  foreach ($f in $risky) { & git reset -q HEAD -- "$f" }
  Stop-Here ("These files look like secrets and were NOT sent: " + ($risky -join ', ') + ". Rename a settings file to .env (with the dot) so git leaves it out, then run this again.")
}
& git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { Invoke-Git commit -m "Build $($ver.version): $($ver.summary)" | Out-Null }
Say 'Sending to GitHub...'
& git push origin HEAD:main
if ($LASTEXITCODE -ne 0) { Stop-Here "GitHub refused the push. If it says the branch is behind, someone else deployed meanwhile: run  git pull --rebase origin main  in this folder, then run this again. If it asks you to sign in, sign in with the GitHub account that has access to Novintix-PoC." }
Say 'Sent. GitHub is now building and deploying (usually 3 to 6 minutes).' 'Green'
Say 'Progress: https://github.com/Novintix-PoC/Novintix-Quiz/actions'

# 7. Wait until the live site shows the new build
# The live site: .deploy-url if you made one, else BASE_URL from .env (but not a localhost address, which is only for
# running on this PC), else the Quiz Live address on Azure.
$liveSite = 'https://quiz-live-ddc7cwfzdxhdadag.indiasouthcentral-01.azurewebsites.net'
$url = ''
if (Test-Path '.deploy-url') { $url = (Get-Content '.deploy-url' -Raw).Trim() }
if (-not $url -and (Test-Path '.env')) { $line = Select-String -Path '.env' -Pattern '^\s*BASE_URL\s*=' | Select-Object -First 1; if ($line) { $url = ($line.Line -split '=', 2)[1].Trim().Trim('"') } }
if ($url -match '^https?://(localhost|127\.0\.0\.1)') { $url = '' }
if (-not $url) { $url = $liveSite }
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
