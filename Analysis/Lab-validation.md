# Lab calculation review

This review covers the shared implementation in `Web/lab.js`. It separates deterministic sequence correctness from biological prediction quality. The earlier source-selector fix only established that opened records reached Lab; it did not validate these calculations.

## Defects corrected

| Area | Corrections | Regression evidence |
| --- | --- | --- |
| Restriction digestion | NotI/NdeI cut offsets; reverse-strand cuts; blunt and origin-spanning ends; single-cut circular rotation and product topology; incorrect BamHI/Dam blocking | Literal cut/fragment cases plus 414 cut maps against Biopython for all 23 supported enzymes |
| Restriction cloning | Insert placement between linear vector arms; actual cut counts and end compatibility; reverse orientation; Boolean checkbox values | Exact linear/circular products and rejected absent, extra, or incompatible sites |
| Golden Gate | Require inward-facing Type IIS sites; derive fusion ends from DNA and compare with supplied overhangs; reject unsuitable donors | Exact products, circular donor rotations, false overhang declarations, missing/extra sites |
| PCR and specificity | Reverse complement the reverse primer and replace its binding region; preserve tails/substitutions; choose compatible primer pairs; search both template orientations and circular origins; count by record identity | Exact products, reverse-complement/rotation invariance, primer coordinates, duplicate source names, invalid pairs, saved primers |
| Primer reports | Numeric hairpin scores; complementary self-dimer runs; circular binding; skip unresolved primer-design windows | Numeric structure examples and origin-spanning binding cases |
| Silent design and site edits | Restrict edits to the selected ORF and preserve codon length; correct one-based ORF selection and reverse annotations; require valid reading frames; do not certify ambiguous changed codons as silent | Exact forward/reverse products, unchanged flanks, translation and length checks |
| Codon and synthetic design | Preserve frame-prefix/trailing bases; remove the unsupported CAI number; remove requested sites only through synonymous recoding; retain ambiguous residue positions as NNN | All 64 standard-code codons across every preset; repeated site removal; immutable-flank rejection |
| CRISPR | Source coordinates on both strands; adjacent NGG required for comparison hits; same-source alternatives included and intended locus excluded; every displayed candidate checked | PAM-negative counterexamples, reverse-strand targets, repeated loci, circular origin, shortlist coverage |
| ORFs and motifs | Correct reverse-reference intervals and viewer direction; exact motif matches instead of annotating unknown bases | Literal forward/reverse/nested ORFs, annotation intervals, N-only negative control |
| RNA | Correct and expose dot-bracket notation | Pair counts independently compared with exhaustive noncrossing enumeration on 44 short RNAs; pairing, loop, and nesting invariants |
| UI and replay | Restore actual select values; keep method parameters separate; honor Add/Delete options; freeze the run's parents and parameters before adding/replaying products | Browser/native controls exercise exact PCR output and change form inputs after Run before saving |

Invalid nucleotide letters and gapped inputs are rejected by sequence-changing operations instead of silently creating altered DNA. Greedy sequence assembly reports conflicting bases as N instead of arbitrarily selecting a letter and calling it a majority consensus.

## Model limits

