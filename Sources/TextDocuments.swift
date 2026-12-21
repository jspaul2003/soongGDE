import Foundation

// A text record keeps the original letters and coordinates as archived in the
// document. Display calculations use separate copies.
struct TextMember: Codable {
    let title: String
    var sequence: String
    var units: String = "letters"
    var circular = false
    var metadata: [[String]] = []
    var features: [Annotation] = []
    var warnings: [String] = []
}

enum TextDocuments {
    static let maxMembers=1000
    // Decode only the selected record. Never trust a saved document's paths,
    // checksum, local note, flags or other native state.
    private struct Snapshot: Decodable {
        let format, source, title, units, sequence, structure: String
        let description, alphabet: String?
        let version: Int
        let circular: Bool
        let features: [Annotation]
    }
    static func snapshot(_ data: Data, name: String, id: String) throws -> Record {
        guard data.count<=32*1024*1024,
              let item=try? JSONDecoder().decode(Snapshot.self,from:data),
              item.format=="soongGDE annotations", item.version==1,
              item.source=="sample" || item.source=="session" || (item.source.utf8.count==64 && item.source.utf8.allSatisfy({
                (48...57).contains($0) || (97...102).contains($0)
              })), ["bp","nt","aa","letters"].contains(item.units),
              !item.sequence.isEmpty, item.sequence.utf8.count<=Reader.maxLetters,
              item.sequence.utf8.allSatisfy(Reader.validLetter), item.features.count<=40000 else {
            throw ReadIssue("Expected a soongGDE annotated copy (version 1) up to 32 MiB.")
        }
        let length=item.sequence.utf8.count
        var components=0
        for a in item.features {
            components+=a.fields.count+a.segments.count
            guard components<=300000, a.fields.allSatisfy({$0.count==2}),
                  a.segments.allSatisfy({(1...length).contains($0.start) && (1...length).contains($0.end)
                      && ($0.start <= $0.end || item.circular)}) else {
                throw ReadIssue("Invalid or oversized annotation in the annotated copy.")
            }
        }
        var record=Record(id:id,name:name,kind:"GDE",size:data.count,versions:[])
        record.recordTitle=item.title
        record.recordDescription=item.description
        if let alphabet=item.alphabet,["protein","nucleotide","letters"].contains(alphabet) {
            record.recordAlphabet=alphabet
        }
        record.units=item.units
        record.circular=item.circular
        record.sequence=item.sequence
        record.features=item.features
        record.metadata=[["Record",item.title],["Original document",item.source]]
        if !item.structure.isEmpty {
            let invalid=ReadIssue("Invalid stored structure in the annotated copy.")
            guard length<=250000, item.structure.utf8.count==length else {throw invalid}
            var depth=0
            for symbol in item.structure.utf8 {
                switch symbol {
                case 40: depth+=1
                case 41: depth-=1
                case 46: break
                default: throw invalid
                }
                guard depth>=0 else {throw invalid}
            }
            guard depth==0 else {throw invalid}
            record.structure=item.structure
        }
        return record
    }
    private static func clean(_ value: String) -> String {value.trimmingCharacters(in:.whitespacesAndNewlines)}
    private static func words(_ value: String) -> [String] {value.split(whereSeparator:{$0.isWhitespace}).map(String.init)}
    private static func letters(_ value: String, numbered: Bool=false) throws -> String {
        let raw=value.utf8.filter { ![9,32].contains($0) && !(numbered && (48...57).contains($0)) }
        guard raw.allSatisfy(Reader.validLetter) else {throw ReadIssue("Unexpected character in a stored sequence.")}
        return String(decoding:raw,as:UTF8.self)
    }
    static func read(_ data: Data, name: String, id: String) throws -> Record {
        guard data.count<=32*1024*1024, !data.contains(0), var text=String(data:data,encoding:.utf8) else {
            throw ReadIssue("Expected a supported document or a UTF-8 text file up to 32 MiB.")
        }
        if text.first=="\u{feff}" {text.removeFirst()}
        guard text.utf8.lazy.filter({$0==10 || $0==13}).prefix(1200001).count<=1200000 else {throw ReadIssue("Too many text lines.")}
        let lines=text.split(whereSeparator:{$0.isNewline}).compactMap { line in
            line.allSatisfy({$0.isWhitespace}) ? nil : String(line)
        }
        guard let first=lines.first else {throw ReadIssue("Empty text document.")}
        var parts=[TextMember]()
        var total=0,annotations=0
        func add(_ part: TextMember) throws {
            total+=part.sequence.utf8.count
            annotations+=part.features.count
            guard !part.sequence.isEmpty, parts.count<maxMembers, total<=Reader.maxLetters, annotations<=20000 else {
                throw ReadIssue("Empty record or text file exceeds the record, letter or feature limit.")
            }
            parts.append(part)
        }
        let kind:String
        if first.hasPrefix(">") {
            kind="FASTA"
            var title="",seq=[UInt8]()
            seq.reserveCapacity(min(data.count,Reader.maxLetters))
            func finish() throws {
                try add(TextMember(title:title,sequence:String(decoding:seq,as:UTF8.self),metadata:[["Header",title]]))
                seq.removeAll(keepingCapacity:true)
            }
            for (i,line) in lines.enumerated() {
                if line.hasPrefix(">") {
                    if i>0 {try finish()}
                    title=clean(String(line.dropFirst()))
                    if title.isEmpty {title="Record \(parts.count+1)"}
                } else if !line.hasPrefix(";") {
                    for byte in line.utf8 where byte != 9 && byte != 32 {
                        guard Reader.validLetter(byte) else {throw ReadIssue("Unexpected character in a stored sequence.")}
                        guard total+seq.count<Reader.maxLetters else {throw ReadIssue("Too many letters in this document.")}
                        seq.append(byte)
                    }
                }
            }
            try finish()
        } else if first.hasPrefix("@") {
            kind="FASTQ"
            var i=0
            while i<lines.count {
                guard lines[i].hasPrefix("@"),lines[i].count>1 else {throw ReadIssue("Missing FASTQ record header.")}
                let title=String(lines[i].dropFirst()); i+=1
                var seq=""
                while i<lines.count,!lines[i].hasPrefix("+") {
                    guard lines[i].utf8.allSatisfy(Reader.validLetter) else {throw ReadIssue("Invalid FASTQ sequence field.")}
                    seq+=lines[i]; i+=1
                }
                guard i<lines.count, !seq.isEmpty else {throw ReadIssue("Incomplete FASTQ record.")}
                let confirm=String(lines[i].dropFirst());i+=1
                guard confirm.isEmpty || confirm==title else {throw ReadIssue("FASTQ title mismatch.")}
                var count=0
                while i<lines.count,count<seq.utf8.count {
                    guard lines[i].utf8.allSatisfy({(33...126).contains($0)}) else {throw ReadIssue("Invalid FASTQ character.")}
                    count+=lines[i].utf8.count;i+=1
                }
                guard count==seq.utf8.count else {throw ReadIssue("FASTQ stored field lengths disagree.")}
                try add(TextMember(title:title,sequence:seq,metadata:[["Header",title],["Quality field","\(count) characters stored, not interpreted"]]))
            }
        } else if first.hasPrefix("LOCUS ") || first.hasPrefix("ID   ") {
            let embl=first.hasPrefix("ID   ")
            kind=embl ? "EMBL" : words(first).map{$0.lowercased()}.contains("aa") ? "GenPept" : "GenBank"
            var start=0
            for j in lines.indices where clean(lines[j])=="//" {
                guard j>start else {throw ReadIssue("Empty flat-file record.")}
                try add(try flat(Array(lines[start..<j]),embl:embl))
                start=j+1
            }
            guard start==lines.count else {throw ReadIssue("Missing // record terminator.")}
        } else if first.hasPrefix("CLUSTAL") || first.hasPrefix("# STOCKHOLM ") {
            return try alignment(lines,id:id,name:name,size:data.count)
        } else {throw ReadIssue("Unrecognized document. Expected a SnapGene file or a supported text format.")}
        guard let firstPart=parts.first else {throw ReadIssue("No records found.")}
        var r=Record(id:id,name:name,kind:kind,size:data.count,versions:[])
        r.units=firstPart.units;r.sequence=firstPart.sequence;r.circular=firstPart.circular
        r.features=firstPart.features;r.metadata=firstPart.metadata;r.warnings=firstPart.warnings
        if parts.count>1 {r.members=parts}
        return r
    }

