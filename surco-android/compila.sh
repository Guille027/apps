#!/bin/bash
# ./compila.sh salida.apk [debug]   → necesita SDK (carpeta del SDK de Android) y LLAVE / CLAVE para firmar
set -e; cd "$(dirname "$0")"; SDK=${SDK:-/home/claude/sdk}; B=$SDK/build-tools/35.0.0; J=$SDK/platforms/android-35/android.jar; T=$(mktemp -d); V=$(grep -o "VERSION = '[0-9.]*'" ../surco-pwa/surco.js | grep -o '[0-9.]*[0-9]'); C=$(echo "$V" | awk -F. '{print $1*10000+$2*100+$3}'); C=$((C*10+${REV:-0}))
mkdir -p $T/assets $T/cl $T/gen $T/dex; cp ../surco-pwa/{*.js,*.html,*.css,*.woff2,*.json,icon-192.png,icon-512.png,LICENCIAS.txt} web/apk.js $T/assets/; rm $T/assets/sw.js
sed -i '0,/<script src="mezcla.js">/s//<script src="apk.js"><\/script>\n  <script src="mezcla.js">/; /rel="manifest"/d' $T/assets/index.html; grep -q apk.js $T/assets/index.html
$B/aapt2 compile --dir res -o $T/res.zip; $B/aapt2 link -o $T/a.apk -I $J --manifest AndroidManifest.xml --java $T/gen -A $T/assets --min-sdk-version 26 --target-sdk-version 34 --version-code $C --version-name $V ${2:+--debug-mode} $T/res.zip
javac -nowarn -source 8 -target 8 -bootclasspath $J:$B/core-lambda-stubs.jar -d $T/cl $(find java $T/gen -name '*.java') 2>&1 | grep -v "warning\|Picked\|^Note" || true
$B/d8 --release --lib $J --min-api 26 --output $T/dex $(find $T/cl -name '*.class') 2>&1 | grep -v Picked || true
(cd $T/dex && zip -q ../a.apk classes.dex); $B/zipalign -f 4 $T/a.apk $T/b.apk
$B/apksigner sign --ks "$LLAVE" --ks-pass env:CLAVE --out "$1" $T/b.apk 2>&1 | grep -v Picked || true; $B/apksigner verify --print-certs "$1" 2>&1 | grep -i "sha-256" ; ls -l "$1"; rm -r "$T"
