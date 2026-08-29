#!/usr/bin/env bash
#
# Interactive setup wizard. Collects and validates every setting, and writes
# .env only once all steps have passed -- a half-answered run leaves nothing
# behind. Re-runnable: an existing .env is backed up, never silently replaced.
#
#   ./scripts/setup.sh              interactive
#   ./scripts/setup.sh --defaults   non-interactive, generated secrets
#   ./scripts/setup.sh --force      replace an existing .env without asking
#
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

ENV_FILE=".env"
TMP_ENV=""
ASSUME_DEFAULTS=false
FORCE=false
STEP=0
TOTAL_STEPS=8

# Collected answers. Nothing is written until every step has passed.
APP_PORT=""; APP_URL=""
POSTGRES_USER=""; POSTGRES_PASSWORD=""; POSTGRES_DB=""
APP_SECRET=""
MAX_UPLOAD_MB=""; MAX_FILES_PER_ORDER=""
SEED_ADMIN_EMAIL=""; SEED_ADMIN_PASSWORD=""
SMTP_HOST=""; SMTP_PORT=""; SMTP_USER=""; SMTP_PASSWORD=""
MAIL_FROM=""; MAIL_NOTIFY_TO=""

# --- presentation -----------------------------------------------------------
if [[ -t 1 ]]; then
  BOLD=$'\033[1m'; DIM=$'\033[2m'; RED=$'\033[31m'; GREEN=$'\033[32m'
  YELLOW=$'\033[33m'; RESET=$'\033[0m'
else
  BOLD=""; DIM=""; RED=""; GREEN=""; YELLOW=""; RESET=""
fi

step()  { STEP=$((STEP + 1)); printf '\n%s[%d/%d] %s%s\n' "$BOLD" "$STEP" "$TOTAL_STEPS" "$1" "$RESET"; }
info()  { printf '      %s\n' "$1"; }
hint()  { printf '      %s%s%s\n' "$DIM" "$1" "$RESET"; }
ok()    { printf '      %s✓%s %s\n' "$GREEN" "$RESET" "$1"; }
warn()  { printf '      %s!%s %s\n' "$YELLOW" "$RESET" "$1"; }
fail()  { printf '\n%serror:%s %s\n' "$RED" "$RESET" "$1" >&2; exit 1; }

cleanup() { [[ -n "$TMP_ENV" && -f "$TMP_ENV" ]] && rm -f "$TMP_ENV"; }
trap cleanup EXIT

# --- input helpers ----------------------------------------------------------

