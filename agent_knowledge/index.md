# soongGDE agent knowledge

- [Build and run](../README.md#build-and-run) covers the macOS app, Linux host, optional bundled runtime and user-local installation. A Linux install copies its assets. Rebuild and reinstall to update a running profile.
- [Review a record](../README.md#review-a-record) describes how saved data and computed views are separated, with the display and calculation limits.
- [Edit annotations](../README.md#edit-annotations) covers inline tracks, local edits keyed by source digest and member, portable annotated copies and GFF3 exchange. [Editor checks](../Tests/editing.js) exercise changes and save failures. [GTK checks](../Tests/linux_ui.py) reopen both a source and an exported copy.
- [Project layout](../README.md#project-layout) maps the shared Swift readers, the native hosts and the shared web interface. Keep bridge messages and keyboard shortcuts consistent in both hosts.
- [Tests and local analysis](../README.md#tests-and-local-analysis) describes the per-platform checks and optional browser suite. Linux GTK tests exercise the built app. The browser suite reads the source under `Web/` directly.
- For memory regressions, profile the GTK process, WebKit web process and short-lived Swift reader separately. [Record.displayRecord](../Sources/Reader.swift) omits duplicated first-member data for transport. [The viewer](../Web/app.js) restores it on arrival and pages large annotation lists. [The paging test](../Tests/annotations.js) checks that filters and exports still include every matching annotation.
