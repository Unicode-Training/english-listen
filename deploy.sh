#!/usr/bin/env bash
#
# Deploy English Listen lên server chạy bằng systemd.
#
#   ./deploy.sh                  # pull code, npm install, build, tạo service (lần đầu) hoặc restart
#   ./deploy.sh --no-pull        # bỏ qua git pull
#   ./deploy.sh --reinstall-service   # luôn ghi lại file unit (bình thường script tự ghi khi cấu hình đổi)
#
# Cấu hình qua biến môi trường (đều có mặc định):
#   SERVICE_NAME  tên service systemd           (mặc định: english-listen)
#   PORT          cổng next start lắng nghe     (mặc định: đọc từ .env*, nếu không có: 3000)
#   HOST          địa chỉ bind                  (mặc định: đọc từ .env*, nếu không có: 0.0.0.0)
#   RUN_USER      user chạy service             (mặc định: user đang chạy script)
#   NODE_BIN      đường dẫn node tuyệt đối      (mặc định: `command -v node`)
#
# Đổi cổng: thêm PORT=4000 vào .env rồi chạy lại ./deploy.sh — script tự cập nhật
# file unit và restart. Thứ tự ưu tiên: biến môi trường khi chạy script >
# .env.production.local > .env.local > .env.production > .env > mặc định.
#
# Chạy script bằng user deploy thường (KHÔNG chạy bằng root/sudo); script tự gọi
# sudo cho các lệnh systemctl và khi ghi file unit.

set -Eeuo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_NAME="${SERVICE_NAME:-english-listen}"
RUN_USER="${RUN_USER:-$(id -un)}"
UNIT_FILE="/etc/systemd/system/${SERVICE_NAME}.service"

DO_PULL=1
REINSTALL_SERVICE=0

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[cảnh báo]\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m[lỗi]\033[0m %s\n' "$*" >&2; exit 1; }

trap 'die "Deploy thất bại ở dòng $LINENO: $BASH_COMMAND"' ERR

usage() {
  sed -n '3,21p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-pull) DO_PULL=0 ;;
    --reinstall-service) REINSTALL_SERVICE=1 ;;
    -h|--help) usage; exit 0 ;;
    *) die "Tham số không hợp lệ: $1 (xem --help)" ;;
  esac
  shift
done

# --- Kiểm tra môi trường -----------------------------------------------------

if [[ $EUID -eq 0 ]]; then
  warn "Đang chạy bằng root: node_modules/.next sẽ thuộc root và service chạy bằng ${RUN_USER}."
fi

command -v systemctl >/dev/null || die "Không tìm thấy systemctl (server cần systemd)."
command -v npm >/dev/null       || die "Không tìm thấy npm trong PATH."
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"
[[ -x "$NODE_BIN" ]] || die "Không tìm thấy node (đặt NODE_BIN=/đường/dẫn/node)."

if [[ $EUID -eq 0 ]]; then
  SUDO=()
else
  command -v sudo >/dev/null || die "Cần sudo để quản lý service systemd."
  SUDO=(sudo)
fi

cd "$APP_DIR"

