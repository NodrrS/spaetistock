#!/bin/sh
# Supabase-Konfiguration mit dem Turnstile-Secret, ohne es je auszugeben.
#
#   npm run db:start        lokale Umgebung mit dem offiziellen Turnstile-Testschlüssel
#   npm run db:push-config  supabase/config.toml ins Cloud-Projekt übertragen; das echte Secret
#                           kommt aus ~/.spaetihelp-turnstile-secret (nur für dich lesbar)
#
# Secret-Datei anlegen (einmal, ohne dass es im Verlauf oder Chat landet; zsh):
#   umask 077; read -rs "s?Turnstile Secret: "; echo; printf '%s' "$s" > ~/.spaetihelp-turnstile-secret; unset s
set -eu

# Offizieller Turnstile-Testschlüssel: Jede Prüfung gelingt. Nur lokal!
TEST_SECRET="1x0000000000000000000000000000000AA"

case "${1:-}" in
  start)
    SUPABASE_AUTH_CAPTCHA_SECRET="$TEST_SECRET" exec supabase start -x studio,imgproxy,storage-api,edge-runtime,logflare,vector,supavisor
    ;;
  push)
    secret_file="${TURNSTILE_SECRET_FILE:-$HOME/.spaetihelp-turnstile-secret}"
    # Der alte Name aus der Zeit vor dem Umbenennen gilt weiter.
    if [ ! -s "$secret_file" ] && [ -s "$HOME/.spaetistock-turnstile-secret" ]; then
      secret_file="$HOME/.spaetistock-turnstile-secret"
    fi
    if [ ! -s "$secret_file" ]; then
      echo "supabase-config: $secret_file fehlt – Secret-Datei zuerst anlegen (siehe Kopf dieses Skripts)." >&2
      exit 1
    fi
    secret="$(cat "$secret_file")"
    case "$secret" in
      [0-9]x0000000000000000000000000000000A*)
        echo "supabase-config: Das ist ein Turnstile-Testschlüssel – Abbruch." >&2
        exit 1
        ;;
    esac
    SUPABASE_AUTH_CAPTCHA_SECRET="$secret" exec supabase config push
    ;;
  *)
    echo "Aufruf: scripts/supabase-config.sh start|push" >&2
    exit 1
    ;;
esac
