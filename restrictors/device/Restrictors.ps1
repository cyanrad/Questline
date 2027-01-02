#Requires -RunAsAdministrator
param(
    # The program of the helper, and whose apps it watches.
    [string]$Helper,
    [string]$User,
    # Sites whose addresses only the helper gives out.
    [string]$Names,
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$task = 'Questline Restrictors'
$server = '127.39.48.1'

if ($Names -or $Remove) {
    Get-DnsClientNrptRule | Where-Object Comment -eq $task | ForEach-Object { Remove-DnsClientNrptRule -Name $_.Name -Force }
}
if ($Names) {
    # Without somebody who answers, these sites would stay closed even with time left.
    Resolve-DnsName -Name ($Names -split ',')[0] -Server $server -Type A -DnsOnly -QuickTimeout | Out-Null
    # A name alone is only itself, and with a dot before it everything below it.
    $all = $Names -split ',' | ForEach-Object { $_; ".$_" }
    Add-DnsClientNrptRule -Namespace $all -NameServers $server -Comment $task
    Clear-DnsClientCache
    return
}

if ($Remove) {
    Clear-DnsClientCache
    Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
    Remove-Item -LiteralPath $PSScriptRoot -Recurse -Force
    return
}

# It runs as the user, in their own desktop, but with the rights of an administrator, so nothing else of theirs can
# end it. Every minute Windows looks whether it is still there, and does nothing if it is.
$action = New-ScheduledTaskAction -Execute $Helper -Argument '--restrictors'
$login = New-ScheduledTaskTrigger -AtLogOn -User $User
$again = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId $User -LogonType Interactive -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -Priority 5
Register-ScheduledTask -TaskName $task -Action $action -Trigger $login, $again -Settings $settings -Principal $principal -Description 'Closes what has no time left in Questline.' -Force | Out-Null
Start-ScheduledTask -TaskName $task