# Đọc giá trị NAME từ các file .env theo đúng thứ tự ưu tiên của Next (production).
# In ra "giá_trị<TAB>tên_file" của file đầu tiên có biến, không in gì nếu không có.
# `next start` chỉ nạp .env SAU khi đã chọn cổng, nên PORT/HOST phải được truyền
# vào unit systemd từ đây thì mới có tác dụng.
read_dotenv() {
  local name="$1" f line val
  for f in .env.production.local .env.local .env.production .env; do
    [[ -f "$f" ]] || continue
    line="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${name}[[:space:]]*=" "$f" | tail -n 1 || true)"
    [[ -n "$line" ]] || continue
    val="${line#*=}"
    val="${val%$'\r'}"
    if [[ "$val" =~ ^[[:space:]]*\"([^\"]*)\" ]] || [[ "$val" =~ ^[[:space:]]*\'([^\']*)\' ]]; then
      val="${BASH_REMATCH[1]}"
    else
      val="${val%%#*}"                      # bỏ comment cuối dòng
      val="${val#"${val%%[![:space:]]*}"}"  # trim trái
      val="${val%"${val##*[![:space:]]}"}"  # trim phải
    fi
    printf '%s\t%s\n' "$val" "$f"
    return 0
  done
}

resolve_setting() {  # resolve_setting NAME DEFAULT -> đặt biến NAME và NAME_SOURCE
  local name="$1" def="$2" found
  if [[ -n "${!name:-}" ]]; then
    printf -v "${name}_SOURCE" '%s' "biến môi trường"
    return
  fi
  found="$(read_dotenv "$name")"
  if [[ -n "$found" && -n "${found%%$'\t'*}" ]]; then
    printf -v "$name" '%s' "${found%%$'\t'*}"
    printf -v "${name}_SOURCE" '%s' "${found#*$'\t'}"
  else
    printf -v "$name" '%s' "$def"
    printf -v "${name}_SOURCE" '%s' "mặc định"
  fi
}

resolve_setting PORT 3000
resolve_setting HOST 0.0.0.0
[[ "$PORT" =~ ^[0-9]+$ ]] && (( PORT >= 1 && PORT <= 65535 )) || die "PORT không hợp lệ: $PORT (nguồn: $PORT_SOURCE)"
[[ "$HOST" =~ ^[A-Za-z0-9.:_-]+$ ]] || die "HOST không hợp lệ: $HOST (nguồn: $HOST_SOURCE)"

log "Thư mục app: $APP_DIR"
log "Node: $NODE_BIN ($("$NODE_BIN" -v)), npm $(npm -v)"
log "PORT=$PORT ($PORT_SOURCE), HOST=$HOST ($HOST_SOURCE)"

if [[ ! -f .env && ! -f .env.local && ! -f .env.production && ! -f .env.production.local ]]; then
  warn "Chưa có file .env — tạo từ .env.example và điền GOOGLE_DRIVE_API_KEY, nếu không app sẽ không đọc được Drive."
fi

# --- Lấy code mới ------------------------------------------------------------

if [[ $DO_PULL -eq 1 ]] && git -C "$APP_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if git rev-parse --abbrev-ref --symbolic-full-name '@{u}' >/dev/null 2>&1; then
    log "git pull --ff-only"
    git pull --ff-only
  else
    warn "Nhánh hiện tại không có upstream, bỏ qua git pull."
  fi
fi

# --- Cài đặt & build ---------------------------------------------------------

# Build cần cả devDependencies (TypeScript, Tailwind...), nên luôn --include=dev.
log "npm install"
npm install --include=dev --no-audit --no-fund

log "npm run build"
NODE_ENV=production npm run build

# --- Systemd -----------------------------------------------------------------

render_unit() {
  cat <<EOF
[Unit]
Description=English Listen (Next.js)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${RUN_USER}
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=PORT=${PORT}
Environment=HOSTNAME=${HOST}
ExecStart=${NODE_BIN} ${APP_DIR}/node_modules/next/dist/bin/next start -p ${PORT} -H ${HOST}
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
SyslogIdentifier=${SERVICE_NAME}

[Install]
WantedBy=multi-user.target
EOF
}

write_unit() {
  log "Ghi file unit $UNIT_FILE"
  local tmp
  tmp="$(mktemp)"
  render_unit >"$tmp"
  "${SUDO[@]}" install -m 0644 "$tmp" "$UNIT_FILE"
  rm -f "$tmp"
  "${SUDO[@]}" systemctl daemon-reload
}

if [[ ! -f "$UNIT_FILE" ]]; then
  log "Lần đầu deploy: tạo service ${SERVICE_NAME}"
  write_unit
  "${SUDO[@]}" systemctl enable --now "$SERVICE_NAME"
else
  # Unit cũ khác cấu hình hiện tại (đổi PORT/HOST trong .env, đổi node...) -> ghi lại.
  if [[ $REINSTALL_SERVICE -eq 1 ]] || ! render_unit | cmp -s - "$UNIT_FILE"; then
    [[ $REINSTALL_SERVICE -eq 1 ]] || log "Cấu hình service thay đổi, cập nhật file unit"
    write_unit
    "${SUDO[@]}" systemctl enable "$SERVICE_NAME"
  fi
  log "Restart service ${SERVICE_NAME}"
  "${SUDO[@]}" systemctl restart "$SERVICE_NAME"
fi

# --- Kiểm tra sau deploy -----------------------------------------------------

sleep 3
if ! "${SUDO[@]}" systemctl is-active --quiet "$SERVICE_NAME"; then
  "${SUDO[@]}" journalctl -u "$SERVICE_NAME" -n 50 --no-pager || true
  die "Service ${SERVICE_NAME} không chạy. Xem log ở trên."
fi

if command -v curl >/dev/null; then
  ok=0
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/"; then ok=1; break; fi
    sleep 1
  done
  if [[ $ok -eq 1 ]]; then
    log "App phản hồi tại http://127.0.0.1:${PORT}/"
  else
    warn "Service đang chạy nhưng chưa phản hồi HTTP tại cổng ${PORT}. Kiểm tra: journalctl -u ${SERVICE_NAME} -f"
  fi
fi

log "Deploy xong. Log: journalctl -u ${SERVICE_NAME} -f"
