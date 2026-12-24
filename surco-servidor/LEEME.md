# Servidor de Surco en el Oppo

El móvil se queda en casa enchufado y hace de servidor: guarda las cuentas y las listas, y saca el audio.
La app web está en <https://guille027.github.io/apps/surco/> (código en `surco-pwa`).

## 1. Preparar el móvil
1. Instala **Termux** y **Termux:Boot** desde F-Droid (no desde Play Store). Abre Termux:Boot una vez.
2. Ajustes de ColorOS, para las dos apps: permitir actividad en segundo plano, inicio automático y batería sin restricciones.
3. En la pantalla de apps recientes, bloquea Termux con el candado.
4. Opciones de desarrollador: activa «Desactivar restricciones de procesos secundarios».
5. Si te deja, limita la carga al 80 %. Déjalo ventilado; si la batería se hincha, desenchúfalo y no lo uses más.

## 2. Dominio gratis
Entra en <https://www.duckdns.org>, crea un dominio (por ejemplo `surco-gille`) y deja la página abierta: hacen falta el nombre y el *token*. El token es como una contraseña: no lo pases a nadie.

## 3. Instalar
En Termux:

    curl -fsSL https://raw.githubusercontent.com/Guille027/apps/surco-pwa/surco-servidor/instalar.sh | bash

Al acabar da tu **código de administrador**. Si hay partido y GitHub no abre, espera a que termine.

## 4. Router
1. Dale al Oppo una IP fija en la red de casa (reserva DHCP).
2. Abre **solo** este puerto: externo 8443 TCP → IP del Oppo, puerto 8443.
3. Con el WiFi apagado, abre `https://TU-DOMINIO.duckdns.org:8443/api/hola`. Si sale `{"surco":1…}`, entra directo.

Si no entra, puede ser CG-NAT: pide a Jazztel una IPv4 pública. Mientras tanto funciona por el túnel de Cloudflare, que puede fallar durante los partidos.

## 5. Decirle a la app dónde está
Pon el nombre del dominio en `surco/servidor.json` (rama `main`). La app prueba primero la entrada directa y, si no va, lee en el dominio la dirección del túnel.

## Uso
Escribe `surco` para ver las órdenes. Las normales: `surco estado`, `surco invitar`, `surco registro`.
Cada noche (5:15) renueva el certificado si toca, hace una copia y actualiza yt-dlp. Las copias están en `~/.surco/copias` (y en Descargas si has ejecutado `termux-setup-storage`). Baja una de vez en cuando desde la app: Ajustes → Copia de seguridad.
