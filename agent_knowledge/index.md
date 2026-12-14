# soongGDE agent knowledge

- [Build and run](../README.md#build-and-run) covers the macOS app, Linux host, optional bundled runtime and user-local installation. A Linux install copies its assets. Rebuild and reinstall to update a running profile.
- [Review a record](../README.md#review-a-record) describes how saved data and computed views are separated, with the display and calculation limits.
- Saved SnapGene primers are parsed from packet 5 and exposed as a Records directory; the Lab can run PCR with those saved oligos.
- [Project layout](../README.md#project-layout) maps the shared Swift readers, the native hosts and the shared web interface. Keep bridge messages and keyboard shortcuts consistent in both hosts.
- [Lab](../README.md#simulate-in-lab) is session-only: operations build virtual products with parent links, source snapshots, replay/reconstruction parameters and SVG gel rendering, while source files remain unchanged.
- [Tests and local analysis](../README.md#tests-and-local-analysis) describes the per-platform checks and optional browser suite. Linux GTK tests exercise the built app. The browser suite reads the source under `Web/` directly.
- For memory regressions, profile the GTK process, WebKit web process and short-lived Swift reader separately. [Record.displayRecord](../Sources/Reader.swift) omits duplicated first-member data for transport. [The viewer](../Web/app.js) restores it on arrival and pages large annotation lists. [The paging test](../Tests/annotations.js) checks that filters and exports still include every matching annotation.