# Values are written into .env as "VALUE". These characters would either break
# that quoting or be reinterpreted downstream, so they are refused at entry
# rather than escaped -- an escaping bug here is a silently wrong password.
has_unsafe_chars() {
  [[ "$1" == *'"'* || "$1" == *'\'* || "$1" == *'$'* || "$1" == *'`'* || "$1" == *$'\n'* ]]
}

# ask <varname> <prompt> <default> [validator]
# Loops until the validator passes. Empty input takes the default.
ask() {
  local __var="$1" prompt="$2" default="${3:-}" validator="${4:-}" answer
  while true; do
    if $ASSUME_DEFAULTS; then
      answer="$default"
    elif [[ -n "$default" ]]; then
      read -r -p "      ${prompt} [${default}]: " answer || true
      answer="${answer:-$default}"
    else
      read -r -p "      ${prompt}: " answer || true
    fi

    if has_unsafe_chars "$answer"; then
      warn 'Cannot contain " \ $ ` or a newline.'
      $ASSUME_DEFAULTS && fail "default value for ${__var} is unsafe"
      continue
    fi

    if [[ -n "$validator" ]] && ! "$validator" "$answer"; then
      $ASSUME_DEFAULTS && fail "default value for ${__var} failed validation"
      continue
    fi

    printf -v "$__var" '%s' "$answer"
    return 0
  done
}

ask_secret() {
  local __var="$1" prompt="$2" validator="${3:-}" first second
  while true; do
    read -r -s -p "      ${prompt}: " first || true; echo
    if has_unsafe_chars "$first"; then
      warn 'Cannot contain " \ $ ` or a newline.'; continue
    fi
    if [[ -n "$validator" ]] && ! "$validator" "$first"; then continue; fi
    read -r -s -p "      Confirm: " second || true; echo
    if [[ "$first" != "$second" ]]; then warn "They do not match."; continue; fi
    printf -v "$__var" '%s' "$first"
    return 0
  done
}

confirm() {
  local prompt="$1" default="${2:-y}" answer
  $ASSUME_DEFAULTS && [[ "$default" == "y" ]] && return 0
  $ASSUME_DEFAULTS && return 1
  read -r -p "      ${prompt} [$([[ $default == y ]] && echo 'Y/n' || echo 'y/N')]: " answer || true
  answer="${answer:-$default}"
  [[ "$answer" =~ ^[Yy] ]]
}

# --- validators -------------------------------------------------------------

valid_port() {
  if ! [[ "$1" =~ ^[0-9]+$ ]] || (( $1 < 1 || $1 > 65535 )); then
    warn "Must be a number between 1 and 65535."; return 1
  fi
  return 0
}

port_is_free() {
  valid_port "$1" || return 1
  local port="$1"
  if command -v lsof >/dev/null 2>&1; then
    if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
      warn "Port ${port} is already in use on this machine."
      confirm "Use it anyway?" n || return 1
    fi
  elif command -v ss >/dev/null 2>&1; then
    if ss -ltn "sport = :${port}" 2>/dev/null | grep -q LISTEN; then
      warn "Port ${port} is already in use on this machine."
      confirm "Use it anyway?" n || return 1
    fi
  fi
  return 0
}

valid_email() {
  if ! [[ "$1" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]]; then
    warn "That does not look like an email address."; return 1
  fi
  return 0
}

valid_identifier() {
  if ! [[ "$1" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]]; then
    warn "Use letters, digits and underscores, starting with a letter."; return 1
  fi
  return 0
}

valid_positive_int() {
  if ! [[ "$1" =~ ^[0-9]+$ ]] || (( $1 < 1 )); then
    warn "Must be a whole number of 1 or more."; return 1
  fi
  return 0
}

# Empty is allowed and means "serve any domain".
valid_origin() {
  [[ -z "$1" ]] && return 0
  if ! [[ "$1" =~ ^https?://[^[:space:]/]+(/.*)?$ ]]; then
    warn "Must start with http:// or https://, or be left blank."; return 1
  fi
  if [[ "$1" == */ ]]; then
    warn "Leave off the trailing slash."; return 1
  fi
  return 0
}

strong_password() {
  if (( ${#1} < 12 )); then
    warn "Use at least 12 characters."; return 1
  fi
  return 0
}

# --- secret generation ------------------------------------------------------

# Alphanumeric only: this password is interpolated into a postgres:// URL, and
# base64's + / = would need percent-encoding there.
random_alnum() {
  local length="$1"
  if command -v openssl >/dev/null 2>&1; then
    LC_ALL=C openssl rand -base64 $((length * 2)) | LC_ALL=C tr -dc 'A-Za-z0-9' | head -c "$length"
  else
    LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c "$length"
  fi
  echo
}

random_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 48 | tr -d '\n'; echo
  else
    LC_ALL=C tr -dc 'A-Za-z0-9+/' < /dev/urandom | head -c 64; echo
  fi
}

# --- steps ------------------------------------------------------------------

while [[ $# -gt 0 ]]; do
  case "$1" in
    --defaults|-y) ASSUME_DEFAULTS=true ;;
    --force|-f)    FORCE=true ;;
    -h|--help)
      sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) fail "Unknown option: $1" ;;
  esac
  shift
done

printf '%s\n' "${BOLD}Manufacturing & Production -- setup${RESET}"
hint "Nothing is written until every step below has passed."

# 1 ---------------------------------------------------------------------------
step "Checking prerequisites"

if [[ ! -f docker-compose.yml ]]; then
  fail "Run this from the project root (docker-compose.yml not found)."
fi

if command -v openssl >/dev/null 2>&1; then
  ok "openssl available for secret generation"
elif [[ -r /dev/urandom ]]; then
  warn "openssl not found; falling back to /dev/urandom"
else
  fail "Need either openssl or /dev/urandom to generate secrets."
fi

DOCKER_OK=false
if command -v docker >/dev/null 2>&1; then
  if docker compose version >/dev/null 2>&1; then
    DOCKER_OK=true
    ok "docker compose available"
  else
    warn "docker found but 'docker compose' is not available (v1 plugin?)"
  fi
else
  warn "docker not found -- .env will still be written, but not verified"
fi

# 2 ---------------------------------------------------------------------------
step "Existing configuration"

if [[ -f "$ENV_FILE" ]]; then
  if $FORCE; then
    info "Existing ${ENV_FILE} will be backed up and replaced."
  elif $ASSUME_DEFAULTS; then
    fail "${ENV_FILE} already exists. Pass --force to replace it."
  else
    warn "${ENV_FILE} already exists."
    confirm "Back it up and create a new one?" n \
      || fail "Left the existing ${ENV_FILE} untouched."
  fi
else
  ok "No existing ${ENV_FILE}"
fi

# A password change only takes effect on a fresh volume: Postgres reads
# POSTGRES_PASSWORD when it initialises the data directory and never again.
if $DOCKER_OK && docker volume ls --format '{{.Name}}' 2>/dev/null \
     | grep -q "^$(basename "$PWD" | tr -cd '[:alnum:]')_db-data$"; then
  warn "An existing database volume was found."
  hint "Postgres only applies POSTGRES_PASSWORD when it first initialises."
  hint "A new password here will NOT change the existing database's password."
  hint "To start clean: docker compose down -v   (this deletes all order data)"
fi

# 3 ---------------------------------------------------------------------------
step "How the app is reached"

ask APP_PORT "Host port to publish the app on" "9235" port_is_free
ok "Publishing on host port ${APP_PORT} (container listens on 3000)"

echo
hint "Public origin for links in emails. Leave blank to serve ANY domain,"
hint "taking the origin from the proxy's X-Forwarded-Host / -Proto headers."
hint "Set it to pin one origin if the app is reachable from untrusted networks."
ask APP_URL "Public origin (blank = any domain)" "" valid_origin

if [[ -z "$APP_URL" ]]; then
  ok "Any domain; origin taken from the request"
else
  ok "Origin pinned to ${APP_URL}"
  [[ "$APP_URL" == http://* ]] && warn "Plain HTTP: session cookies will not be marked secure."
fi

# 4 ---------------------------------------------------------------------------
step "Database"

ask POSTGRES_DB   "Database name" "manufacturing" valid_identifier
ask POSTGRES_USER "Database user" "manufacturing" valid_identifier

if confirm "Generate a strong database password?" y; then
  POSTGRES_PASSWORD="$(random_alnum 32)"
  ok "Generated a 32-character password"
else
  ask_secret POSTGRES_PASSWORD "Database password" strong_password
  if ! [[ "$POSTGRES_PASSWORD" =~ ^[A-Za-z0-9]+$ ]]; then
    warn "Password goes into a postgres:// URL; non-alphanumerics may need encoding."
    confirm "Use it anyway?" n || fail "Re-run and let the wizard generate one."
  fi
  ok "Database password set"
fi

# 5 ---------------------------------------------------------------------------
step "Application secret"

APP_SECRET="$(random_secret)"
[[ -z "$APP_SECRET" ]] && fail "Failed to generate APP_SECRET."
ok "Generated APP_SECRET (signs admin session cookies)"
hint "Rotating this later logs every admin out."

# 6 ---------------------------------------------------------------------------
step "First staff login"

ask SEED_ADMIN_EMAIL "Admin email" "admin@example.com" valid_email
if $ASSUME_DEFAULTS; then
  SEED_ADMIN_PASSWORD="$(random_alnum 20)"
  ok "Generated admin password (shown in the summary)"
else
  ask_secret SEED_ADMIN_PASSWORD "Admin password (min 12 chars)" strong_password
  ok "Admin password set"
fi
hint "Used once, on first boot. The seed never overwrites an existing admin."

# 7 ---------------------------------------------------------------------------
step "Uploads"

ask MAX_UPLOAD_MB       "Maximum size per file (MB)" "50" valid_positive_int
ask MAX_FILES_PER_ORDER "Maximum files per order"    "10" valid_positive_int
ok "Up to ${MAX_FILES_PER_ORDER} files, ${MAX_UPLOAD_MB} MB each"

# 8 ---------------------------------------------------------------------------
step "Email"

hint "Without SMTP, mail is logged to the container's console instead of sent."
if confirm "Configure SMTP now?" n; then
  ask SMTP_HOST     "SMTP host" ""
  ask SMTP_PORT     "SMTP port" "587" valid_port
  ask SMTP_USER     "SMTP username (blank for none)" ""
  if [[ -n "$SMTP_USER" ]]; then
    ask_secret SMTP_PASSWORD "SMTP password"
  fi
  ask MAIL_FROM      "From address" "orders@example.com" valid_email
  ask MAIL_NOTIFY_TO "Send new-order alerts to" "$MAIL_FROM" valid_email
  ok "SMTP configured via ${SMTP_HOST}:${SMTP_PORT}"
else
  SMTP_PORT="587"
  ask MAIL_FROM      "From address (used in message headers)" "orders@example.com" valid_email
  MAIL_NOTIFY_TO="$MAIL_FROM"
  ok "No SMTP; mail will be logged, not delivered"
fi

# --- write ------------------------------------------------------------------
printf '\n%sAll steps passed. Writing configuration.%s\n' "$BOLD" "$RESET"

TMP_ENV="$(mktemp "${TMPDIR:-/tmp}/mp-env.XXXXXX")"
chmod 600 "$TMP_ENV"

{
  echo "# Generated by scripts/setup.sh on $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
  echo "# Contains secrets. Never commit this file."
  echo
  echo "# --- Database ---------------------------------------------------------"
  echo "# Used by docker compose to initialise Postgres and to build the app's"
  echo "# DATABASE_URL on the compose network."
  echo "POSTGRES_DB=\"${POSTGRES_DB}\""
  echo "POSTGRES_USER=\"${POSTGRES_USER}\""
  echo "POSTGRES_PASSWORD=\"${POSTGRES_PASSWORD}\""
  echo
  echo "# Host-side tooling only (prisma migrate dev, npm run seed from the host)."
  echo "# The app in compose ignores this and talks to db:5432 directly. Reaching"
  echo "# the database from the host needs docker-compose.override.yml -- see README."
  echo "DATABASE_URL=\"postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:5433/${POSTGRES_DB}?schema=public\""
  echo
  echo "# --- App --------------------------------------------------------------"
  echo "APP_PORT=\"${APP_PORT}\""
  echo "# Signs admin session cookies; rotating it logs every admin out."
  echo "APP_SECRET=\"${APP_SECRET}\""
  if [[ -n "$APP_URL" ]]; then
    echo "APP_URL=\"${APP_URL}\""
  else
    echo "# Unset: the app serves any domain, taking its origin from the request."
    echo "# APP_URL=\"https://parts.example.com\""
  fi
  echo
  echo "# --- Uploads ----------------------------------------------------------"
  echo "MAX_UPLOAD_MB=${MAX_UPLOAD_MB}"
  echo "MAX_FILES_PER_ORDER=${MAX_FILES_PER_ORDER}"
  echo
  echo "# --- Email ------------------------------------------------------------"
  if [[ -n "$SMTP_HOST" ]]; then
    echo "SMTP_HOST=\"${SMTP_HOST}\""
    echo "SMTP_PORT=${SMTP_PORT}"
    echo "SMTP_USER=\"${SMTP_USER}\""
    echo "SMTP_PASSWORD=\"${SMTP_PASSWORD}\""
  else
    echo "# No SMTP host: mail is logged to the console instead of being sent."
    echo "# SMTP_HOST=\"smtp.example.com\""
    echo "SMTP_PORT=${SMTP_PORT}"
  fi
  echo "MAIL_FROM=\"${MAIL_FROM}\""
  echo "MAIL_NOTIFY_TO=\"${MAIL_NOTIFY_TO}\""
  echo
  echo "# --- First admin ------------------------------------------------------"
  echo "# Read by the seed on first boot only; safe to remove afterwards."
  echo "SEED_ADMIN_EMAIL=\"${SEED_ADMIN_EMAIL}\""
  echo "SEED_ADMIN_PASSWORD=\"${SEED_ADMIN_PASSWORD}\""
} > "$TMP_ENV"

# Final gate: prove compose can actually resolve this file before installing it.
if $DOCKER_OK; then
  if docker compose --env-file "$TMP_ENV" config -q 2>/dev/null; then
    ok "docker compose accepts the generated configuration"
  else
    echo
    docker compose --env-file "$TMP_ENV" config 2>&1 | tail -5 >&2
    fail "The generated configuration did not satisfy docker-compose.yml. Nothing was written."
  fi
fi

if [[ -f "$ENV_FILE" ]]; then
  BACKUP="${ENV_FILE}.backup.$(date -u '+%Y%m%d%H%M%S')"
  cp "$ENV_FILE" "$BACKUP"
  chmod 600 "$BACKUP"
  ok "Backed up previous config to ${BACKUP}"
fi

mv "$TMP_ENV" "$ENV_FILE"
chmod 600 "$ENV_FILE"
TMP_ENV=""

# --- summary ----------------------------------------------------------------
cat <<SUMMARY

${GREEN}${BOLD}Done.${RESET} Wrote ${ENV_FILE} (permissions 600).

  App port        ${APP_PORT}
  Public origin   ${APP_URL:-any domain (from X-Forwarded-Host)}
  Database        ${POSTGRES_DB} as ${POSTGRES_USER}
  Admin login     ${SEED_ADMIN_EMAIL}
  SMTP            ${SMTP_HOST:-not configured -- mail is logged, not sent}

SUMMARY

if $ASSUME_DEFAULTS; then
  printf '  %sAdmin password: %s%s\n' "$BOLD" "$SEED_ADMIN_PASSWORD" "$RESET"
  printf '  %sSave it now -- it is not shown again.%s\n\n' "$YELLOW" "$RESET"
fi

cat <<'NEXT'
Next:

  docker compose up --build -d      start it
  docker compose logs -f app        watch it come up

The entrypoint applies migrations and seeds the catalogue on first boot.
Sign in at /admin with the address above.
NEXT
