param([switch]$Local)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
function Invoke-Checked([string]$Program,[string[]]$Arguments) {
 & $Program @Arguments
 if($LASTEXITCODE -ne 0){ throw "$Program failed ($LASTEXITCODE)" }
}
if(!$env:JAVA_HOME -or !$env:ANDROID_HOME){throw 'Set JAVA_HOME and ANDROID_HOME'}
$env:Path="$env:JAVA_HOME/bin;$env:Path"
$tools="$env:ANDROID_HOME/build-tools/35.0.0"
if($Local){
 $env:LOCAL_ANDROID='1'
 $env:VITE_API_URL='http://127.0.0.1:4317'
 $dir=if($env:DATA_DIR){$env:DATA_DIR}else{"$pwd/.local"}
 $env:TG_STORE="$dir/checkpoint.jks"
 $secret="$dir/checkpoint.pass"
 New-Item -ItemType Directory -Force $dir | Out-Null
 if(!(Test-Path $secret)){[System.IO.File]::WriteAllText($secret,(node -p "require('crypto').randomBytes(32).toString('hex')"))}
 $env:TG_PASSWORD=[System.IO.File]::ReadAllText($secret)
 if(!(Test-Path $env:TG_STORE)){Invoke-Checked keytool @('-genkeypair','-keystore',$env:TG_STORE,'-storepass:env','TG_PASSWORD','-alias','genie','-keyalg','RSA','-keysize','3072','-validity','3650','-dname','CN=Travel Genie Local Checkpoint')}
}else{
 $env:LOCAL_ANDROID='0'
 if($env:VITE_API_URL -notlike 'https://*' -or !$env:TG_PASSWORD -or !$env:TG_STORE){throw 'Provide HTTPS API URL and signing variables'}
}
Invoke-Checked node_modules/.bin/vite.cmd @('build')
Invoke-Checked node_modules/.bin/cap.cmd @('sync','android')
Set-Location mobile/android
Invoke-Checked ./gradlew.bat @(':app:assembleRelease','--max-workers=3')
Set-Location ..
Invoke-Checked "$tools/zipalign.exe" @('-f','-p','4','android/app/build/outputs/apk/release/app-release-unsigned.apk','android/app/build/aligned.apk')
Invoke-Checked "$tools/apksigner.bat" @('sign','--ks',$env:TG_STORE,'--ks-key-alias','genie','--ks-pass','env:TG_PASSWORD','--out','TravelGenie.apk','android/app/build/aligned.apk')
Invoke-Checked "$tools/apksigner.bat" @('verify','--verbose','TravelGenie.apk')
Set-Location ..


