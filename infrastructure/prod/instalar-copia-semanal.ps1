# Tarea de Windows «Nutrition AI - copia semanal»: cada domingo trae al portátil la última copia de producción
# (base de datos + fotos y reglas) con infrastructure/prod/traer-copias.sh. Es la única copia fuera del servidor.
#   powershell -File infrastructure\prod\instalar-copia-semanal.ps1          # instalar / reinstalar
#   powershell -File infrastructure\prod\instalar-copia-semanal.ps1 -Quitar  # quitar
# Deja el resultado en logs\copia-semanal.log. Si el portátil estaba apagado, se lanza al volver a encenderlo.
param([switch]$Quitar)

$Nombre = "Nutrition AI - copia semanal"
if ($Quitar) {
    Unregister-ScheduledTask -TaskName $Nombre -Confirm:$false
    Write-Output "Quitada: $Nombre"
    exit 0
}

$Raiz = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$Bash = @("$env:LOCALAPPDATA\Programs\Git\bin\bash.exe", "C:\Program Files\Git\bin\bash.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $Bash) { Write-Error "No encuentro Git Bash (bin\bash.exe de Git para Windows)"; exit 1 }
New-Item -ItemType Directory -Force (Join-Path $Raiz "logs") | Out-Null
$Orden = "cd '$($Raiz -replace '\\','/')' && { date -Is; bash infrastructure/prod/traer-copias.sh; } >> logs/copia-semanal.log 2>&1"
$Accion = New-ScheduledTaskAction -Execute $Bash -Argument "-lc `"$Orden`"" -WorkingDirectory $Raiz
$Disparador = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 11:00
$Ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
Register-ScheduledTask -TaskName $Nombre -Action $Accion -Trigger $Disparador -Settings $Ajustes -Force | Out-Null
Write-Output "Instalada: $Nombre (domingos 11:00; resultado en logs\copia-semanal.log)"
