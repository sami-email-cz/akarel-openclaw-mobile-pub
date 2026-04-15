param(
    [string]$Profile = "development"
)

# Build iOS dev client with VCS disabled (workaround for Windows file:// clone path issue)
$env:EAS_NO_VCS = '1'

Write-Host "Starting EAS iOS build with profile '$Profile' (EAS_NO_VCS=1)" -ForegroundColor Cyan

npx eas-cli build --platform ios --profile $Profile
