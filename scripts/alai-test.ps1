param([ValidateSet('Save','Api','Web','Index','Check')][string]$Mode = 'Api', [switch]$PublicDns)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  if ($Mode -eq 'Web') {
    $env:VITE_API_BASE_URL = 'http://localhost:3000'
    npm.cmd run dev -- --port 5173 --strictPort
    exit $LASTEXITCODE
  }
  if ($env:OS -ne 'Windows_NT') { throw 'Use Windows PowerShell for this launcher.' }
  $file = Join-Path $env:LOCALAPPDATA 'Alai-Phase11-Test.xml'
  if ($Mode -in @('Api','Index','Check')) {
    $env:MONGODB_URI = (Import-Clixml -LiteralPath $file).GetNetworkCredential().Password
  }
  node -e "try { const u=new URL(process.env.MONGODB_URI); if(u.protocol==='mongodb+srv:' && u.username==='alai_test_app' && u.password && u.pathname==='/beach_safety_phase11b_test' && u.searchParams.get('authSource')==='admin') process.exit(0) } catch {} process.exit(1)"
  if ($LASTEXITCODE -ne 0) { throw 'Expected the configured alai_test_app test URI. No changes made.' }
  if ($Mode -eq 'Save') {
    $secret = ConvertTo-SecureString -String $env:MONGODB_URI -AsPlainText -Force
    [pscredential]::new('alai_test_app', $secret) | Export-Clixml -LiteralPath $file
    Write-Output 'Test connection saved for this Windows account.'
    return
  }
  $env:MONGODB_DB_NAME = 'beach_safety_phase11b_test'
  $env:ALAI_TEST_PUBLIC_DNS = if ($PublicDns) { '1' } else { '0' }
  $preload = @('--import','./scripts/test-preload.mjs')
  if (-not $PublicDns) {
    $preload = @('--require','./scripts/test-dns.cjs') + $preload
  }
  $env:PORT = '3000'
  if ($Mode -eq 'Check') {
    node @preload --import tsx scripts/check-mongodb.ts
    exit $LASTEXITCODE
  }
  if ($Mode -eq 'Index') {
    node @preload --import tsx scripts/index-coast.ts
    exit $LASTEXITCODE
  }
  npm.cmd run build:render
  if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
  node @preload dist-server/index.js
  exit $LASTEXITCODE
} finally {
  Pop-Location
}
