# Run locally from the project root in PowerShell 7. Do not record the terminal session.
$ErrorActionPreference = 'Stop'
$displayName = Read-Host 'Administrator display name'
$email = Read-Host 'New administrator email'
$password = Read-Host 'Password (8 to 128 characters)' -AsSecureString
try {
    $credentials = [System.Net.NetworkCredential]::new('', $password)
    @{ name = $displayName; email = $email; password = $credentials.Password } |
      ConvertTo-Json -Compress |
      docker compose exec -T api node dist/admin.mjs
    if ($LASTEXITCODE -ne 0) { throw 'No administrator created.' }
} finally {
    $credentials = $null
    $password.Dispose()
}
