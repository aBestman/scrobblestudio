# Scrobble Studio release helper. Run from anywhere:
#   powershell -File tools\release.ps1           -> checks, then bumps the version (sw.js VERSION + every ?v= in the HTML)
#   powershell -File tools\release.ps1 -Check    -> only the checks, changes nothing
# Checks: every local script/stylesheet the HTML pages load exists, is in the service worker's FILES list and
# carries the current ?v=; every FILES entry exists; no text file starts with a byte-order mark.
# Afterwards: commit, push, and the phone picks it up with "Full reload".
param([switch]$Check)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$utf8 = New-Object Text.UTF8Encoding $false
$problems = @()

$sw = [IO.File]::ReadAllText("$root\sw.js")
if ($sw -notmatch 'const VERSION = "ss-v(\d+)"') { throw "sw.js: VERSION not found" }
$version = [int]$Matches[1]
$files = [regex]::Matches(($sw -split 'const FILES = \[')[1].Split(']')[0], '"([^"]+)"') | ForEach-Object { $_.Groups[1].Value }

foreach ($f in $files) { if ($f -ne "./" -and -not (Test-Path "$root\$f")) { $problems += "sw.js FILES lists a missing file: $f" } }

$pages = Get-ChildItem "$root\*.html"
foreach ($p in $pages) {
  $html = [IO.File]::ReadAllText($p.FullName)
  foreach ($m in [regex]::Matches($html, '(?:src|href)="((?:js|css)?[^"#:]*?\.(?:js|css))(?:\?v=(\d+))?"')) {
    $file = $m.Groups[1].Value; $v = $m.Groups[2].Value
    if (-not (Test-Path "$root\$file")) { $problems += "$($p.Name) loads a missing file: $file" }
    if ($files -notcontains $file) { $problems += "$($p.Name) loads $file, but sw.js FILES doesn't list it (it won't work offline)" }
    if ($v -eq "") { $problems += "$($p.Name) loads $file without ?v= (phones may keep an old copy)" }
    elseif ([int]$v -ne $version) { $problems += "$($p.Name) loads $file?v=$v, but the version is $version" }
  }
}
# The friends share page (share/): not cached by the app (sw.js skips share/), but versioned the same way.
$shared = Get-ChildItem "$root\share\*.html"
foreach ($p in $shared) {
  $html = [IO.File]::ReadAllText($p.FullName)
  foreach ($m in [regex]::Matches($html, '(?:src|href)="([^"#:]*?\.(?:js|css))(?:\?v=(\d+))?"')) {
    $file = $m.Groups[1].Value; $v = $m.Groups[2].Value
    if (-not (Test-Path "$($p.DirectoryName)\$file")) { $problems += "share/$($p.Name) loads a missing file: $file" }
    if ($v -eq "" -or [int]$v -ne $version) { $problems += "share/$($p.Name) loads $file without ?v=$version" }
  }
}
$pages = @($pages) + @($shared)
foreach ($t in Get-ChildItem $root -Recurse -Include *.js, *.css, *.html, *.json, *.webmanifest, *.md -File | Where-Object { $_.FullName -notmatch '\\\.git\\' }) {
  $b = [IO.File]::ReadAllBytes($t.FullName)
  if ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF) { $problems += "$($t.Name) starts with a byte-order mark" }
}

if ($problems.Count) { $problems | ForEach-Object { Write-Host "PROBLEM: $_" -ForegroundColor Red }; exit 1 }
Write-Host "Checks OK (version $version, $($files.Count) cached files, $($pages.Count) pages)" -ForegroundColor Green
if ($Check) { exit 0 }

$next = $version + 1
[IO.File]::WriteAllText("$root\sw.js", $sw.Replace("""ss-v$version""", """ss-v$next"""), $utf8)
foreach ($p in $pages) {
  $html = [IO.File]::ReadAllText($p.FullName)
  [IO.File]::WriteAllText($p.FullName, ($html -replace '\?v=\d+"', "?v=$next"""), $utf8)
}
Write-Host "Version $version -> $next. Now commit and push." -ForegroundColor Green
