$ErrorActionPreference='Stop'
if (!$env:ANDROID_HOME) { $env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk" }
if (!$env:JAVA_HOME) { $env:JAVA_HOME=Split-Path (Split-Path (Get-Command javac.exe).Source) }
$env:NODE_ENV="production"
$env:EXPO_NO_TELEMETRY="1"
$env:CI="1"
$version=(Get-Content "$PSScriptRoot\..\apps\mobile\package.json" -Raw | ConvertFrom-Json).version
Push-Location "$PSScriptRoot\..\apps\mobile\android"
try {
  # Gradle's default JS inputs can miss edits in shared npm workspaces.
  Remove-Item -LiteralPath 'app\build\generated\assets\react\release\index.android.bundle' -ErrorAction SilentlyContinue
  .\gradlew.bat :app:assembleRelease -x lint -x test '-PreactNativeArchitectures=x86_64,arm64-v8a' --max-workers=3 --console=plain
  if ($LASTEXITCODE -ne 0) { throw "Android packaging failed" }
  $release=New-Item -ItemType Directory -Force -Path "$PSScriptRoot\..\release\$version"
  Copy-Item app\build\outputs\apk\release\app-release.apk "$release\Tnote-$version-android.apk"
} finally { Pop-Location }
