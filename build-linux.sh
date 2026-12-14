#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app=build/soongGDE-linux
mkdir -p "$app/Web"
/usr/bin/python3 - <<'PY'
import gi
gi.require_version('WebKit', '6.0')
gi.require_version('Gtk', '4.0')
from gi.repository import Gtk, WebKit
import cairo
if not hasattr(Gtk, 'FileDialog'):
    raise SystemExit("GTK 4.10 or newer is required.")
PY

common=(-swift-version 5 -import-objc-header Sources/Linux/Support.h -lcrypto -llzma)
test_flags=()
# Optionally bundle a local Swift runtime, e.g. from unpacked RPMs. Avoid
# recording a temporary toolchain path in the resulting binaries.
if [[ -n "${SWIFT_LIBRARY_PATH:-}" ]]; then
    : "${SWIFT_RUNTIME_LICENSE:?Set SWIFT_RUNTIME_LICENSE to the matching runtime license file}"
    common+=(-L "$SWIFT_LIBRARY_PATH" -no-stdlib-rpath -no-toolchain-stdlib-rpath)
    test_flags=(-Xlinker --disable-new-dtags -Xlinker -rpath -Xlinker '$ORIGIN/soongGDE-linux/runtime')
fi
sources=(Sources/Reader.swift Sources/TextDocuments.swift)
swiftc "${common[@]}" -O "${sources[@]}" Sources/Collections.swift Sources/Linux/Documents.swift \
    -Xlinker --disable-new-dtags -Xlinker -rpath -Xlinker '$ORIGIN/runtime' -o "$app/documents"
swiftc "${common[@]}" "${test_flags[@]}" "${sources[@]}" Tests/Check.swift -o build/check
swiftc "${common[@]}" "${test_flags[@]}" "${sources[@]}" Sources/Collections.swift Tests/ShelfCheck.swift -o build/shelf-check
swiftc "${common[@]}" "${test_flags[@]}" Sources/PersonalNotes.swift Tests/NotesCheck.swift -o build/notes-check
chmod 755 "$app/documents" build/check build/shelf-check build/notes-check
if [[ -d "$app/runtime" ]]; then rm -rf -- "$app/runtime"; fi
if [[ -n "${SWIFT_LIBRARY_PATH:-}" ]]; then
    mkdir "$app/runtime"
    install -m 644 "$SWIFT_RUNTIME_LICENSE" "$app/runtime/LICENSE.txt"
    LD_LIBRARY_PATH="$SWIFT_LIBRARY_PATH" ldd "$app/documents" build/check build/shelf-check build/notes-check |
        awk '/^[[:space:]]*lib(swift|Foundation|_Foundation|dispatch|BlocksRuntime).* => / {print $1}' |
        sort -u | while read -r library; do
            install -m 644 "$SWIFT_LIBRARY_PATH/$library" "$app/runtime/"
        done
    env -u LD_LIBRARY_PATH "$app/documents" <<<'{"action":"list","directory":"/dev/null"}' >/dev/null
fi
install -m 0644 Web/* "$app/Web/"
install -m 0644 Sources/Linux/session.py Sources/Linux/soongGDE.svg "$app/"
install -m 0755 Sources/Linux/app.py "$app/soonggde"
echo "Run $app/soonggde [files…] or ./install-linux.sh to install for your account."
