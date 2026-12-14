# Application audit

The audit covered sequence readers, collection storage, Linux and macOS host code, imported-content handling, viewer navigation and exports, Lab calculations and retained state, and build/test scripts. It builds on the earlier [Lab calculation review](Lab-validation.md). The fixes below were reproduced with generated fixtures or targeted tests; passing examples are not a claim that every input or platform is defect-free.

## Confirmed findings and fixes

P1 marks incorrect calculation inputs or a credible process-exhaustion failure. P2 marks a reproducible import, display, export or constraint error. P3 marks a smaller interaction defect.

| Priority | Finding and impact | Resolution and evidence |
| --- | --- | --- |
| P1 | Saved SnapGene primers containing invalid characters, or more than 1,000 bases, were silently changed into usable oligos. Subsequent PCR could use a different primer from the file. | Preserve the original archived text; mark invalid/oversized sequences unavailable for calculation. Reader fixture verifies accepted and rejected values without changing the source file. |
| P1 | Restriction-site editing constructed thousands of full-sequence candidate copies, risking memory exhaustion on ordinary large files. | Evaluate edits in a small local codon context, then construct the chosen product once. A 500 kb input passes under a 64 MB Node heap. |
| P1 | Exact-overlap and greedy assembly could perform excessive work on accepted sequences; repeated matching and reports could allocate excessive results. | Linear-time exact-overlap matching, explicit input/work/hit limits, bounded report rows, and a streamed codon report. An independent overlap oracle and expensive-input rejection tests cover these limits. |
| P1 | Lab products and source snapshots grew outside the native file limits; failed operations also retained new source data. | Limit retained products to 50, snapshots to 1,000 and sequence letters to 24 million. Commit snapshots only on successful operations; quota errors preserve the unsaved result and existing products. |
| P2 | GenBank/EMBL quoted qualifiers mishandled doubled quotes at continuation boundaries, rejecting valid records or accepting malformed ones. | Scan escaped quotes and require the unescaped closing quote at the end. Compare literal values against Biopython; reject unterminated qualifiers. |
| P2 | Reverse compound locations retained the forward segment order. | Reverse the parts for `complement(join(...))`; compare order and coordinates with Biopython. |
| P2 | A single XML feature or primer could contain almost the entire XML element allowance in segments. | Limit each feature/primer to 2,048 segments, matching the text-reader limit. Boundary fixtures check acceptance and rejection. |
| P1 | Many individually valid features could still expand into more than 140,000 map segments and stall lane placement/rendering. | Bound maps to 800 annotations and 4,000 non-gap segments, prioritize the selected annotation, show an omission notice, and retain the complete source for tables/TSV. Stress and interval-placement regressions cover the aggregate case. |
| P2 | Stored alignment rows using period gaps were falsely marked different from their source. | Ignore both supported gap characters when checking source identity. |
| P2 | Control characters permitted in filenames and sequence titles made exported SVG invalid and PNG rendering fail. | Replace XML-forbidden characters only in SVG output; keep original metadata. Both map layouts and PNG generation are exercised. |
| P2 | A mixed-record file's initial protein kind overrode explicit nucleotide units on later members. | Explicit member `aa`/`bp`/`nt` units take precedence in Analyze and Lab. Tests navigate between protein and nucleotide members. |
| P2 | An unreadable/invalid UTF-8 saved note blocked otherwise valid Linux documents; macOS read notes without a size bound and silently ignored failures. | Bound note reads to 400,000 bytes, open the source with a visible warning on note failure, and preserve the note file unchanged. Warnings follow every member in multi-record files. |
| P2 | Fractional or invalid numeric values could silently disable reading-frame constraints or change coordinate interpretation. | Reject invalid whole-number parameters and test them through both the engine and UI. |
| P2 | Unknown bases generated false methylation motif reports; malformed overhang text could be silently altered. | Require exact resolved methylation motifs and validate overhang input before normalization. |
| P2 | Operations retained all checked sources even when they consumed only one, or no records, making replay lineage inconsistent and wasting the snapshot quota. | Record only the consumed sources in results and snapshots, without changing the user's checked selection. |
| P3 | Saving a personal note on a virtual product sent a nonexistent file ID to the native host. | Report that virtual products have no personal notes and send no save request. |
| P3 | Find in Lab focused a hidden annotation filter. | Open Records and focus the visible search field. |

