#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_HOME="${HOME}"
if [ -n "${SUDO_USER:-}" ] && [ "${SUDO_USER}" != "root" ]; then
  TARGET_HOME="$(getent passwd "${SUDO_USER}" | cut -d: -f6)"
fi

BIN_DIR="${TARGET_HOME}/.local/bin"
CANONICAL_SKILLS_DIR="${TARGET_HOME}/.agents/skills"
AGY_CONFIG_DIR="${TARGET_HOME}/.gemini/config"
AGY_SKILLS_DIR="${AGY_CONFIG_DIR}/skills"
CLAUDE_SKILLS_DIR="${TARGET_HOME}/.claude/skills"
SKILLS_JSON="${AGY_CONFIG_DIR}/skills.json"

DRY_RUN=false
COMPILE=false
UNINSTALL=false
SKIP_BUILD=false

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --compile) COMPILE=true ;;
    --uninstall) UNINSTALL=true ;;
    --skip-build) SKIP_BUILD=true ;;
    -h|--help)
      echo "Usage: ./install.sh [--dry-run] [--compile] [--skip-build] [--uninstall]"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

run_or_echo() {
  if [ "$DRY_RUN" = true ]; then
    echo "[dry-run] $*"
  else
    "$@"
  fi
}

if [ "$UNINSTALL" = true ]; then
  echo "Uninstalling f7kit..."
  run_or_echo rm -f "${BIN_DIR}/f7kit" "${BIN_DIR}/f7"
  for skill_path in "${SCRIPT_DIR}"/skills/*; do
    [ -d "$skill_path" ] || continue
    skill_name="$(basename "$skill_path")"
    for dir in "${CANONICAL_SKILLS_DIR}" "${AGY_SKILLS_DIR}" "${CLAUDE_SKILLS_DIR}"; do
      target="${dir}/${skill_name}"
      if [ -L "$target" ]; then
        run_or_echo rm -f "$target"
      fi
    done
  done
  echo "Done."
  exit 0
fi

if ! command -v bun >/dev/null 2>&1; then
  echo "Error: bun is required to build/run f7kit." >&2
  exit 1
fi

if [ "$SKIP_BUILD" = false ]; then
  echo "Building f7kit..."
  if [ "$DRY_RUN" = true ]; then
    echo "[dry-run] (cd ${SCRIPT_DIR} && bun install && bun run build)"
  else
    (cd "${SCRIPT_DIR}" && bun install --frozen-lockfile >/dev/null 2>&1 || bun install)
    if [ "$COMPILE" = true ]; then
      (cd "${SCRIPT_DIR}" && bun run build:compile)
    else
      (cd "${SCRIPT_DIR}" && bun run build)
    fi
  fi
fi

run_or_echo mkdir -p "${BIN_DIR}" "${CANONICAL_SKILLS_DIR}" "${AGY_CONFIG_DIR}" "${AGY_SKILLS_DIR}" "${CLAUDE_SKILLS_DIR}"

if [ "$COMPILE" = true ]; then
  run_or_echo cp "${SCRIPT_DIR}/dist/f7kit" "${BIN_DIR}/f7kit"
  run_or_echo chmod +x "${BIN_DIR}/f7kit"
else
  if [ "$DRY_RUN" = true ]; then
    echo "[dry-run] write wrapper ${BIN_DIR}/f7kit -> bun ${SCRIPT_DIR}/dist/f7kit.js"
  else
    cat > "${BIN_DIR}/f7kit" <<EOF
#!/usr/bin/env bash
exec bun "${SCRIPT_DIR}/dist/f7kit.js" "\$@"
EOF
    chmod +x "${BIN_DIR}/f7kit"
  fi
fi

run_or_echo ln -sf "${BIN_DIR}/f7kit" "${BIN_DIR}/f7"

# Link skills into SSOT ~/.agents/skills and legacy discovery dirs
for skill_path in "${SCRIPT_DIR}"/skills/*; do
  [ -d "$skill_path" ] || continue
  skill_name="$(basename "$skill_path")"
  if [ ! -e "${CANONICAL_SKILLS_DIR}/${skill_name}" ] || [ -L "${CANONICAL_SKILLS_DIR}/${skill_name}" ]; then
    run_or_echo ln -sfn "${skill_path}" "${CANONICAL_SKILLS_DIR}/${skill_name}"
  fi
  for legacy_dir in "${AGY_SKILLS_DIR}" "${CLAUDE_SKILLS_DIR}"; do
    legacy_target="${legacy_dir}/${skill_name}"
    if [ -e "${legacy_target}" ] && [ ! -L "${legacy_target}" ]; then
      echo "Kept physical directory at ${legacy_target} (not overwritten)."
      continue
    fi
    run_or_echo ln -sfn "${skill_path}" "${legacy_target}"
  done
done

# Safely merge absolute CANONICAL_SKILLS_DIR into ~/.gemini/config/skills.json (no "~"!)
if [ "$DRY_RUN" = true ]; then
  echo "[dry-run] merge ${CANONICAL_SKILLS_DIR} into ${SKILLS_JSON}"
else
  bun -e '
    const fs = require("fs");
    const file = process.argv[1];
    const target = process.argv[2];
    let data = { entries: [] };
    if (fs.existsSync(file)) {
      try {
        data = JSON.parse(fs.readFileSync(file, "utf8"));
        if (!Array.isArray(data.entries)) data.entries = [];
      } catch {
        data = { entries: [] };
      }
    }
    const exists = data.entries.some((e) => e && e.path === target);
    if (!exists) data.entries.push({ path: target });
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
  ' "${SKILLS_JSON}" "${CANONICAL_SKILLS_DIR}"
fi

echo "Installed f7kit & f7 to ${BIN_DIR}, skills linked via ${CANONICAL_SKILLS_DIR}."
