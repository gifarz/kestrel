param(
    [string]$Namespace = "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4",
    [string]$MakerKey = "kestrel_deployer",
    [string]$TakerKey = "kestrel_taker",
    [string]$TakerAddr = "g1cv478nu42kmkgse3dw57jv7tyj96cew2t6hgrp",
    [string]$HomeDir = "c:\dev\hackathon\gnoland\.gnokeys",
    [string]$GnokeyBin = "$env:USERPROFILE\go\bin\gnokey.exe",
    [string]$Password = "",
    [string]$ChainId = "onyx-1",
    [string]$Remote = "https://rpc.onyx.testnets.gno.land:443",
    [string]$DexAddr = "g12w4ave48n0z6ge00fm64jvdjah5365rznvns2a",
    [switch]$SkipBootstrapAndFund
)

$ErrorActionPreference = "Stop"

$dexPkg = "gno.land/r/$Namespace/kestrel/dex"
$tokensPkg = "gno.land/r/$Namespace/kestrel/tokens"

function Call-Realm {
    param(
        [string]$Key,
        [string]$Pkg,
        [string]$Func,
        [string[]]$ArgsList = @(),
        [string]$Send = "",
        [string]$GasWanted = "25000000",
        [string]$GasFee = "1000000ugnot"
    )
    Write-Host "`n[$Key] $Pkg.$Func ($($ArgsList -join ', '))" -ForegroundColor Cyan
    $gnoArgs = @(
        "maketx", "call",
        "-pkgpath", $Pkg,
        "-func", $Func,
        "-gas-fee", $GasFee,
        "-gas-wanted", $GasWanted,
        "-chainid", $ChainId,
        "-remote", $Remote,
        "-home", $HomeDir,
        "-insecure-password-stdin",
        "-broadcast"
    )
    if ($Send -ne "") {
        $gnoArgs += @("-send", $Send)
    }
    foreach ($a in $ArgsList) {
        $gnoArgs += @("-args", $a)
    }
    $gnoArgs += $Key
    "$Password`n" | & $GnokeyBin @gnoArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Call failed: $Pkg.$Func"
    }
}

if (-not $SkipBootstrapAndFund) {
    # 1. Bootstrap flagship markets & VolGuard hook
    Call-Realm -Key $MakerKey -Pkg $dexPkg -Func "Bootstrap"

    # 3. Fund taker wallet with 40 GNOT for gas + trading
    Write-Host "`nFunding taker wallet ($TakerAddr) with 40 GNOT..." -ForegroundColor Cyan
    "$Password`n" | & $GnokeyBin maketx send `
        -to $TakerAddr `
        -send 40000000ugnot `
        -gas-fee 1000000ugnot `
        -gas-wanted 2000000 `
        -chainid $ChainId `
        -remote $Remote `
        -home $HomeDir `
        -insecure-password-stdin `
        -broadcast `
        $MakerKey
    if ($LASTEXITCODE -ne 0) { throw "Failed to fund taker wallet" }
}
$dexAddr = $DexAddr
Write-Host "Using DEX Realm Address: $dexAddr" -ForegroundColor Green

# 4. Maker: Faucet + Approve + Deposit + Single-TX Grids on GNOT-kUSD & kBTC-kUSD
Call-Realm -Key $MakerKey -Pkg $tokensPkg -Func "Faucet" -ArgsList @("kUSD")
Call-Realm -Key $MakerKey -Pkg $tokensPkg -Func "Faucet" -ArgsList @("kBTC")
Call-Realm -Key $MakerKey -Pkg $tokensPkg -Func "Approve" -ArgsList @("kUSD", $dexAddr, "10000000000")
Call-Realm -Key $MakerKey -Pkg $tokensPkg -Func "Approve" -ArgsList @("kBTC", $dexAddr, "1000000")

Call-Realm -Key $MakerKey -Pkg $dexPkg -Func "DepositGNOT" -Send "80000000ugnot"
Call-Realm -Key $MakerKey -Pkg $dexPkg -Func "DepositToken" -ArgsList @("kUSD", "8000000000")
Call-Realm -Key $MakerKey -Pkg $dexPkg -Func "DepositToken" -ArgsList @("kBTC", "800000")

Call-Realm -Key $MakerKey -Pkg $dexPkg -Func "PlaceGridOrders" -ArgsList @("GNOT-kUSD", "1880000", "2120000", "10", "5000000") -GasWanted "40000000" -GasFee "2000000ugnot"
Call-Realm -Key $MakerKey -Pkg $dexPkg -Func "PlaceGridOrders" -ArgsList @("kBTC-kUSD", "89500000000", "95500000000", "8", "50000") -GasWanted "40000000" -GasFee "2000000ugnot"

# 5. Taker: Faucet + Approve + Deposit + Real On-Chain Fills
Call-Realm -Key $TakerKey -Pkg $tokensPkg -Func "Faucet" -ArgsList @("kUSD")
Call-Realm -Key $TakerKey -Pkg $tokensPkg -Func "Approve" -ArgsList @("kUSD", $dexAddr, "5000000000")
Call-Realm -Key $TakerKey -Pkg $dexPkg -Func "DepositToken" -ArgsList @("kUSD", "5000000000")
Call-Realm -Key $TakerKey -Pkg $dexPkg -Func "DepositGNOT" -Send "15000000ugnot"

Call-Realm -Key $TakerKey -Pkg $dexPkg -Func "PlaceLimitOrder" -ArgsList @("GNOT-kUSD", "0", "2050000", "3000000", "0")
Call-Realm -Key $TakerKey -Pkg $dexPkg -Func "PlaceLimitOrder" -ArgsList @("GNOT-kUSD", "1", "1950000", "2000000", "0")
Call-Realm -Key $TakerKey -Pkg $dexPkg -Func "PlaceLimitOrder" -ArgsList @("kBTC-kUSD", "0", "94000000000", "20000", "0")

Write-Host "`nSeeding complete! Live gnoweb SVG orderbook:" -ForegroundColor Green
Write-Host "https://onyx.testnets.gno.land/r/$Namespace/kestrel/dex" -ForegroundColor Yellow
