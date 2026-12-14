# soongGDE

soongGDE is a read-only macOS viewer for sequence documents. Browse circular and linear maps, search annotations, and inspect saved records. Files stay on your Mac. The viewer runs offline without a SnapGene installation or an account.

## Build and run

On macOS 13 or later with Apple Command Line Tools installed, run these commands from the repository root.

```sh
./build.sh
open build/soongGDE.app
```

The build script compiles and locally signs the app for the current Mac. You can copy `build/soongGDE.app` to `~/Applications` to keep it there. The app registers as an alternate viewer.

## Start browsing

1. Launch soongGDE and choose **Open files** or press **⌘O**. Drop files into the window to open several at once. The example uses invented intervals and only the letter N.
2. Select a feature on the map or in the right sidebar. **⌘F** focuses the annotation filter. Match names, coordinates, types or qualifiers. Use the type picker to narrow the list. Press **⌘1** for Map, **⌘2** for Sequence, **⌘3** for Features or **⌘4** for File. The selection follows you between views. Escape clears a selection.
3. In Sequence, enter a one-based position and press **Go**, or enter literal text and use **Next**. Matching ignores case. Underlines identify annotated intervals. Selecting a feature highlights its segments. Overlapping features are individually available in the sidebar.
4. In File, review the document metadata, warnings and zero-based packet offsets. For an alignment, scroll the saved rows horizontally. A triangle marks a row that differs from the stored source after removing gaps.
5. Press **⌘E** to export. The SVG or PNG reflects the current map layout, selection and filters. The TSV includes each visible annotation segment. The text report includes all feature names, metadata and your note. The JSON contains the packet directory and summary, excluding sequence letters and notes. Review exported content before sharing.

## Display options and exports

- Choose **Display Settings** with **⌘,**. Switch between the default palette and the stored segment colors. You can exclude features marked hidden in a source document, adjust sequence text size, or group letters in sets of 5, 10 or 20. These display preferences are stored on this Mac.
- For files containing several records, use the picker next to the filename or select a title under **Records**. Map and annotation exports apply to the selected record. The file hash, collection entry and personal note are shared across the file.
- **⌘P** opens the macOS print panel for a map. The raster image uses a white background and measures 2,400 pixels on its longer edge. For scalable graphics choose SVG under Export.
- The File page renders basic formatting in stored descriptions and comments. Expand **Stored markup** to inspect the original text. Imported links are displayed as text only.
- **Citations · RIS** in Records exports all stored references in the file. Because the original author string is undivided, author names and page text are preserved as RIS notes.

## Browse saved records and collections

- Choose **Records** with **⌘5**. soongGDE displays available history labels and parent relationships, bibliographic references, saved alignment rows, archived lane IDs and labels, or a trace file section directory. Search by label and use **Export index** for a JSON copy of the metadata. The JSON can contain document names and citation details. It omits the alignment letters.
- Choose **Library** with **⌘6**. Search open files by filename, notes, annotations, metadata and saved titles. Sort or filter the results. **Export list** saves a JSON index of the matching open files.
- To return to a group later, select its files in Library, enter a unique collection name and choose **Save collection**. Collections are soongGDE lists, separate from SnapGene's own collection format. File locations and checksums are stored as plain JSON under `~/Library/Application Support/soongGDE/Collections.json`. Reopening skips files whose contents have changed or whose paths are unavailable. **Remove** deletes just the list after confirmation. Your original files and notes stay where they are.

**Notes are optional.** Press **⌘S** or click **Save note** before closing or quitting. Unsaved edits are held only in this session. A close guard prompts you to save before closing a document. Quitting with unsaved notes requires confirmation. Notes are plain text under `~/Library/Application Support/soongGDE/Notes/`, keyed by SHA-256. Identical file contents share one note and one open document. Changing the source creates a new content key. soongGDE does not edit source documents.

## What the reader covers

- SnapGene DNA, RNA and protein documents with the observed header and sequence packets. Sequence letters, case, feature names, ranges, segment colors, named qualifier values and plain metadata are read directly. The default palette is independent. Open a feature to see source color codes. The default DNA map uses the stored topology bit. The RNA, protein and FASTA views use linear layout.
- Annotation coordinates are inclusive. Segments crossing the origin are shown on circular maps. Gap segments are listed separately. By default all parsed features are listed, including records marked hidden in the source. Separate primer packets and history operations are outside the annotation list. Unsupported XML is omitted with a warning.
- The viewer shows saved alignment rows in the tested .dnaln and .praln files. It lists embedded blocks and stored lane identifiers for .gel files. It indexes SCF 3.00 and ZTR sections without interpreting signals or rendering chromatograms. It does not compute alignments, simulate gels, run biological design workflows or cover SnapGene's entire product.
- The text reader opens FASTA, FASTQ, GenBank, GenPept and EMBL archives, including multiple records. Plain Clustal and Stockholm alignment rows are supported for viewing. FASTQ quality characters are checked for length and syntax only. No quality scores are calculated or decoded. GenBank and EMBL feature tables support positions, inclusive ranges, joins and an outer complement. Unsupported locations are retained as text with a warning. Partial records, unsupported continuations and inconsistent sequence lengths can fail to open. Native .clxn files, proprietary editing and save-back are outside this build.
- Text input is limited to 32 MiB of UTF-8 and 1,000 sequence records, or 2,000 aligned rows. SnapGene files are limited to 64 MiB. The reader supports 8,388,608 letters per document, 20,000 annotations and 16 MiB per supported XML packet. Open up to 30 files per picker batch, or a saved group of up to 50 files. The app holds 50 files at once, with a combined limit of 24 million letters. Large maps prioritize the selected feature and up to 800 visible items. Circular diagrams draw up to 12 tracks and linear diagrams up to 20. Dense labels are shortened or omitted. Use the feature table for the full parsed list.

## Tests and local analysis

To run the text-format and interface checks after building, install Biopython in your Python environment and run the following command.

```sh
python3 Tests/text_formats.py build/soongGDE.app
```

The optional full suite uses Python 3.9 or newer, Biopython, Node.js and the bundled samples in a local installation of SnapGene 9.0.0 at `/Applications/SnapGene.app`.

```sh
python3 Analysis/inspect_bundle.py
Tests/check.sh
```

The analyzer reads the application bundle on disk. It does not launch SnapGene or access project directories. The Qt metadata decoder and report text describe the tested 9.0.0 installation. Review the assumptions before using another version.

The generated `Report/` directory stays local. Open `Report/SnapGene analysis.html` in a browser to explore the results. The directory also contains the file inventory, JSON data and verification logs. No SnapGene executable, user documents, third-party UI art, license material or bundled sequence files are included in this repository.

## Project layout

- `Sources/TextDocuments.swift` handles UTF-8 archives and multi-record navigation data.
- `Sources/Reader.swift` reads container packets, XML and stored alignment rows.
- `Sources/Collections.swift` manages saved local file lists and checksums.
- `Sources/App.swift` implements Finder integration, local file dialogs, note storage, export and the WebKit bridge.
- `Web/` contains the interface and the SVG and sequence renderers.
- `Sources/Icon.swift` builds the original app icon.
- `Analysis/` contains the static analyzer and report template.
- `Tests/` contains the independent comparisons, malformed-input tests and WebKit checks.
