# Pushes new, changed or removed share files (share\*.json) and waits until they're online.
# Run from anywhere:  powershell -File web\tools\publish-shares.ps1
# Used at the end of publish-votes.ps1 too. Commits only share\*.json, nothing else.
$ErrorActionPreference = 'Stop'
$Site = 'https://abestman.github.io/scrobblestudio'
Set-Location (Split-Path $PSScriptRoot -Parent)          # the web folder (the git repository)

$lines = @(git status --porcelain -- 'share/*.json')
if (-not $lines.Count -or -not $lines[0]) { Write-Host 'No new or changed share files.'; exit 0 }
$files = $lines | ForEach-Object { [pscustomobject]@{ State = $_.Substring(0, 2).Trim(); Path = $_.Substring(3).Trim('"') } }
$files | ForEach-Object { Write-Host ("  {0,-2} {1}" -f $_.State, $_.Path) }

git add -A -- 'share/*.json'
git -c user.name=aBestman -c user.email=aBestman@users.noreply.github.com commit -q -m 'Share: update shared list files'
if ($LASTEXITCODE) { throw 'git commit failed.' }
git push -q
if ($LASTEXITCODE) { throw 'git push failed (see above). Nothing is online yet; run this script again when it is fixed.' }
Write-Host 'Pushed. Waiting for GitHub Pages to put them online...'

# Online = the file the website serves has the same "made" time as the one here (removed files: gone).
$deadline = (Get-Date).AddMinutes(10)
$todo = @($files)
while ($todo.Count -and (Get-Date) -lt $deadline) {
  $left = @()
  foreach ($f in $todo) {
    $url = "$Site/$($f.Path)?nc=$(Get-Random)"
    try {
      $live = (Invoke-WebRequest -UseBasicParsing $url).Content | ConvertFrom-Json
      if ($f.State -eq 'D') { $left += $f; continue }       # still there
      $local = Get-Content -Raw $f.Path | ConvertFrom-Json
      if ($live.made -ne $local.made) { $left += $f }
    } catch { if ($f.State -ne 'D') { $left += $f } }       # 404: fine when removed, not yet when new
  }
  $todo = $left
  if ($todo.Count) { Start-Sleep -Seconds 10 }
}
if ($todo.Count) { Write-Host "Not online after 10 minutes (GitHub Pages can be slow): $($todo.Path -join ', ')"; exit 1 }
Write-Host "Online: $Site/share/"
