param(
    [string]$Questline = "$PSScriptRoot\..\release\questline.exe",
    [switch]$Remove
)

# Run once as the user whose apps should be restricted. No elevation.
$ErrorActionPreference = 'Stop'
$user = [Security.Principal.WindowsIdentity]::GetCurrent()
$name = "Questline Restrictors ($($user.User.Value))"
if ($Remove) {
    Stop-ScheduledTask -TaskName $name
    Unregister-ScheduledTask -TaskName $name -Confirm:$false
    return
}
$exe = (Resolve-Path -LiteralPath $Questline).ProviderPath
$action = New-ScheduledTaskAction -Execute $exe -Argument '--restrictors'
$login = New-ScheduledTaskTrigger -AtLogOn -User $user.Name
$principal = New-ScheduledTaskPrincipal -UserId $user.Name -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $name -Action $action -Trigger $login -Settings $settings -Principal $principal -Description 'Applies your approved Questline restrictors, including while the tray is closed.' -Force
Start-ScheduledTask -TaskName $name