    private struct StoredFeature {
        var kind,location:String
        var fields:[[String]]=[]
        var qualifierOpen=false
        // INSDC doubles embedded quotes. An unescaped quote closes the value
        // and may only occur at the end of a stored qualifier line.
        private func closesQuote(_ value:String) throws -> Bool {
            var i=value.startIndex
            while i<value.endIndex {
                let next=value.index(after:i)
                if value[i]=="\"" {
                    if next==value.endIndex {return true}
                    guard value[next]=="\"" else {throw ReadIssue("Unexpected text after a qualifier closing quote.")}
                    i=value.index(after:next)
                } else {i=next}
            }
            return false
        }
        mutating func continuation(_ value:String) throws {
            if qualifierOpen {
                guard !fields.isEmpty else {throw ReadIssue("Unmatched qualifier continuation.")}
                let last=fields.count-1
                let closed=try closesQuote(value)
                let more=closed ? String(value.dropLast()):value
                fields[last][1]+=(fields[last][0]=="translation" ? "" : " ")+more
                qualifierOpen = !closed
            } else if value.hasPrefix("/") {
                let pair=value.dropFirst().split(separator:"=",maxSplits:1,omittingEmptySubsequences:false)
                let key=String(pair.first ?? "")
                var raw=pair.count==2 ? String(pair[1]):""
                if raw.hasPrefix("\"") {
                    raw.removeFirst()
                    if try closesQuote(raw) {raw.removeLast()} else {qualifierOpen=true}
                }
                guard !key.isEmpty,fields.count<5000 else {throw ReadIssue("Invalid or oversized qualifier list.")}
                fields.append([key,raw])
            } else if fields.isEmpty {location+=value}
            else {throw ReadIssue("Unsupported multiline qualifier.")}
        }
        func render(length:Int) -> (Annotation,Bool) {
            var fieldValues=fields.map{[$0[0],$0[1].replacingOccurrences(of:"\"\"",with:"\"")]}
            let title=["label","gene","product","locus_tag","note"].compactMap {key in
                fieldValues.first{$0[0]==key && !$0[1].isEmpty}?[1]
            }.first ?? kind
            let plain=location.filter{!$0.isWhitespace}
            var v=plain, reverse=false
            if v.hasPrefix("complement(") && v.hasSuffix(")") {reverse=true;v=String(v.dropFirst(11).dropLast())}
            if v.hasPrefix("join(") && v.hasSuffix(")") {v=String(v.dropFirst(5).dropLast())}
            var segments=[Segment](), supported=true
            for entry in v.split(separator:",",omittingEmptySubsequences:false) {
                let parts=String(entry).components(separatedBy:"..")
                guard parts.count<=2, let x=Int(parts[0]),let y=Int(parts.last ?? ""),x>0,x<=y,y<=length,segments.count<2048 else {
                    supported=false;segments.removeAll();break
                }
                segments.append(Segment(start:x,end:y,kind:"standard",color:"",label:""))
            }
            fieldValues.insert(["Location",location],at:0)
            if reverse {segments.reverse()}
            return (Annotation(name:String(title.prefix(512)),kind:kind,direction:supported ? (reverse ? 2:1):0,hidden:false,segments:segments,fields:fieldValues),supported)
        }
    }

