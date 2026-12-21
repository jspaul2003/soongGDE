# soongGDE

soongGDE is an offline sequence viewer and annotation editor for Linux and macOS. Open SnapGene, GenBank and FASTA files in separate tabs, compare records and edit annotations, titles and descriptions. Save an annotated `.gde` copy while keeping the original files and sequence letters unchanged. No account or SnapGene installation is required.

## Build and run

### Linux

The Linux app uses GTK 4.10 or newer, WebKitGTK 6.0, and the system Python 3 with PyGObject and Cairo. Building the shared reader requires Swift, a C toolchain, and the OpenSSL and XZ development headers. For example, on Fedora 44 you can install these packages and build from the repository root.

```sh
sudo dnf install swift-lang gcc openssl-devel xz-devel python3-gobject python3-cairo gtk4 webkitgtk6.0
./build.sh
build/soongGDE-linux/soonggde
```

To install the build in your own profile, close the viewer and run the following commands without sudo.

```sh
./install-linux.sh
~/.local/bin/soonggde
```

Launch **soongGDE** from Applications or pass local file paths to the command. The installer updates `~/.local/lib/soongGDE`, the command link and the desktop launcher and icon. It leaves document associations alone. The same app runs under Wayland and X11.

The default build uses the installed Swift runtime. To use an unpacked Fedora Swift distribution, put its compiler on PATH, set `SWIFT_LIBRARY_PATH` to the directory with the matching Swift runtime libraries and `SWIFT_RUNTIME_LICENSE` to their license file, and run `./build.sh`. The build copies the required runtime libraries and license into the app. The desktop still needs GTK, WebKitGTK and the Python bindings.

### macOS

On macOS 13 or later with Apple Command Line Tools installed, run these commands from the repository root.

```sh
./build.sh
open build/soongGDE.app
```

The build script compiles and locally signs the app for the current Mac. You can copy `build/soongGDE.app` to `~/Applications` to keep it there. The app registers as an alternate viewer.

## Start browsing

The shortcuts below use **⌘** on macOS. On Linux, use **Ctrl** in its place. To switch documents on Linux, use **Ctrl+Page Up** or **Ctrl+Page Down**.

Use the moon or sun in the toolbar to switch between dark and light mode. To restore **Follow system** (the default), open **Display settings** with **Ctrl+,** on Linux or **⌘,** on macOS, choose the appearance and click **Apply**. **Cancel** restores the previous theme. Map exports retain a light palette for printing.

1. Launch soongGDE and choose **Open files** or press **⌘O**. Drop files into the window to open several at once. The example uses invented intervals, placeholder letters and illustrative charts.
2. Select a feature on the map or in the right sidebar. **⌘F** focuses the annotation filter. Match names, coordinates, types or qualifiers. Use the type picker to narrow the list. Above 200 matches, use the range picker beneath the filter to page through the sidebar and table together. Searches and TSV exports span all matching pages. Press **⌘1** for Map, **⌘2** for Sequence, **⌘3** for Features or **⌘4** for Description. The selection follows you between views. Escape clears a selection.
3. In Sequence, enter a one-based position and press **Go**, or enter literal text and use **Next**. Matching ignores case. Select a colored track under the letters to highlight the whole annotation. Each line shows up to four tracks at a position. Choose **View all on this line** to search crowded lines.
4. In Description, review the document metadata, warnings and zero-based packet offsets. For an alignment, scroll the saved rows horizontally. A triangle marks a row that differs from the stored source after removing gaps.
5. Press **⌘E** to export. The SVG or PNG reflects the current map layout, selection and filters. The TSV includes each visible annotation segment and its annotation note. The text report includes all feature names, metadata and your personal note. The **File structure** JSON contains the packet directory and summary, excluding sequence letters and notes. Review exported content before sharing.

## Edit annotations

1. Open **Sequence** and drag across the letters, then click **+** to annotate the selection. To extend a range from a specific position, enter the position, press **Go** and Shift-click the other endpoint. You can also choose **Add annotation** and enter positions directly.
2. Set a name, type, direction, color and optional annotation note. Positions start at 1 and include both endpoints. On a circular record an end before the start crosses the origin. Use **Additional ranges** for up to 64 ranges in total. The editor preserves complex stored locations such as gaps and text-only locations.
3. Choose **Add annotation** to see the result in Sequence, Map and Features. Select a track and choose **Edit** to change or delete it. **Revert** restores an edited source annotation. **Description → Edit record details** changes the title and description for the current record.
4. Choose **Undo** or **Redo** in the sidebar or Description view. The app keeps up to 30 steps per record in the current session. **Description → Restore original** clears local changes to the selected record, including its title, description and supplied structure.

