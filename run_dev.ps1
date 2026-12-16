# Launch Admin API
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location 'D:\mandap\adminpanel\api'; npm run start:dev"

# Launch Admin Web
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location 'D:\mandap\adminpanel\web'; npm run dev"

# Launch Flutter Application
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location 'D:\mandap\application'; & 'D:\flutter\bin\flutter.bat' run -d chrome"

Write-Host "Launched Admin API, Admin Web, and Flutter App in separate windows!" -ForegroundColor Green
