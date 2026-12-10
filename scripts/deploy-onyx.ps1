<#
.SYNOPSIS
    Deploys all 6 Kestrel packages and realms to Gno.land onyx-1 testnet in dependency order.
.EXAMPLE
    .\scripts\deploy-onyx.ps1 -Namespace "g1youraddress..." -KeyName "mykey"
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Namespace,

    [Parameter(Mandatory = $true)]
    [string]$KeyName,

    [string]$ChainId = "onyx-1",
    [string]$Remote = "https://rpc.onyx.testnets.gno.land:443",
    [string]$GasFee = "2000000ugnot",
    [string]$GasWanted = "60000000",
    [int]$SkipFirst = 0,
    [string]$HomeDir = "",
    [string]$GnokeyBin = "gnokey",
    [string]$Password = ""
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$srcRoot = Join-Path $repoRoot "contracts\gno.land"
$stageRoot = Join-Path $repoRoot ".deploy-stage\gno.land"

if (Test-Path $stageRoot) {
    Remove-Item -Recurse -Force $stageRoot
}

$packages = @(
    @{ Rel = "p\kestrel\tickmath"; Pkg = "gno.land/p/$Namespace/kestrel/tickmath" },
    @{ Rel = "p\kestrel\hook";     Pkg = "gno.land/p/$Namespace/kestrel/hook" },
    @{ Rel = "p\kestrel\orderbook";Pkg = "gno.land/p/$Namespace/kestrel/orderbook" },
    @{ Rel = "r\kestrel\tokens";      Pkg = "gno.land/r/$Namespace/kestrel/tokens" },
    @{ Rel = "r\kestrel\volhook";     Pkg = "gno.land/r/$Namespace/kestrel/volhook" },
    @{ Rel = "r\kestrel\loyaltyhook"; Pkg = "gno.land/r/$Namespace/kestrel/loyaltyhook" },
    @{ Rel = "r\kestrel\dex";         Pkg = "gno.land/r/$Namespace/kestrel/dex" }
)

Write-Host "Staging Kestrel contracts under namespace '$Namespace'..." -ForegroundColor Cyan

foreach ($item in $packages) {
    $srcDir = Join-Path $srcRoot $item.Rel
    $dstDir = Join-Path $stageRoot $item.Rel
    New-Item -ItemType Directory -Force -Path $dstDir | Out-Null

    Get-ChildItem -Path $srcDir -File | Where-Object { $_.Name -notlike "*_test.gno" } | ForEach-Object {
        $content = Get-Content -Raw $_.FullName
        $content = $content.Replace("gno.land/p/kestrel/", "gno.land/p/$Namespace/kestrel/")
        $content = $content.Replace("gno.land/r/kestrel/", "gno.land/r/$Namespace/kestrel/")
        $content = $content.Replace("/r/kestrel/dex", "/r/$Namespace/kestrel/dex")
        Set-Content -NoNewline -Path (Join-Path $dstDir $_.Name) -Value $content
    }
}

$idx = 0
foreach ($item in $packages) {
    $idx++
    if ($idx -le $SkipFirst) {
        Write-Host "`nSkipping already deployed $($item.Pkg)..." -ForegroundColor DarkGray
        continue
    }
    $dstDir = Join-Path $stageRoot $item.Rel
    Write-Host "`nDeploying $($item.Pkg)..." -ForegroundColor Green
    $gnoArgs = @(
        "maketx", "addpkg",
        "-pkgpath", $item.Pkg,
        "-pkgdir", $dstDir,
        "-chainid", $ChainId,
        "-remote", $Remote,
        "-gas-fee", $GasFee,
        "-gas-wanted", $GasWanted,
        "-max-deposit", "10000000ugnot",
        "-broadcast"
    )
    if ($HomeDir -ne "") {
        $gnoArgs += @("-home", $HomeDir)
    }
    if ($Password -ne "") {
        $gnoArgs += "-insecure-password-stdin"
        $gnoArgs += $KeyName
        "$Password`n" | & $GnokeyBin @gnoArgs
    } else {
        $gnoArgs += $KeyName
        & $GnokeyBin @gnoArgs
    }
    if ($LASTEXITCODE -ne 0) {
        throw "Deployment failed for $($item.Pkg)"
    }
}

Write-Host "`nAll 6 Kestrel packages and realms deployed to $ChainId!" -ForegroundColor Cyan
Write-Host "gnoweb URL: https://onyx.testnets.gno.land/r/$Namespace/kestrel_dex" -ForegroundColor Yellow
