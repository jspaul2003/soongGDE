#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ "$(uname -s)" == Linux ]]; then
  exec ./build-linux.sh
fi
if [[ -d /Library/Developer/CommandLineTools ]]; then
  export DEVELOPER_DIR=/Library/Developer/CommandLineTools
fi
APP=build/soongGDE.app/Contents
mkdir -p "$APP/MacOS" "$APP/Resources/Web" build/soongGDE.iconset
xcrun swiftc -swift-version 5 -O -target "$(uname -m)-apple-macosx13.0" Sources/Reader.swift Sources/TextDocuments.swift Sources/Collections.swift Sources/PersonalNotes.swift Sources/App.swift -o "$APP/MacOS/soongGDE"
xcrun swiftc -parse-as-library Sources/Icon.swift -o build/icon
build/icon
iconutil -c icns build/soongGDE.iconset -o "$APP/Resources/soongGDE.icns"
cp Info.plist "$APP/"
cp Web/* "$APP/Resources/Web/"
cp Tests/ui.js "$APP/Resources/"
codesign --force --sign - build/soongGDE.app
codesign --verify --strict build/soongGDE.app
xcrun swiftc -swift-version 5 Sources/Reader.swift Sources/TextDocuments.swift Tests/Check.swift -o build/check
xcrun swiftc -swift-version 5 Sources/PersonalNotes.swift Tests/NotesCheck.swift -o build/notes-check