The app automatically saves confirmed changes under `Annotations/` in the [local data folder](#browse-saved-records-and-collections). Identical files share edits by SHA-256. Each record in a file has its own changes. The limit is 4 MiB of edits per file. If saving fails, keep the document open and choose **Retry save** in the footer. Examples and new tabs keep edits in memory only. Save an annotated copy to keep those edits after closing the tab. Lab products remain session-only.

**File → Save Annotated Copy** or **Export → Annotated copy** saves a portable `.gde` file. Reopen it with **Open files** to continue on another machine. It contains the current record's unchanged letters, title, description, topology, source identifier, all annotations including hidden ones, their stored qualifiers and notes, and any supplied structure. Other records, file history, local paths and personal notes stay separate. Copies support up to 32 MiB, 8,388,608 letters, 40,000 annotations and 300,000 segments and qualifiers combined.

**Description → Import GFF3** accepts pasted [GFF3](https://github.com/The-Sequence-Ontology/Specifications/blob/master/gff3.md) annotations for one record. Include the version header and nine tab-separated columns. Omit FASTA text. Check the preview against the current record before importing. Import adds labels, types, ranges, directions, colors and notes. Rows with the same ID form one annotation. **Export → Annotation tracks** writes positioned segments as `sequence_feature` with the original type in `stored_type`. It skips gaps and unpositioned annotations. Use the annotated copy to preserve all parsed details.

## Review a record

| View | Shortcut | What you can do |
| --- | --- | --- |
| Analyze | ⌘7 | Check composition, coverage by existing annotations, forward translation and codon counts. |
| Compare | ⌘8 | Align two or more open records to one reference, or inspect an existing alignment. Jump between changes and inspect a column consensus. |
| Gel | ⌘9 | Plot supplied band sizes side by side and export an SVG with a lane key. |
| Trace | ⌘0 | Inspect stored channels and labels, zoom and step between recorded calls. |
| Records | ⌘5 | Follow saved history, primers, references, lanes and alignment rows; search titles and step through the stored path. |
| Lab | — | Run local molecular simulations and keep virtual products in this session. |

**Analyze** counts overlapping annotation segments once and skips gap segments. Select a feature type to inspect its annotations. If a file leaves its alphabet unspecified, choose **Nucleotide** or **Protein** yourself. GC excludes unresolved symbols and gaps. Translation uses the [NCBI standard code, table 1](https://www.ncbi.nlm.nih.gov/Taxonomy/Utils/wprintgc.cgi#SG1) in file order from position 1, 2 or 3. Gaps retain their positions. An unresolved triplet shows as `X`, a stop as `*`. Translation ends at the last complete triplet, including on circular maps. Select a triplet to open its source position. Codon shares use resolved triplets only. **Export counts** saves a JSON summary.

**Analyze → Structure** shows an existing dot-bracket result for records up to 250,000 positions. Paste one dot or balanced parenthesis per position, including gaps. Whitespace is ignored. Choose **Save structure**, then select an arc to inspect its endpoints. This view does not predict folds.

**Compare** accepts individual files or members of a multi-record file. Choose **Open records**, select a reference and at least one other record, then choose **Compare**. **Global alignment** strips gaps and computes minimum edit distance against the chosen reference. Each substitution, insertion and deletion costs one. When combining the pairs, insertions at the same reference boundary are left-aligned. This is a reference-based multiple alignment. The combined rows can depend on which reference you choose. The viewer accepts up to 32 selections of 250,000 letters each, with a shared budget of 20 million calculation cells. If the exact pairwise optimum cannot be established within that limit, it reports the limit.

Choose **Use existing columns** for equal-width records with gaps already in place. Saved alignment groups also retain their original columns. Comparison ignores case and treats periods and hyphens as gaps. Other letters are literal. A strict majority, including gaps, determines the consensus. A middle dot means no majority. Pair identity excludes positions where both rows have a gap. The JSON summary includes row names and statistics and omits alignment text and personal notes.

**Gel** displays supplied sizes on a logarithmic scale. Label each lane Sample, Ladder, Digest or PCR and enter whole sizes in bp separated by spaces or newlines. The chart supports up to 24 lanes and 128 values per lane. A `.gel` file supplies stored labels and roles only. Changes remain in this session. The chart does not infer fragment sizes or model migration.

**Trace** reads [SCF 3.00](https://staden.sourceforge.net/manual/formats_unix_4.html) and [ABIF v1](https://archive.gfjc.fiu.edu/workshops/resources/articles/ABIF_File_Format.pdf) files, including `.ab1` and `.abi`. The plot uses stored signals and any compatible saved call positions. Raw ABIF signals appear without call labels. The display limit is 131,072 samples per channel and 16,384 calls. Check File for warnings when data is missing, unsupported or too large. ZTR support is limited to the section directory.

**Records** uses saved parent links for the history tree. Choose a branch, then use **Play path** or the step controls. The viewer follows existing labels, primers and links. It does not run reactions, generate products, design sequences or recover missing intermediates.

## Simulate in Lab

**Lab** adds an in-memory workbench for open nucleotide records. Choose records and an operation, run it, then add the result as a virtual product. Products are not written back to the source file and are not included in collections.

- **Cloning:** restriction digestion and cloning, Gibson/In-Fusion/HiFi-style overlap assembly, Golden Gate overhang validation, Gateway BP/LR, ligation with overhang compatibility, circularization, and TA/GC/TOPO insertion. Overlap methods use exact suffix/prefix matches.
- **PCR and enzymes:** standard PCR with 5′ tails and mismatch tolerance, overlap extension PCR, file-primer lookup, primer-binding prediction, automated primer suggestions, selected-template amplification specificity, restriction-site and overhang reports, methylation-conflict marking, and restriction-site editing.
- **Design and sequence computation:** CRISPR NGG guide scoring with selected-record off-target counts, ORF detection, motif annotation, approximate RNA folding, reverse translation, host-preference codon optimization, synthetic construct assembly, and insertion/deletion modeling.
- **Alignment, gels and history:** reference-based pairwise or multiple alignment, greedy overlap assembly, predicted-band SVG with ladder and sample lanes, product lineage, snapshots for reconstruction, and operation replay. Complex biological ends are modeled at the level described in the result notes; verify designs before ordering reagents.

The [Lab validation report](Analysis/Lab-validation.md) records the calculation checks and model limits. Restriction cuts are compared with Biopython, and regression tests check cloning/PCR products, source coordinates, synonymous translation, and RNA pair counts. Guide scores and oligo temperatures are heuristics; Gateway and TA/GC/TOPO are illustrative construct models. These checks do not establish experimental success or prediction accuracy.

Lab retains at most 50 products, 1,000 source snapshots and 24 million sequence letters per session. Closing a source keeps its replay snapshot; restart the app to release the session. Individual operations report their input and calculation limits. The [application audit](Analysis/Audit.md) covers reader, viewer, native-host and resource-handling fixes and verification limits.

## Display options and exports

- Choose **Display Settings** with **⌘,**. Switch between the default palette and the stored segment colors. You can exclude features marked hidden in a source document, adjust sequence text size, or group letters in sets of 5, 10 or 20. These display preferences are stored on this device.
- For files containing several records, use the picker next to the filename or select a title under **Records**. Map and annotation exports apply to the selected record. The file hash, collection entry and personal note are shared across the file.
- **⌘P** opens the system print panel for a map. The raster image uses a white background and measures 2,400 pixels on its longer edge. For scalable graphics choose SVG under Export.
- The Description page renders basic formatting in stored descriptions and comments. Expand **Stored markup** to inspect the original text. Imported links are displayed as text only.
- **Citations · RIS** in Records exports the references matching the current search. Clear the search to export all citations. Author names and page text are preserved as RIS notes.

## Browse saved records and collections

- Choose **Records** with **⌘5**. Search by label and choose **Export matches** to save matching rows as JSON. Clear the search to **Export index** for the entire document. A filtered history keeps parent links only when both rows match. Leading and trailing spaces in searches are ignored.
- Review the JSON before sharing. It includes the document name, checksum and warnings, plus details from the exported rows. These can include citation details, saved text, links and custom fields. The directory and its export keep original text, including capitalization and punctuation. The index omits alignment letters and personal notes.
- Choose **Library** with **⌘6**. Search open files by filename, notes, annotations, metadata and saved titles. Search covers every record in a multi-record file. Sort or filter the results. **Export list** saves a JSON index of the matching open files.
- To return to a group later, select its files in Library, enter a unique collection name and choose **Save collection**. Collections are soongGDE lists, separate from SnapGene's own collection format. File locations and checksums are stored as plain JSON in `Collections.json` in the local data folder. Reopening skips files whose contents have changed or whose paths are unavailable. **Remove** deletes just the list after confirmation. Your original files and notes stay where they are.

**Local data** lives in `$XDG_DATA_HOME/soongGDE` on Linux (usually `~/.local/share/soongGDE`) and `~/Library/Application Support/soongGDE` on macOS. Linux stores display preferences in `Display.json`. macOS uses the system defaults database.

**Notes are optional.** Press **⌘S** or click **Save note** before closing or quitting. Unsaved edits are held only in this session. A close guard prompts you to save before closing a document. Quitting with unsaved notes requires confirmation. Notes are plain text in the local `Notes/` subfolder, keyed by SHA-256. Identical file contents share one note and one open document. Changing the source creates a new content key. soongGDE does not edit source documents.

## What the reader covers

- SnapGene DNA, RNA and protein documents with the observed header and sequence packets. Sequence letters, case, feature names, ranges, segment colors, named qualifier values and plain metadata are read directly. The default palette is independent. Open a feature to see source color codes. The default DNA map uses the stored topology bit. The RNA, protein and FASTA views use linear layout.
- Annotation and primer coordinates are inclusive. Segments crossing the origin are shown on circular maps. Gap segments are listed separately. By default all parsed features are listed, including records marked hidden in the source. Primer packets and history operations are outside the annotation list. Unsupported XML is omitted with a warning.
- The viewer shows saved alignment rows in the tested .dnaln and .praln files. It lists embedded blocks and stored lane identifiers for .gel files. The history browser handles up to 10,000 saved labels per document.
- The text reader opens FASTA, FASTQ, GenBank, GenPept and EMBL archives, including multiple records. Plain Clustal and Stockholm alignment rows are supported for viewing. FASTQ quality characters are checked for length and syntax only. No quality scores are calculated or decoded. GenBank and EMBL feature tables support positions, inclusive ranges, joins and an outer complement. Unsupported locations are retained as text with a warning. Partial records, unsupported continuations and inconsistent sequence lengths can fail to open. Native .clxn files, proprietary editing and save-back are outside this build.
- Text input is limited to 32 MiB of UTF-8 and 1,000 sequence records, or 2,000 aligned rows. SnapGene files are limited to 64 MiB. The reader supports 8,388,608 letters per document, 20,000 annotations and 16 MiB per supported XML packet. Open up to 30 files per picker batch, or a saved group of up to 50 files. The app holds 50 files at once, with a combined limit of 24 million sequence letters, alignment characters and packed trace bytes. Large maps prioritize the selected feature and display up to 800 annotations and 4,000 non-gap segments, with a notice when some are omitted. Tables and TSV exports retain the complete matching annotations. Circular diagrams draw up to 12 tracks and linear diagrams up to 20. Dense labels are shortened or omitted. Use the feature table for the full parsed list.

## Tests and local analysis

For Linux checks, build first, then run `Tests/check.sh` with Node.js, Python 3.9 or newer and Biopython. GTK checks use the system Python and a desktop session or `xvfb-run`. The tests use temporary files to exercise notes, collections, local edits and reopening an annotated copy.

For both platforms, the optional browser suite exercises the shared views with Playwright in WebKit and Chromium, including narrow windows. Install the Python Playwright package and its browser engines in your test environment, then run `python3 Tests/browser.py`.

On macOS, run the built app’s text-format and interface checks with Biopython installed.

```sh
python3 Tests/text_formats.py build/soongGDE.app
```

The optional full macOS suite uses Python 3.9 or newer, Biopython, Node.js and the bundled samples in a local installation of SnapGene 9.0.0 at `/Applications/SnapGene.app`.

```sh
python3 Analysis/inspect_bundle.py
Tests/check.sh
```

The analyzer reads the application bundle on disk. It does not launch SnapGene or access project directories. The Qt metadata decoder and report text describe the tested 9.0.0 installation. Review the assumptions before using another version.

The generated `Report/` directory stays local. Open `Report/SnapGene analysis.html` in a browser to explore the results. The directory also contains the file inventory, JSON data and verification logs. No SnapGene executable, user documents, third-party UI art, license material or bundled sequence files are included in this repository.

## Project layout

- `Sources/TextDocuments.swift` handles UTF-8 archives, annotated copies and multi-record navigation data.
- `Sources/Reader.swift` reads container packets, XML and stored alignment rows.
- `Sources/Collections.swift` manages saved local file lists and checksums.
- `Sources/App.swift` implements the macOS host, Finder integration and its WebKit bridge.
- `Sources/Linux/` contains the GTK host, local session storage, Swift reader command and C bindings for SHA-256 and XZ decoding.
- `Web/` contains the shared views, statistics, alignment calculations, SVG and sequence renderers.
- `Web/lab.js` contains the offline simulation engine and Lab view.
- `Web/sequence.js` draws visible rows and maps text selections to positions. `Web/annotations.js` manages local changes, undo and portable copies. `Web/annotation-form.js` handles editing and `Web/annotation-files.js` handles GFF3. `Web/structure.js` displays supplied structures.
- `Sources/Icon.swift` builds the original app icon.
- `Analysis/` contains the static analyzer and report template.
- `Tests/` contains the independent comparisons, malformed-input tests and WebKit checks.
