#!/data/data/com.termux/files/usr/bin/bash
# Instala (o actualiza) el servidor de Surco en Termux.
set -euo pipefail
RAMA="surco-pwa"; REPO="https://github.com/Guille027/apps"
CASA="$HOME/surco"; DATOS="$HOME/.surco"
di() { printf '\n\033[1;36m%s\033[0m\n' "$1"; }

bajar() {
  local t; t="$(mktemp -d)"
  curl -fsSL --retry 3 "$REPO/archive/refs/heads/$RAMA.tar.gz" | tar -xz -C "$t" --strip-components=1
  test -f "$t/surco-servidor/servidor.js"
  mkdir -p "$CASA"; cp -r "$t/surco-servidor/." "$CASA/"; rm -rf "$t"
}

if [ "${1:-}" = "--solo-actualizar" ]; then
  bajar; pip install -q -U --no-deps yt-dlp yt-dlp-ejs; echo "Surco actualizado."; exit 0
fi

[ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ] || { echo "Esto se ejecuta dentro de Termux."; exit 1; }
di "1/4 Instalando programas (unos minutos)…"
export DEBIAN_FRONTEND=noninteractive
# primero se pone al día lo que trae Termux: con sus bibliotecas viejas, ffmpeg no arranca
pkg upgrade -y -o Dpkg::Options::="--force-confold" || true
dpkg --force-confold --configure -a </dev/null || true
pkg install -y -o Dpkg::Options::="--force-confold" nodejs-lts python python-pip ffmpeg cloudflared openssl-tool curl git
ffmpeg -version >/dev/null 2>&1 || { echo "ffmpeg no arranca. Haz una foto de lo que salga con: ffmpeg -version"; exit 1; }
pip install -q -U --no-deps yt-dlp yt-dlp-ejs

di "2/4 Bajando Surco…"
bajar
mkdir -p "$DATOS"; chmod 700 "$DATOS"
[ -d "$DATOS/acme" ] || git clone -q --depth 1 https://github.com/acmesh-official/acme.sh "$DATOS/acme"
printf '#!%s/bin/bash\nexec node "%s/cli.js" "$@"\n' "$PREFIX" "$CASA" > "$PREFIX/bin/surco"; chmod +x "$PREFIX/bin/surco"
# que se encienda solo al reiniciar el móvil (con la app Termux:Boot)
mkdir -p "$HOME/.termux/boot"
printf '#!%s/bin/bash\ntermux-wake-lock\nsleep 15\n%s/bin/surco encender\n' "$PREFIX" "$PREFIX" > "$HOME/.termux/boot/surco"; chmod +x "$HOME/.termux/boot/surco"

di "3/4 Tu dominio gratis"
if [ ! -f "$DATOS/config.json" ]; then
  echo "Entra en duckdns.org, crea un dominio y copia aquí los datos (Intro para dejarlo para luego)."
  read -r -p "Nombre del dominio (sin .duckdns.org): " DOM </dev/tty || true
  if [ -n "${DOM:-}" ]; then read -r -p "Token: " TOK </dev/tty; surco dominio "$DOM" "$TOK" || echo "Puedes repetirlo luego con: surco dominio NOMBRE CLAVE"; fi
fi

di "4/4 Encendiendo…"
surco reiniciar
grep -q '"admin":true' "$DATOS/cuentas.json" || surco invitar admin
di "Listo. Órdenes disponibles: escribe  surco"
