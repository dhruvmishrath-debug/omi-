# Run on a provisioned Windows x64 builder. Never installs tools or publishes.
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if ($env:OS -ne 'Windows_NT') { throw 'Run on Windows.' }
    $builder = Join-Path $PSScriptRoot 'node_modules\.bin\electron-builder.cmd'
    if (!(Test-Path $builder) -or !(Test-Path 'node_modules\electron\dist\electron.exe')) {
        throw 'Missing local Electron build dependencies. No installer was produced.'
    }
    node --test startup.test.cjs
    if ($LASTEXITCODE -ne 0) { throw 'Desktop checks failed.' }
    $config = Get-Content -Raw package.json | ConvertFrom-Json
    $output = Join-Path $PSScriptRoot ('dist\Omi-Setup-' + $config.version + '.exe')
    if (Test-Path $output) { throw 'Archive the previous installer before rebuilding.' }
    & $builder --win nsis --x64 --publish never
    if ($LASTEXITCODE -ne 0 -or !(Test-Path $output)) { throw 'Installer build failed.' }
    foreach ($file in @($output, (Join-Path $PSScriptRoot 'dist\win-unpacked\Omi.exe'))) {
        if ((Get-AuthenticodeSignature -FilePath $file).Status -ne 'Valid') {
            throw "Signature check failed. Keep this build private. $file"
        }
    }
    Get-FileHash -Algorithm SHA256 $output
    Write-Output 'Verify the publisher identity and test on a clean PC before releasing.'
} finally {
    Pop-Location
}
