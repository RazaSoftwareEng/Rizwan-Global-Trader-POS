<#
  Rizwan Global Trader - connect a NEW Supabase project
  -----------------------------------------------------
  What it does:
    1. Runs supabase/setup_real.sql (full schema, migrations 001-012, no demo data)
    2. Deploys the admin-users Edge Function
    3. Creates the first admin login (optional)
    4. Writes .env with the new URL + publishable key

  Before you run it:
    - Create the project at https://supabase.com/dashboard
    - Create a Personal Access Token: https://supabase.com/dashboard/account/tokens

  Run from the project root:
    powershell -ExecutionPolicy Bypass -File scripts\connect-supabase.ps1
#>

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$api  = 'https://api.supabase.com/v1'

function Read-Secret([string]$prompt) {
  $s = Read-Host $prompt -AsSecureString
  [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}
function Step([string]$msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

# ---------- 1. Project details ----------
Step 'Project details'
$url = (Read-Host 'Project URL (https://xxxx.supabase.co)').Trim().TrimEnd('/')
if ($url -notmatch '^https://([a-z0-9]+)\.supabase\.co$') { throw "That doesn't look like a Supabase project URL: $url" }
$ref   = $Matches[1]
$token = Read-Secret 'Personal Access Token (sbp_...)'
$auth  = @{ Authorization = "Bearer $token" }

# ---------- 2. Keys ----------
Step 'Fetching API keys'
$keys = Invoke-RestMethod -Uri "$api/projects/$ref/api-keys?reveal=true" -Headers $auth
$publishable = ($keys | Where-Object { $_.type -eq 'publishable' } | Select-Object -First 1).api_key
$secret      = ($keys | Where-Object { $_.type -eq 'secret' }      | Select-Object -First 1).api_key
if (-not $publishable) { $publishable = ($keys | Where-Object { $_.name -eq 'anon' }).api_key }
if (-not $secret)      { $secret      = ($keys | Where-Object { $_.name -eq 'service_role' }).api_key }
if (-not $publishable) { $publishable = (Read-Host 'Publishable key not found - paste it (sb_publishable_...)').Trim() }
Write-Host 'Keys OK' -ForegroundColor Green

# ---------- 3. Database schema ----------
Step 'Running supabase/setup_real.sql'
$sql  = Get-Content -Raw -Encoding UTF8 (Join-Path $root 'supabase\setup_real.sql')
$body = [Text.Encoding]::UTF8.GetBytes((@{ query = $sql } | ConvertTo-Json -Compress))
Invoke-RestMethod -Method Post -Uri "$api/projects/$ref/database/query" -Headers $auth `
  -ContentType 'application/json; charset=utf-8' -Body $body | Out-Null
Write-Host 'Schema created' -ForegroundColor Green

# ---------- 4. Edge Function ----------
Step 'Deploying the admin-users Edge Function'
$env:SUPABASE_ACCESS_TOKEN = $token
Push-Location $root
try {
  npx --yes supabase@latest functions deploy admin-users --project-ref $ref --use-api
  if ($LASTEXITCODE -ne 0) { throw 'Function deploy failed' }
} finally {
  Pop-Location
  Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
}
Write-Host 'Function deployed' -ForegroundColor Green

# ---------- 5. First admin user ----------
Step 'First admin login (Enter to skip)'
$email = (Read-Host 'Admin email').Trim()
if ($email -and $secret) {
  $pass = Read-Secret 'Admin password (min 6 chars)'
  $user = @{ email = $email; password = $pass; email_confirm = $true; app_metadata = @{ role = 'admin' } } | ConvertTo-Json
  Invoke-RestMethod -Method Post -Uri "$url/auth/v1/admin/users" -ContentType 'application/json' -Body $user `
    -Headers @{ apikey = $secret; Authorization = "Bearer $secret" } | Out-Null
  Write-Host "Admin created: $email" -ForegroundColor Green
} elseif ($email) {
  Write-Host 'No secret key available - add the user in Dashboard > Authentication > Users (first user becomes admin).' -ForegroundColor Yellow
}

# ---------- 6. .env ----------
Step 'Writing .env'
$envFile = Join-Path $root '.env'
if (Test-Path $envFile) { Copy-Item $envFile "$envFile.bak" -Force; Write-Host 'Old .env saved as .env.bak' }
@"
VITE_SUPABASE_URL=$url
VITE_SUPABASE_PUBLISHABLE_KEY=$publishable
VITE_USE_MOCK=false
"@ | Set-Content -Encoding ascii $envFile

Write-Host "`nDone. Start the app with: npm run dev" -ForegroundColor Green
Write-Host 'On Vercel, update VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Project Settings > Environment Variables, then redeploy.'
