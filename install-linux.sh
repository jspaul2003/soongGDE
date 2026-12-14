#!/bin/bash
# Install only into the invoking user's profile. Never take over file associations.
set -euo pipefail
cd "$(dirname "$0")"
src=build/soongGDE-linux
name=io.github.jspaul2003.soongGDE
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
target="$HOME/.local/lib/soongGDE"
bin="$HOME/.local/bin/soonggde"
if [[ ! -x "$src/soonggde" || ! -x "$src/documents" ]]; then
  echo 'Build with ./build.sh first.' >&2
  exit 1
fi
if [[ -e "$bin" || -L "$bin" ]] && [[ "$(readlink "$bin" || true)" != "$target/soonggde" ]]; then
  echo "Another program already uses $bin" >&2
  exit 1
fi
if [[ -L "$target" || ( -e "$target" && ! -f "$target/.soonggde-installed" ) ]]; then
  echo "$target is not a managed installation." >&2
  exit 1
fi
mkdir -p "$HOME/.local/lib" "$HOME/.local/bin" "$data/applications" "$data/icons/hicolor/scalable/apps"
staging=$(mktemp -d "$HOME/.local/lib/.soongGDE.XXXXXXXX")
stage="$staging/new"
cleanup() {
  # Restore the previous installation if the switch was interrupted.
  if [[ -d "$staging/old" && -d "$stage" ]]; then
    if [[ -e "$target" ]] || ! mv -T -- "$staging/old" "$target"; then
      echo "Previous install retained at $staging/old" >&2
      return 1
    fi
  fi
  rm -rf -- "$staging"
}
trap cleanup EXIT
mkdir -m 700 "$stage"
mkdir "$stage/Web"
install -m 755 "$src/soonggde" "$src/documents" "$stage/"
install -m 644 "$src/session.py" "$src/soongGDE.svg" "$stage/"
install -m 644 "$src"/Web/* "$stage/Web/"
if [[ -d "$src/runtime" ]]; then
  mkdir "$stage/runtime"
  install -m 644 "$src"/runtime/* "$stage/runtime/"
fi
# Run the installed reader before switching over to this build.
printf '{"action":"list","directory":"."}' | (cd "$stage" && ./documents) >/dev/null
touch "$stage/.soonggde-installed"
if [[ -d "$target" ]]; then mv -T -- "$target" "$staging/old"; fi
mv -T -- "$stage" "$target"
ln -sfn "$target/soonggde" "$bin"
install -m 644 "$target/soongGDE.svg" "$data/icons/hicolor/scalable/apps/$name.svg"
cat >"$data/applications/$name.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=soongGDE
Comment=Inspect local sequence documents, alignments, and stored records
Exec="$bin" %F
Icon=$name
Terminal=false
Categories=Science;Biology;
StartupNotify=true
DESKTOP
echo "Installed soongGDE. Open it from Applications or run $bin"
