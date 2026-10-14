#!/bin/sh
# Supabase-Konfiguration mit Turnstile-Secret und Resend-Schlüssel, ohne sie je auszugeben.
#
#   npm run db:start        lokale Umgebung: Turnstile-Testschlüssel, Mails nur in Mailpit
#   npm run db:push-config  supabase/config.toml ins Cloud-Projekt übertragen; die echten
#                           Schlüssel kommen aus ~/.spaetihelp-turnstile-secret und
#                           ~/.spaetihelp-resend-key (beide nur für dich lesbar)
#
# Schlüssel-Datei anlegen (einmal, ohne dass er im Verlauf oder Chat landet; zsh):
#   umask 077; read -rs "s?Turnstile Secret: "; echo; printf '%s' "$s" > ~/.spaetihelp-turnstile-secret; unset s
#   umask 077; read -rs "s?Resend API Key: "; echo; printf '%s' "$s" > ~/.spaetihelp-resend-key; unset s
set -eu

# Offizieller Turnstile-Testschlüssel: Jede Prüfung gelingt. Nur lokal!
TEST_SECRET="1x0000000000000000000000000000000AA"

# Liest eine Schlüssel-Datei; bricht ab, wenn sie fehlt oder leer ist.
read_key() {
  if [ ! -s "$1" ]; then
    echo "supabase-config: $1 fehlt – Datei zuerst anlegen (siehe Kopf dieses Skripts)." >&2
    exit 1
  fi
  cat "$1"
}

case "${1:-}" in
  start)
    # Ohne SMTP schickt die lokale Umgebung alle Mails an Mailpit statt über Resend.
    SUPABASE_AUTH_CAPTCHA_SECRET="$TEST_SECRET" \
      SUPABASE_AUTH_EMAIL_SMTP_ENABLED=false \
      SUPABASE_AUTH_SMTP_PASS=lokal-ungenutzt \
      exec supabase start -x studio,imgproxy,storage-api,edge-runtime,logflare,vector,supavisor
    ;;
  push)
    secret_file="${TURNSTILE_SECRET_FILE:-$HOME/.spaetihelp-turnstile-secret}"
    # Der alte Name aus der Zeit vor dem Umbenennen gilt weiter.
    if [ ! -s "$secret_file" ] && [ -s "$HOME/.spaetistock-turnstile-secret" ]; then
      secret_file="$HOME/.spaetistock-turnstile-secret"
    fi
    secret="$(read_key "$secret_file")"
    case "$secret" in
      [0-9]x0000000000000000000000000000000A*)
        echo "supabase-config: Das ist ein Turnstile-Testschlüssel – Abbruch." >&2
        exit 1
        ;;
    esac
    resend="$(read_key "${RESEND_KEY_FILE:-$HOME/.spaetihelp-resend-key}")"
    case "$resend" in
      re_*) ;;
      *)
        echo "supabase-config: Der Resend-Schlüssel muss mit re_ beginnen – Abbruch." >&2
        exit 1
        ;;
    esac
    SUPABASE_AUTH_CAPTCHA_SECRET="$secret" SUPABASE_AUTH_SMTP_PASS="$resend" exec supabase config push
    ;;
  *)
    echo "Aufruf: scripts/supabase-config.sh start|push" >&2
    exit 1
    ;;
esac
