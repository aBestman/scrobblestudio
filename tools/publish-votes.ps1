# The whole round after changing the vote database, in one go:
#   1. publish the vote lists (asks for the password, checks for duplicate songs first)
#   2. push data\votes.enc.json and wait until GitHub Pages serves it
#   3. open Friends2000 in your browser: with the key remembered there (Settings -> vote lists, "Remember on this
#      device") it loads the new lists by itself and remakes every share kept up to date, saving them in share\
#      (link that folder once on the Friends2000 page)
#   4. push the new share files and wait until they're online (publish-shares.ps1)
# Run from anywhere:  powershell -File web\tools\publish-votes.ps1
#   -SkipPublish   start at step 2 (you already ran "votes_builder.py publish")
param([switch]$SkipPublish)
$ErrorActionPreference = 'Stop'
$Site = 'https://abestman.github.io/scrobblestudio'
Set-Location (Split-Path $PSScriptRoot -Parent)          # the web folder (the git repository)

if (-not $SkipPublish) {
  py -I tools\votes_builder.py publish
  if ($LASTEXITCODE) { Write-Host 'Not published: stopped.'; exit 1 }
}

$votes = 'data/votes.enc.json'
$updated = (Get-Content -Raw $votes | ConvertFrom-Json).updated
if (git status --porcelain -- $votes) {
  git add -- $votes
  git -c user.name=aBestman -c user.email=aBestman@users.noreply.github.com commit -q -m 'Update encrypted vote data'
  if ($LASTEXITCODE) { throw 'git commit failed.' }
  git push -q
  if ($LASTEXITCODE) { throw 'git push failed (see above).' }
  Write-Host "Pushed the vote lists ($updated). Waiting for GitHub Pages..."
} else { Write-Host "The vote lists ($updated) were already pushed. Checking they're online..." }

$deadline = (Get-Date).AddMinutes(10)
do {
  try { $live = ((Invoke-WebRequest -UseBasicParsing "$Site/$($votes)?nc=$(Get-Random)").Content | ConvertFrom-Json).updated } catch { $live = $null }
  if ($live -eq $updated) { break }
  Start-Sleep -Seconds 10
} while ((Get-Date) -lt $deadline)
if ($live -ne $updated) { Write-Host 'Not online after 10 minutes (GitHub Pages can be slow). Run again with -SkipPublish later.'; exit 1 }
Write-Host 'The vote lists are online.'

$start = Get-Date
Start-Process "$Site/#friends"
Write-Host ''
Write-Host 'Opened Friends2000. It updates the vote lists and remakes the shares kept up to date.'
Write-Host '(If it shows a "Save them" button, click it once: the browser wants permission for the share folder.)'
Write-Host 'Waiting for the new share files in share\ ... (press Enter to stop waiting)'
$deadline = (Get-Date).AddMinutes(15)
while ((Get-Date) -lt $deadline) {
  $new = @(Get-ChildItem share -Filter *.json | Where-Object { $_.LastWriteTime -gt $start })
  if ($new.Count -and ((Get-Date) - ($new | Measure-Object LastWriteTime -Maximum).Maximum).TotalSeconds -gt 8) { break }
  try { if ([Console]::KeyAvailable -and [Console]::ReadKey($true).Key -eq 'Enter') { break } } catch {}
  Start-Sleep -Seconds 2
}
& (Join-Path $PSScriptRoot 'publish-shares.ps1')
