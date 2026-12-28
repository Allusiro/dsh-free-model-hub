<#
    FreeModel Hub - build script (Windows)

    Packs the current project into an npm-style tgz:
        <project>\dist\dsh-free-model-hub-<version>.tgz

    - Version is read from package.json (UTF-8); override with -Version <x.y.z>
      (patched into the staged copy only; source package.json is never touched).
    - No node/npm/pnpm required; uses C:\Windows\System32\tar.exe (or tar.exe on PATH).
    - Staging directory is created under the current user's temp directory
      ($env:TEMP, or the OS temp path when it is unset) and removed on exit.
    - Safe with spaces / non-ASCII characters in the project path (all paths via variables / -LiteralPath).

    Usage: powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1 [-Version 0.1.3]
#>
param(
    [string]$Version = ''
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot

function Resolve-TarExe {
    $sys = Join-Path $env:SystemRoot 'System32\tar.exe'
    if (Test-Path -LiteralPath $sys) { return $sys }
    $c = Get-Command tar.exe -ErrorAction SilentlyContinue
    if ($c) { return $c.Source }
    throw 'tar.exe not found (expected C:\Windows\System32\tar.exe)'
}

function Get-TempBase {
    if ($env:TEMP -and (Test-Path -LiteralPath $env:TEMP)) { return $env:TEMP }
    $tmp = [System.IO.Path]::GetTempPath()
    if ($tmp -and (Test-Path -LiteralPath $tmp)) { return $tmp }
    throw 'No writable temp directory (set $env:TEMP to an existing writable folder)'
}

function Test-Excluded([string]$Relative) {
    $leaf = Split-Path -Leaf $Relative
    $excludeNames = @('selftest.mjs', 'Thumbs.db', '.DS_Store', '.gitignore')
    $excludeDirs = @('node_modules', '.git', 'research', '.cache')
    foreach ($e in $excludeNames) { if ($leaf -like $e) { return $true } }
    foreach ($d in $excludeDirs) { if ($leaf -eq $d) { return $true } }
    if ($leaf -like '*.log') { return $true }
    if ($leaf -like '*.tmp') { return $true }
    return $false
}

# ---------- validate inputs ----------
$required = @('package.json', 'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'src', 'locale', 'docs')
foreach ($r in $required) {
    $p = Join-Path $ProjectRoot $r
    if (-not (Test-Path -LiteralPath $p)) { throw "Required file/dir missing: $p" }
}

$pkgJsonPath = Join-Path $ProjectRoot 'package.json'
$pkg = Get-Content -LiteralPath $pkgJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace($Version)) { $Version = [string]$pkg.version }
if ([string]::IsNullOrWhiteSpace($Version)) { throw 'No version: package.json lacks version and -Version was not given' }

# ---------- staging ----------
$tempBase = Get-TempBase
$staging = Join-Path $tempBase ('fmh-build-' + [Guid]::NewGuid().ToString('N'))
$pkgDir = Join-Path $staging 'package'

try {
    New-Item -ItemType Directory -Path $pkgDir -Force | Out-Null

    # ---------- decide file list ----------
    $files = @()
    if ($pkg.PSObject.Properties['files'] -and $pkg.files) {
        $files = @($pkg.files)
    } else {
        $files = @('index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'docs', 'src', 'locale', 'scripts')
    }
    $files += 'package.json'   # manifest is always staged

    foreach ($entry in $files) {
        $src = Join-Path $ProjectRoot $entry
        if (-not (Test-Path -LiteralPath $src)) { continue }   # optional entries may be absent
        $item = Get-Item -LiteralPath $src -Force
        if ($item.PSIsContainer) {
            Get-ChildItem -LiteralPath $src -Recurse -Force | ForEach-Object {
                $rel = $_.FullName.Substring($ProjectRoot.Length + 1)
                if (Test-Excluded $rel) { return }
                $dst = Join-Path $pkgDir $rel
                $dstParent = Split-Path -Parent $dst
                if (-not (Test-Path -LiteralPath $dstParent)) { New-Item -ItemType Directory -Path $dstParent -Force | Out-Null }
                Copy-Item -LiteralPath $_.FullName -Destination $dst -Force
            }
        }
        elseif ($entry -match '[*?]') {
            Get-ChildItem -LiteralPath (Split-Path -Parent $src) -Filter (Split-Path -Leaf $src) -Force | ForEach-Object {
                $rel = $_.FullName.Substring($ProjectRoot.Length + 1)
                if (Test-Excluded $rel) { return }
                Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $pkgDir $rel) -Force
            }
        }
        else {
            $rel = $entry.TrimStart('\', '/')
            if (Test-Excluded $rel) { return }
            $dst = Join-Path $pkgDir $rel
            $dstParent = Split-Path -Parent $dst
            if (-not (Test-Path -LiteralPath $dstParent)) { New-Item -ItemType Directory -Path $dstParent -Force | Out-Null }
            Copy-Item -LiteralPath $src -Destination $dst -Force
        }
    }

    # ---------- (possibly patched) package.json at package root ----------
    $stagePkg = Join-Path $pkgDir 'package.json'
    if ($Version -ne [string]$pkg.version) {
        $pkg.version = $Version
        $json = $pkg | ConvertTo-Json -Depth 10
        [IO.File]::WriteAllText($stagePkg, $json, (New-Object System.Text.UTF8Encoding($false)))
    }
    else {
        Copy-Item -LiteralPath $pkgJsonPath -Destination $stagePkg -Force
    }

    foreach ($must in @('package.json', 'index.js', 'client.js', 'icon.svg', 'cordis.patch.yml')) {
        if (-not (Test-Path -LiteralPath (Join-Path $pkgDir $must))) { throw "Missing in staged package: $must" }
    }

    # ---------- pack ----------
    $distDir = Join-Path $ProjectRoot 'dist'
    if (-not (Test-Path -LiteralPath $distDir)) { New-Item -ItemType Directory -Path $distDir -Force | Out-Null }
    $tgz = Join-Path $distDir ('dsh-free-model-hub-' + $Version + '.tgz')
    $tarExe = Resolve-TarExe

    Push-Location -LiteralPath $staging
    try {
        & $tarExe -czf $tgz package
        if ($LASTEXITCODE -ne 0) { throw "tar.exe failed with exit code $LASTEXITCODE" }
    }
    finally { Pop-Location }

    $size = (Get-Item -LiteralPath $tgz).Length
    Write-Host ('[OK] Built ' + $tgz + ' (' + [math]::Round($size / 1KB, 1) + ' KB)')
}
finally {
    if ($staging.StartsWith($tempBase, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $staging)) {
        Remove-Item -LiteralPath $staging -Recurse -Force
    }
}
