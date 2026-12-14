#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
APP=${1:-build/soongGDE.app}
if [[ -d /Library/Developer/CommandLineTools ]]; then export DEVELOPER_DIR=/Library/Developer/CommandLineTools; fi
for f in Web/*.js; do node --check "$f"; done
node Tests/alignment.js
node Tests/drawing.js
node Tests/lab.js
node Tests/lab_cloning.js
node Tests/lab_pcr.js
node Tests/lab_predictions.js
node Tests/lab_design.js
node Tests/lab_audit.js
python3 Tests/lab_restriction.py
python3 Tests/statistics.py
python3 Tests/trace.py
build/notes-check
if [[ "$(uname -s)" == Linux ]]; then
  build/shelf-check
  python3 Tests/text_formats.py
  python3 Tests/reader_audit.py
  /usr/bin/python3 Tests/linux_session.py
  if [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
    /usr/bin/python3 Tests/linux_ui.py
  elif command -v xvfb-run >/dev/null; then
    xvfb-run -a /usr/bin/python3 Tests/linux_ui.py
  else
    echo 'Use a desktop session or install Xvfb for the GTK tests.' >&2
    exit 1
  fi
  exit 0
fi
plutil -lint "$APP/Contents/Info.plist"
codesign --verify --deep --strict "$APP"
codesign --verify --deep --strict /Applications/SnapGene.app
xcrun swiftc Sources/Reader.swift Sources/TextDocuments.swift Sources/Collections.swift Tests/ShelfCheck.swift -o build/shelf-check
xcrun swiftc -parse-as-library Tests/ReportCheck.swift -o build/report-test
{
  python3 Tests/verify.py
  python3 Tests/archives.py
  build/shelf-check
} | tee build/verification.txt
{
  python3 Tests/text_formats.py "$APP"
  python3 Tests/all_ui.py "$APP"
  echo 'Every batch exercised note saving, the unsaved-note guard, collection storage and reopening, PNG rendering and display controls.'
  build/report-test
} | tee build/UI-checks.txt
python3 Tests/verify_modules.py > build/modules.txt
cp build/verification.txt Report/Verification.txt
cp build/UI-checks.txt Report/UI-checks.txt
cp build/modules.txt Report/Modules.txt
