# Surco: servidor de prueba en Windows. Todo queda en la carpeta Surco-prueba; no instala nada en el sistema.
& {
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $dir = Join-Path $HOME 'Surco-prueba'; $bin = Join-Path $dir 'programas'; $tmp = Join-Path $dir 'tmp'
  New-Item -ItemType Directory -Force $dir, $bin | Out-Null
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  New-Item -ItemType Directory $tmp | Out-Null
  function Baja($url, $a) { Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $a }
  function Comprueba($f, $hash) { if ((Get-FileHash $f -Algorithm SHA256).Hash -ne $hash.Trim().ToUpper()) { throw "La descarga de $(Split-Path $f -Leaf) ha llegado mal. Prueba otra vez." } }
  try {
    if (-not (Test-Path "$bin\node.exe")) {
      Write-Host '1/5 Bajando Node...'
      $base = 'https://nodejs.org/dist/latest-v24.x'
      Baja "$base/SHASUMS256.txt" "$tmp\sumas.txt"
      $l = Get-Content "$tmp\sumas.txt" | Where-Object { $_ -match 'win-x64\.zip$' } | Select-Object -First 1
      $h, $n = $l -split '\s+'
      Baja "$base/$n" "$tmp\node.zip"; Comprueba "$tmp\node.zip" $h
      Expand-Archive "$tmp\node.zip" "$tmp\node" -Force
      Copy-Item (Get-ChildItem "$tmp\node" -Recurse -Filter node.exe | Select-Object -First 1).FullName "$bin\node.exe"
    }
    if (-not (Test-Path "$bin\ffmpeg.exe")) {
      Write-Host '2/5 Bajando ffmpeg (es el que mas tarda)...'
      $u = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
      Baja "$u.sha256" "$tmp\ff.txt"; Baja $u "$tmp\ff.zip"; Comprueba "$tmp\ff.zip" ((Get-Content "$tmp\ff.txt" -Raw).Trim() -split '\s+')[0]
      Expand-Archive "$tmp\ff.zip" "$tmp\ff" -Force
      Copy-Item (Get-ChildItem "$tmp\ff" -Recurse -Filter ffmpeg.exe | Select-Object -First 1).FullName "$bin\ffmpeg.exe"
    }
    Write-Host '3/5 Bajando yt-dlp...'
    Baja 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe' "$tmp\yt-dlp.exe"; Move-Item "$tmp\yt-dlp.exe" "$bin\yt-dlp.exe" -Force
    if (-not (Test-Path "$bin\cloudflared.exe")) {
      Write-Host '4/5 Bajando el tunel de Cloudflare...'
      Baja 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' "$tmp\cf.exe"; Move-Item "$tmp\cf.exe" "$bin\cloudflared.exe" -Force
    }
    Write-Host '5/5 Bajando Surco...'
    Baja 'https://github.com/Guille027/apps/archive/refs/heads/surco-pwa.zip' "$tmp\surco.zip"
    Expand-Archive "$tmp\surco.zip" "$tmp\surco" -Force
    $src = (Get-ChildItem "$tmp\surco" -Recurse -Directory -Filter surco-servidor | Select-Object -First 1).FullName
    New-Item -ItemType Directory -Force "$dir\servidor" | Out-Null
    Copy-Item "$src\*" "$dir\servidor" -Recurse -Force
  } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
  $antes = $env:Path
  try {
    $env:Path = "$bin;$antes"; $env:SURCO_DATOS = "$dir\datos"
    Write-Host 'Encendiendo (unos segundos)...'
    & "$bin\node.exe" "$dir\servidor\probar.js"
  } finally { $env:Path = $antes; Remove-Item Env:SURCO_DATOS -ErrorAction SilentlyContinue }
}
