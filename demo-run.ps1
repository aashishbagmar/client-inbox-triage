Set-Location -LiteralPath 'C:\Users\bagma\Desktop\client-inbox-autoreply'
Clear-Host
Write-Host 'Client inbox triage | Run and inspect output' -ForegroundColor Cyan
Write-Host 'npm.cmd start -- client-inbox.json triage-output.json' -ForegroundColor DarkGray
npm.cmd start -- client-inbox.json triage-output.json
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Run failed.' -ForegroundColor Red
  exit $LASTEXITCODE
}
$result = Get-Content triage-output.json -Raw | ConvertFrom-Json
Write-Host "`nCompleted: $($result.messages_processed) messages. Output saved to triage-output.json." -ForegroundColor Green
Write-Host "`nReading triage-output.json: appointment draft (m05)" -ForegroundColor Cyan
$result.messages | Where-Object message_id -eq 'm05' | Select-Object message_id, disposition, ticket_id, ticket_status, draft | Format-List
Write-Host 'Reading triage-output.json: linked follow-up (m07)' -ForegroundColor Cyan
$result.messages | Where-Object message_id -eq 'm07' | Select-Object message_id, disposition, duplicate_of, action, draft | Format-List
Start-Sleep -Seconds 5