    private static func flat(_ lines:[String],embl:Bool) throws -> TextMember {
        let head=lines[0]
        guard head.hasPrefix(embl ? "ID   ":"LOCUS "), words(head).count>=3 else {throw ReadIssue("Unrecognized flat-file header.")}
        let tokens=words(head.lowercased().replacingOccurrences(of:";",with:" ").replacingOccurrences(of:".",with:" "))
        guard let u=tokens.lastIndex(where:{["bp","aa"].contains($0)}), u>0, let declared=Int(tokens[u-1]),declared>0 else {
            throw ReadIssue("Missing length in the flat-file header.")
        }
        let title=words(head)[1].trimmingCharacters(in:CharacterSet(charactersIn:";"))
        var member=TextMember(title:title,sequence:"",units:tokens[u],circular:tokens.contains("circular"),metadata:[["Record",title],["Header",head]])
        var seq=false,features=false
        var raw=[StoredFeature]()
        let allowed:Set<String>=["DEFINITION","ACCESSION","VERSION","KEYWORDS","SOURCE","ORGANISM","COMMENT","AUTHORS","TITLE","JOURNAL","PUBMED","DBLINK","DE","AC","SV","KW","OS","CC","RA","RT","RL"]
        for line in lines.dropFirst() {
            if seq {member.sequence+=try letters(line,numbered:true);continue}
            let tag=clean(String(line.prefix(embl ? 2 : 12)))
            if tag==(embl ? "SQ":"ORIGIN") {seq=true;continue}
            if !embl && tag=="FEATURES" {features=true;continue}
            if (embl && tag=="FT") || (!embl && features) {
                guard line.hasPrefix(embl ? "FT   ":"     ") else {throw ReadIssue("Unsupported field in the feature table.")}
                let key=clean(String(line.dropFirst(5).prefix(16)))
                let content=clean(String(line.dropFirst(21)))
                if !key.isEmpty {
                    guard raw.count<20000,raw.last?.qualifierOpen != true else {throw ReadIssue("Invalid feature table or unclosed qualifier.")}
                    raw.append(StoredFeature(kind:key,location:content))
                } else if !raw.isEmpty {
                    try raw[raw.count-1].continuation(content)
                } else {throw ReadIssue("Orphan feature continuation.")}
                continue
            }
            if allowed.contains(tag) {
                member.metadata.append([tag,clean(String(line.dropFirst(embl ? 5:12)))])
            } else if !embl && tag.isEmpty && member.metadata.count>2 {
                member.metadata[member.metadata.count-1][1]+=" "+clean(line)
            }
        }
        guard seq,member.sequence.utf8.count==declared,raw.last?.qualifierOpen != true else {throw ReadIssue("Missing sequence, inconsistent length or incomplete qualifier.")}
        var unsupported=0
        for feature in raw {
            let (a,valid)=feature.render(length:declared)
            if !valid {unsupported+=1}
            member.features.append(a)
        }
        if unsupported>0 {member.warnings.append("\(unsupported) feature location(s) were kept as text only. Select a feature to see the stored location.")}
        return member
    }

