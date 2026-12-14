#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
B=/Applications/SnapGene.app/Contents/Resources
A=${1:-build/soongGDE.app}
args=()
for ext in dna rna prot gel praln dnaln; do
  f="$(find "$B" -name "*.$ext" -print -quit)"
  if [[ -n "$f" ]]; then args+=("$f"); fi
done
"$A/Contents/MacOS/soongGDE" --test-ui "$PWD/Tests" "${args[@]}"