- **Restriction digestion:** reports cuts on the displayed strand. Unknown recognition bases do not establish a cut. Methylation suppression currently covers assumed Dam methylation at overlapping XbaI sites only; methylation state is not inferred from sequence.
- **Restriction cloning:** requires the supported cut architecture and compatible derived ends. Enzyme activity, partial digestion, reaction efficiency, and end repair are not modeled.
- **Golden Gate:** supports the validated two-site donor architecture and ordered fusion ends; it does not predict ligase fidelity or reaction yield.
- **Gateway:** uses synthetic short att motifs for illustrative sequence splicing. It is not a validated predictor of real Gateway BP/LR products.
- **TA/GC/TOPO:** concatenates prepared vector and insert sequences. It does not infer terminal bases, topoisomerase chemistry, or compatibility. Generic ligation's optional overhangs are declarations supplied by the user.
- **PCR:** returns the fewest-mismatch, then shortest supported candidate. Binding intervals must be inward-facing and nonoverlapping, with at most one circumference on circular templates. Matching does not predict extension probability, reaction yield, or experimental specificity.
- **Primer and hybridization reports:** simple length/GC temperature formulas, illustrative mismatch penalties, and complementary-run scores. No salt/concentration-aware nearest-neighbor thermodynamics or validated primer-design model is supplied. Primer design searches linear flanks.
- **CRISPR:** the score is an unvalidated sequence heuristic. The top 100 candidates by the initial heuristic are searched against selected records for NGG-associated matches with at most two mismatches. This is not a genome-wide search or an editing-efficiency prediction; bulges and alternative PAMs are omitted.
- **ORFs and motifs:** standard code, complete ATG-to-stop ORFs, including nested starts; no origin-spanning ORFs or motifs. Short motifs are sequence matches, not evidence of functional regulatory elements.
- **RNA:** maximizes noncrossing Watson–Crick/G–U pairs with at least three unpaired bases in a hairpin, using the first 1,000 bases. It does not minimize free energy or model pseudoknots, kinetics, or concentrations.
- **Codon design:** fixed lookup presets, not measured codon-frequency tables or expression optimization. CAI is not available. Synthetic restriction-site removal uses a bounded greedy synonymous search and reports failure when it cannot preserve the protein and flanks.
- **Sequence assembly:** greedy forward-orientation overlap assembly without read-quality or coverage inference. Gel output plots supplied/predicted lengths, not physical migration or band intensity.

## Running the checks

```sh
node Tests/lab.js
node Tests/lab_cloning.js
node Tests/lab_pcr.js
node Tests/lab_predictions.js
node Tests/lab_design.js
node Tests/lab_audit.js
python3 Tests/lab_restriction.py  # requires Biopython and Node.js
python3 Tests/browser.py         # requires Playwright Chromium and WebKit
/usr/bin/python3 Tests/linux_ui.py  # current staged Linux app and GTK session
```

The computation checks are also included in `Tests/check.sh`. Browser checks include source discovery and the operation controls. Native Linux checks use parsed multi-record FASTA input and the same operation-control tests through the WebKit bridge.

## References

- [NEB recognition and cleavage chart](https://www.neb.com/en-us/tools-and-resources/selection-charts/alphabetized-list-of-recognition-specificities), [BamHI methylation sensitivity](https://www.neb.com/en-us/faqs/is-there-any-difference-in-the-methylation-sensitivity-between-bamhi-hf-and-bamhi), and [XbaI methylation sensitivity](https://www.neb.com/faqs/is-xbai-affected-by-methylation) support the enzyme conventions and limited methylation cases.
- [Addgene primer design](https://www.addgene.org/protocols/primer-design/) and [PCR cloning](https://blog.addgene.org/plasmid-cloning-by-pcr) describe primer orientation and 5′ additions. [IDT OligoAnalyzer](https://www.idtdna.com/pages/tools/oligoanalyzer) illustrates the reaction-condition inputs absent from Lab's simple estimates.
- [NCBI genetic codes](https://www.ncbi.nlm.nih.gov/datasets/docs/v2/data-processing/taxonomy-processing/genetic-codes/) defines the standard translation table. [Biopython's CAI implementation](https://biopython.org/docs/latest/api/Bio.SeqUtils.html) requires reference codon adaptiveness, unlike the removed arbitrary score.
- [Addgene's CRISPR guide](https://www.addgene.org/guides/crispr/), [NCBI ORFfinder](https://trace.ncbi.nlm.nih.gov/orffinder/), and the [Freiburg Nussinov teaching model](https://rna.informatik.uni-freiburg.de/Teaching/index.jsp?toolName=Nussinov) provide the conventions used in the bounded prediction models.

Agreement on these examples supports the specified computation behavior. It does not establish biological predictive accuracy or experimental performance.