    private static func alignment(_ lines:[String],id:String,name:String,size:Int) throws -> Record {
        let stockholm=lines[0].hasPrefix("# STOCKHOLM ")
        var keys=[String](),buffers=[String:String](),width=0,finished=false,total=0
        for line in lines.dropFirst() {
            if finished {throw ReadIssue("Only one saved alignment per document is supported.")}
            if stockholm && clean(line)=="//" {finished=true;continue}
            if stockholm && line.hasPrefix("#") {continue}
            if !stockholm && line.first?.isWhitespace==true && clean(line).allSatisfy({"*:. ".contains($0)}){continue}
            let w=words(line)
            guard w.count==2 || (!stockholm && w.count==3 && Int(w[2]) != nil), w[1].utf8.allSatisfy(Reader.validLetter) else {
                throw ReadIssue("Malformed stored alignment row.")
            }
            let key=w[0]
            if buffers[key]==nil {keys.append(key)}
            total+=w[1].utf8.count
            guard total<=Reader.maxLetters,keys.count<=2000 else {throw ReadIssue("Stored alignment too large.")}
            buffers[key,default:""]+=w[1]
        }
        guard !keys.isEmpty,!stockholm || finished else {throw ReadIssue("Empty or incomplete alignment.")}
        var r=Record(id:id,name:name,kind:stockholm ? "Stockholm":"Clustal",size:size,versions:[])
        for (i,k) in keys.enumerated() {
            let text=buffers[k] ?? ""
            guard width==0 || text.utf8.count==width else {throw ReadIssue("Unequal stored alignment row widths.")}
            width=text.utf8.count
            r.rows.append(StoredRow(group:0,key:i,title:k,letters:text,same:nil))
        }
        r.metadata=[["Header",lines[0]],["Stored width",String(width)]]
        return r
    }
}