## Verification

| Final check | Result |
| --- | --- |
| Rebuilt Linux application and `Tests/check.sh` | Passed, including actual GTK/WebKit bridge execution |
| Complete browser suite, Chromium 160.0.8195.19 | Passed |
| Complete browser suite, WebKit 27.2 | Passed |
| Restriction reference comparison | 414 cut maps agree with Biopython |
| Reader corruption exercise | 80 deterministic mutations completed without process crash or timeout |
| Site-edit memory regression | 500 kb input completed within a 64 MB Node heap |
| Multipart map stress regression | 143,360 input segments handled with bounded rendering |
| Shell syntax, Python compilation, JavaScript syntax and diff checks | Passed |

- Rebuilt the Linux host assets, Swift reader and test executables from the audited source using an isolated Swift 6.3.2 toolchain and bundled runtime.
- Reader checks compare flat-file qualifiers, compound locations and sequence content with Biopython, exercise SCF/ABIF boundaries, and run 80 deterministic malformed-container mutations. A mutation may parse successfully or be rejected; a crash or timeout fails the test.
- Calculation checks include all Lab regression files, 414 restriction cut maps against Biopython, translation/codon comparisons, independent overlap matching, and exhaustive short-RNA pair-count comparisons.
- Browser tests run the shared application in Chromium and WebKit, including source selection, native-message stubs, exact PCR products, saved recipe integrity, note acknowledgements, exports, alphabet switching and session quotas.
- Native Linux tests exercise parsed FASTA records, the actual Swift/WebKit bridge, note persistence, collection reopening, operation controls and quota errors.
- Maximum accepted 8,388,608-letter sequence navigation was exercised at narrow width and enlarged type in Chromium and WebKit; the last position remained reachable.
- Shell scripts receive Bash syntax checks. Python changes receive compilation checks. JavaScript and patch whitespace checks are included in validation.

The runnable entry points are `Tests/check.sh` after a Linux build, and `python3 Tests/browser.py` with Playwright engines installed. New focused checks are `Tests/reader_audit.py`, `Tests/NotesCheck.swift`, `Tests/drawing.js`, `Tests/audit_ui.js`, `Tests/lab_audit.js` and `Tests/lab_audit_ui.js`. On this Fedora host, Playwright's WebKit required an isolated compatibility-library wrapper under ignored `build/playwright-runtime/`; the native GTK test used the installed system WebKit.

## Remaining limits and unverified areas

- Native macOS UI execution, signing and packaging cannot be verified on this Linux machine. The macOS host was reviewed statically, and its new Foundation-only note loader was compiled and tested on Linux.
- The proprietary installed SnapGene sample corpus was unavailable. Generated fixtures and independent libraries support the tested parser behavior; they do not establish support for every vendor-specific packet or historical version.
- The user-profile installer was reviewed and syntax-checked, but the audit does not replace the user's installed application. The rebuilt Linux app is under `build/soongGDE-linux/`.
- Imported markup, CSP, navigation restrictions and export escaping were reviewed, with targeted rendering tests. This is not a formal penetration test or exhaustive parser fuzzing campaign.
- [Lab's biological model limitations](Lab-validation.md#model-limits) remain: guide scoring, melting temperatures and RNA folding are simplified models; Gateway and TA/GC/TOPO are illustrative. Calculation regression coverage does not establish experimental performance.
- Lab retains lineage for the session rather than deleting snapshots when files close. Its explicit quotas bound this state; restarting the app releases it.

The audit did not find further confirmed defects in the exercised collection, alignment, trace and note-acknowledgement paths after the listed fixes. That conclusion is limited to the stated review and test coverage.
