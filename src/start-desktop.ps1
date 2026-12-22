$ErrorActionPreference = 'Stop'
# Serialize launches even when the shortcut is double-clicked during startup.
$gate = [Threading.Mutex]::new($false, 'Local\CodexAuto.Desktop.Start')
$owned = $false
try {
    try { $owned = $gate.WaitOne(0) }
    catch [Threading.AbandonedMutexException] { $owned = $true }
    if (!$owned) { Write-Output 'starting'; exit 0 }

    $sessionId = [Diagnostics.Process]::GetCurrentProcess().SessionId
    $apps = @(Get-Process -Name ChatGPT,chatgpt-desktop,Codex -ErrorAction SilentlyContinue |
        Where-Object { $_.SessionId -eq $sessionId -and
            ($_.ProcessName -ne 'Codex' -or $_.MainWindowHandle -ne [IntPtr]::Zero) })
    if ($apps.Count) {
        $window = $apps | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
        if ($window) {
            $shell = New-Object -ComObject WScript.Shell
            $null = $shell.AppActivate($window.Id)
        }
        Write-Output 'running'
        exit 0
    }

    $info = [Diagnostics.ProcessStartInfo]::new((Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\chatgpt-desktop.exe'))
    $info.UseShellExecute = $false
    $info.WorkingDirectory = $env:JEV_DESKTOP_PROJECT
    # The execution alias can otherwise cause Electron to pick a second profile.
    $profileDir = Join-Path $env:APPDATA 'Codex\web\Codex'
    $info.EnvironmentVariables['CODEX_ELECTRON_USER_DATA_PATH'] = $profileDir
    $info.Arguments = '--user-data-dir="' + $profileDir + '"'
    $process = [Diagnostics.Process]::Start($info)
    if ($process.WaitForExit(1500) -and $process.ExitCode -ne 0) {
        throw "ChatGPT startup failed ($($process.ExitCode))"
    }
    Write-Output 'launched'
} finally {
    if ($owned) { $gate.ReleaseMutex() }
    $gate.Dispose()
}
