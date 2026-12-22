$ErrorActionPreference = 'Stop'
$target = Join-Path $env:LOCALAPPDATA 'CodexAuto'
$node = Join-Path $env:ProgramFiles 'nodejs\node.exe'
if (!(Test-Path -LiteralPath $node)) { throw "Install Node.js in $env:ProgramFiles\nodejs" }
if (Get-Process -Name ChatGPT,chatgpt-desktop -ErrorAction SilentlyContinue) {
    throw 'Exit ChatGPT from the system tray before installing.'
}
$project = Join-Path $env:USERPROFILE 'Documents\Codex'
New-Item -ItemType Directory -Force -Path $project, "$target\src" | Out-Null
if ($PSScriptRoot -ne $target) {
    Copy-Item -LiteralPath "$PSScriptRoot\Auto.cmd", "$PSScriptRoot\package.json" -Destination $target
    Get-ChildItem "$PSScriptRoot\src" -File |
        Where-Object { $_.Extension -in '.js','.cs','.ps1' -and $_.Name -notlike '*.test.js' } |
        Copy-Item -Destination "$target\src"
}
& $node "$target\src\desktop.js" --prepare --project $project
if ($LASTEXITCODE -ne 0) { throw 'Launcher build failed.' }
$desktop = [Environment]::GetFolderPath('Desktop')
$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $desktop 'Codex Auto.lnk'))
$link.TargetPath = Join-Path $target 'Auto.cmd'
$link.WorkingDirectory = $target
$link.Description = 'Codex Auto - Luna, Sol, Astra'
$app = Get-AppxPackage OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1
if ($app) { $link.IconLocation = (Join-Path $app.InstallLocation 'app\ChatGPT.exe') + ',0' }
$link.Save()
