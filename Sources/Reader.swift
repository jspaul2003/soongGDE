import Foundation
#if os(Linux)
import FoundationXML
#else
import CryptoKit
import Compression
#endif

struct ReadIssue: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}
struct Segment: Codable {
    let start, end: Int
    let kind, color, label: String
    var custom: Bool?
}
struct Annotation: Codable {
    let name, kind: String
    let direction: Int
    let hidden: Bool
    var segments: [Segment] = []
    var fields: [[String]] = []
    var comment: String?
}
struct Packet: Codable {
    let code, offset, size: Int
    let label: String
}
struct StoredRow: Codable {
    let group, key: Int
    let title, letters: String
    let same: Bool?
}
struct ArchivedNode: Codable {
    let key, title: String
    let parent: Int?
}
struct LaneEntry: Codable {
    let number, role, source, label: String
}
struct Primer: Codable {
    let name, sequence, link: String
    // Preserve the literal XML value for the read-only directory and its index.
    // Avoid duplicating identical text in the message to the viewer.
    var archivedText: String?
    var segments: [Segment] = []
    var fields: [[String]] = []
}
struct StoredTrace: Codable {
    // Keep the packed sample block for the WebKit bridge. The trace view
    // expands it only when displayed. No comments or private bytes are used.
    let width: Int
    let samples: Data
    enum ABIFSignal: String, Codable { case raw, analyzed }
    var abif: ABIFSignal?
    var peaks: [Int] = []
    var calls = ""
}
struct Record: Codable {
    var members: [TextMember] = []
    var units: String?
    var history: [ArchivedNode] = []
    var lanes: [LaneEntry] = []
    var references: [[String:String]] = []
    var sections: [[String]] = []
    var primers: [Primer] = []
    var trace: StoredTrace?
    var rows: [StoredRow] = []
    let id, name, kind: String
    let size: Int
    let versions: [Int]
    var flags: Int?
    var sequence = ""
    var circular = false
    var structure: String?
    var recordTitle: String?
    var recordDescription: String?
    var recordAlphabet: String?
    var features: [Annotation] = []
    var metadata: [[String]] = []
    var packets: [Packet] = []
    var warnings: [String] = []

    // A multi-record text file already includes the first member. Avoid
    // serializing a second copy of its letters and annotations for WebKit.
    var displayRecord: Record {
        guard !members.isEmpty else { return self }
        var result = self
        result.sequence = ""
        result.features = []
        result.metadata = []
        result.warnings = []
        return result
    }
    var note = ""
}

// Only recognized XML packet types reach this delegate. Treat markup
// stored inside descriptions and qualifier attributes as untrusted plain text.
private final class XMLReader: NSObject, XMLParserDelegate {
    let root: String
    let length: Int
    let circular: Bool
    var features: [Annotation] = []
    var metadata: [[String]] = []
    var references: [[String:String]] = []
    var primers: [Primer] = []
    var history: [ArchivedNode] = []
    var lanes: [LaneEntry] = []
    var titles: [String:String] = [:]
    private var ancestors: [Int] = []
    private var stack: [String] = []
    private var value = "", qualifier = ""
    private var failure: String?
    private var count = 0
    private var hasRoot = false
    init(_ root: String, _ length: Int, _ circular: Bool) {
        self.root = root
        self.length = length
        self.circular = circular
    }
    func parse(_ data: Data) throws {
        guard data.count <= 16*1024*1024, !data.contains(0),
              let text = String(data: data, encoding: .utf8),
              !text.contains("<!DOCTYPE"), !text.contains("<!ENTITY") else {
            throw ReadIssue("Unsupported XML encoding, size, or declaration.")
        }
        let parser = XMLParser(data: data)
        parser.delegate = self
        parser.shouldResolveExternalEntities = false
        parser.externalEntityResolvingPolicy = .never
        guard parser.parse(), failure == nil, hasRoot, stack.isEmpty else {
            throw ReadIssue(failure ?? "Malformed \(root) XML.")
        }
    }
    private func stop(_ parser: XMLParser, _ message: String) {
        failure = message
        parser.abortParsing()
    }
    func parser(_ parser: XMLParser, didStartElement tag: String, namespaceURI: String?,
                qualifiedName: String?, attributes a: [String: String] = [:]) {
        count += 1
        guard count <= 150000, stack.count < 32 else { return stop(parser, "XML exceeds the supported complexity.") }
        if stack.isEmpty {
            guard tag == root, !hasRoot else { return stop(parser, "Unexpected XML root.") }
            hasRoot = true
        }
        let parent = stack.last
        stack.append(tag)
        if root == "HistoryTree" {
            if tag == "Node" {
                guard history.count < 10000 else { return stop(parser, "History exceeds supported size.") }
                history.append(ArchivedNode(key:a["ID"] ?? "", title:String((a["name"] ?? "Unnamed record").prefix(1024)), parent:ancestors.last))
                ancestors.append(history.count-1)
            }
            return
        }
        if root == "GelSummary" {
            if tag == "InputFile", let id=a["segId"], let title=a["name"] {
                guard titles[id] == nil else {return stop(parser,"Duplicate saved input identifier.")}
                titles[id]=String(title.prefix(512))
            }
            if parent == "Lanes", tag.hasSuffix("Lane") {
                guard lanes.count<2000 else {return stop(parser,"Too many saved lanes.")}
                let role=tag=="LadderLane" ? "Reference" : tag=="TemplateLane" ? "Document" : "Other"
                lanes.append(LaneEntry(number:a["number"] ?? "?",role:role,source:a["segId"] ?? "",label:""))
            }
            return
        }
        if root == "Primers" {
            if tag == "Primer", parent == root {
                guard primers.count < 10000 else { return stop(parser,"Too many saved primers.") }
                let text = a["sequence"] ?? ""
                let letters = text.uppercased().filter { !$0.isWhitespace }
                // Invalid or oversized saved values remain visible as archived text,
                // but must not become truncated/changed primers for Lab calculations.
                let usable = letters.count<=1000 && letters.allSatisfy { "ACGTURYKMBVHDSWN".contains($0) }
                let normalized = usable ? letters : ""
                primers.append(Primer(name: a["name"].flatMap { $0.isEmpty ? nil : $0 } ?? "Untitled primer",
                                      sequence: normalized, link: a["link"] ?? "",
                                      archivedText: text == normalized ? nil : text))
            } else if tag == "Segment", parent == "Primer", !primers.isEmpty {
                let parts=(a["range"] ?? "").split(separator: ",")
                guard parts.allSatisfy({ piece in
                    let bounds=piece.split(separator: "-", omittingEmptySubsequences: false)
                    return bounds.count==2 && bounds.compactMap({Int($0)}).count==2 &&
                        bounds.compactMap({Int($0)}).allSatisfy({$0>0 && $0<=length})
                }) else { return stop(parser,"A primer binding site falls outside the sequence.") }
                for piece in parts {
                    guard primers[primers.count-1].segments.count<2048 else {return stop(parser,"Too many segments in a saved primer.")}
                    let bounds=piece.split(separator: "-", omittingEmptySubsequences: false).compactMap { Int($0) }
                    let x=bounds[0],y=bounds[1]
                    guard x<=y||circular else { return stop(parser,"A primer binding segment is out of order on a linear sequence.") }
                    primers[primers.count-1].segments.append(Segment(start:x,end:y,kind:a["type"] ?? "primer_bind",color:a["color"] ?? "",label:a["name"] ?? ""))
                }
            } else if tag == "Q", parent == "Primer", !primers.isEmpty {
                qualifier = a["name"] ?? "Field"
            } else if tag == "V", parent == "Q", !primers.isEmpty {
                if let v=a["text"] ?? a["int"] ?? a["predef"] {
                    primers[primers.count-1].fields.append([qualifier,v])
                }
            }
            return
        }
        if root == "Notes" {
            if tag=="Reference", parent=="References" {
                guard references.count<2000 else {return stop(parser,"Too many references.")}
                let keys=["title","authors","journalName","date","pubMedID","doi","pages","volume","issue","type"]
                references.append(a.filter { keys.contains($0.key) })
            }
            if parent == root { value = "" }
            return
        }
        if tag == "Feature", parent == "Features" {
            guard features.count < 20000 else { return stop(parser, "Too many annotations.") }
            features.append(Annotation(name: a["name"].flatMap { $0.isEmpty ? nil : $0 } ?? "Untitled",
                                       kind: a["type"] ?? "feature", direction: Int(a["directionality"] ?? "") ?? 0,
                                       hidden: a["visible"] == "0"))
        } else if tag == "Segment", parent == "Feature", !features.isEmpty {
            guard features[features.count-1].segments.count<2048 else {return stop(parser,"Too many segments in an annotation.")}
            let parts = (a["range"] ?? "").split(separator: "-", omittingEmptySubsequences: false)
            guard parts.count == 2, let x = Int(parts[0]), let y = Int(parts[1]),
                  x > 0, y > 0, x <= length, y <= length, x <= y || circular else {
                return stop(parser, "An annotation falls outside the sequence.")
            }
            features[features.count-1].segments.append(Segment(start: x, end: y, kind: a["type"] ?? "standard",
                                                               color: a["color"] ?? "", label: a["name"] ?? ""))
        } else if tag == "Q", parent == "Feature" {
            qualifier = a["name"] ?? "Field"
        } else if tag == "V", parent == "Q", !features.isEmpty {
            if let v = a["text"] ?? a["int"] ?? a["predef"] {
                features[features.count-1].fields.append([qualifier, v])
            }
        }
    }
    func parser(_ parser: XMLParser, foundCharacters text: String) {
        if root == "Notes", stack.count >= 2 { value += text }
    }
    func parser(_ parser: XMLParser, foundCDATA data: Data) {
        if root == "Notes", stack.count >= 2 { value += String(decoding: data, as: UTF8.self) }
    }
    func parser(_ parser: XMLParser, didEndElement tag: String, namespaceURI: String?, qualifiedName: String?) {
        if root=="HistoryTree", tag=="Node", !ancestors.isEmpty { ancestors.removeLast() }
        if stack.count == 2, root == "Notes" {
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { metadata.append([tag, trimmed]) }
        }
        if !stack.isEmpty { stack.removeLast() }
    }
}

enum Reader {
    static let maxFile = 64 * 1024 * 1024
    static let maxLetters = 8 * 1024 * 1024
    static let kinds = [1: "DNA", 2: "Protein", 3: "DNA alignment", 4: "Protein alignment", 7: "RNA", 8: "Gel"]
    static let sequencePackets = [1: 0, 2: 21, 7: 32]
    static let labels = [0:"DNA sequence", 5:"Primers", 6:"Notes", 7:"History", 8:"Additional properties",
                         9:"File header", 10:"Features", 14:"Custom enzyme sets", 17:"Alignable sequences",
                         16:"Embedded record", 20:"Strand colors", 21:"Protein sequence", 23:"Embedded document", 24:"Alignment metadata", 25:"Saved rows", 33:"Gel summary", 28:"Enzyme visibility", 32:"RNA sequence"]
    static func digest(_ bytes: Data) -> String {
        #if os(Linux)
        var result = [UInt8](repeating: 0, count: 32)
        bytes.withUnsafeBytes { soong_sha256($0.bindMemory(to: UInt8.self).baseAddress, bytes.count, &result) }
        #else
        let result = SHA256.hash(data: bytes)
        #endif
        return result.map { String(format: "%02x", $0) }.joined()
    }
    static func open(_ url: URL) throws -> Record {
        let info = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard info.isRegularFile == true, let size = info.fileSize, size <= maxFile else {
            throw ReadIssue("Choose a regular file up to 64 MiB.")
        }
        return try read(Data(contentsOf: url), name: url.lastPathComponent)
    }
    static func read(_ bytes: Data, name: String) throws -> Record {
        guard bytes.count <= maxFile, !bytes.isEmpty else { throw ReadIssue("Empty file or file larger than 64 MiB.") }
        let id = digest(bytes)
        if bytes.first == 123 { return try TextDocuments.snapshot(bytes, name:name, id:id) }
        if bytes.starts(with:"ABIF".utf8) { return try abif([UInt8](bytes),name,id) }
        if bytes.starts(with:".scf".utf8) || bytes.starts(with:[174,90,84,82,13,10,26,10]) {
            return try traceDirectory([UInt8](bytes),name,id)
        }
        if bytes.first != 9 { return try TextDocuments.read(bytes,name:name,id:id) }
        let b = [UInt8](bytes)
        func u16(_ i: Int) -> Int { Int(b[i])*256 + Int(b[i+1]) }
        guard b.count >= 19, b[0] == 9, u16(1) == 0, u16(3) == 14, b[5..<13].elementsEqual("SnapGene".utf8) else {
            throw ReadIssue("Missing SnapGene header. Choose a supported SnapGene or text file.")
        }
        let type = u16(13)
        let seqCode = sequencePackets[type]
        var r = Record(id: id, name: name, kind: kinds[type] ?? "Document \(type)", size: b.count, versions: [type, u16(15), u16(17)])
        var i = 0
        var xml = [Int: Range<Int>]()
        while i < b.count {
            guard b.count-i >= 5, r.packets.count < 50000 else { throw ReadIssue("Incomplete packet or too many packets at offset \(i).") }
            let k = Int(b[i]), n = u16(i+1)*65536 + u16(i+3), start = i+5
            guard n <= b.count-start else { throw ReadIssue("Truncated packet at byte \(i).") }
            let range = start..<(start+n)
            guard i == 0 || k != 9 else { throw ReadIssue("Duplicate file header.") }
            r.packets.append(Packet(code: k, offset: i, size: n, label: labels[k] ?? "Uninterpreted"))
            if k == seqCode {
                guard n > 1, n-1 <= maxLetters, r.flags == nil else {
                    throw ReadIssue("Expected one nonempty sequence of up to \(maxLetters) letters.")
                }
                let letters = b[(start+1)..<(start+n)]
                guard letters.allSatisfy(validLetter) else { throw ReadIssue("Unsupported characters in the sequence packet.") }
                r.flags = Int(b[start])
                r.circular = type == 1 && b[start] & 1 != 0
                r.sequence = String(decoding: letters, as: UTF8.self)
            } else if ([5,6,7,10].contains(k) && seqCode != nil) || (k==33 && type==8) {
                guard xml[k] == nil else { throw ReadIssue("Duplicate metadata or feature packet.") }
                xml[k] = range
            }
            i = start+n
        }
        if let range=xml[33] {
            let parser=XMLReader("GelSummary",0,false)
            do {
                try parser.parse(bytes.subdata(in:range))
                r.lanes=parser.lanes.map { lane in
                    LaneEntry(number:lane.number,role:lane.role,source:lane.source,label:parser.titles[lane.source] ?? "")
                }
                if r.lanes.contains(where: { !$0.source.isEmpty && parser.titles[$0.source] == nil }) {
                    r.warnings.append("Some lane labels could not be resolved.")
                }
            } catch { r.warnings.append("Lane directory omitted. "+error.localizedDescription) }
        }
        guard seqCode != nil else {
            do { try nested(b,type,&r) }
            catch { r.warnings.append("Container only. "+error.localizedDescription) }
            return r
        }
        guard r.flags != nil else { throw ReadIssue("Missing \(r.kind) sequence packet.") }
        if type == 7 && r.sequence.lowercased().contains("t") {
            r.warnings.append("RNA letters are shown as stored, including T.")
        }
        if let range=xml[7] {
            do {
                let parser=XMLReader("HistoryTree",0,false)
                try parser.parse(try historyData(bytes.subdata(in:range)))
                r.history=parser.history
            } catch { r.warnings.append("History omitted. "+error.localizedDescription) }
        }
        for k in [5, 6, 10] {
            guard let range = xml[k] else { continue }
            let parser = XMLReader(k == 6 ? "Notes" : k == 5 ? "Primers" : "Features", r.sequence.utf8.count, r.circular)
            do {
                try parser.parse(bytes.subdata(in: range))
                if k == 5 {
                    r.primers = parser.primers
                    if r.primers.contains(where: { $0.archivedText != nil }) {
                        r.warnings.append("Some saved values differ from their normalized copies. Records and its JSON index preserve the original text; invalid or oversized primers are unavailable for calculations.")
                    }
                }
                else if k == 6 { r.metadata = parser.metadata; r.references = parser.references }
                else { r.features = parser.features }
            } catch {
                r.warnings.append("\(parser.root) omitted. \(error.localizedDescription)")
            }
        }
        return r
    }
    private static func historyData(_ data: Data) throws -> Data {
        guard data.starts(with:[253,55,122,88,90,0]) else {return data}
        let cap=8*1024*1024
        var output=[UInt8](repeating:0,count:cap+1)
        let n=data.withUnsafeBytes { src in
            #if os(Linux)
            soong_unxz(src.bindMemory(to: UInt8.self).baseAddress!, data.count, &output, cap+1)
            #else
            compression_decode_buffer(&output,cap+1,src.bindMemory(to:UInt8.self).baseAddress!,data.count,nil,COMPRESSION_LZMA)
            #endif
        }
        guard n>0, n<=cap else { throw ReadIssue("Invalid or oversized XZ history.") }
        return Data(output.prefix(n))
    }

    // ABIF specification, pp. 7–14 and tables 1, 3, 5, 7, 9 and 10.
    // https://archive.gfjc.fiu.edu/workshops/resources/articles/ABIF_File_Format.pdf
    private static func abif(_ b: [UInt8], _ name: String, _ id: String) throws -> Record {
        func short(_ i: Int) -> Int { Int(b[i])*256+Int(b[i+1]) }
        func word(_ i: Int) -> Int { short(i)*65536+short(i+2) }
        guard b.count>=128, short(4)/100==1 else { throw ReadIssue("Unsupported or truncated ABIF header.") }
        let count=word(18), start=word(26), end=start+count*28
        guard (1...10000).contains(count), start>=128, end<=b.count else { throw ReadIssue("Invalid ABIF directory.") }
        var r=Record(id:id,name:name,kind:"ABIF archive",size:b.count,versions:[])
        r.metadata=[["Version",String(format:"1.%02d",short(4)%100)]]
        r.sections=[["Tag directory",String(start),String(count*28)]]
        struct Tag {
            let type, width, count: Int
            let bytes: Range<Int>
            func matches(_ code: Int, _ size: Int) -> Bool {
                type==code && width==size && count>0 && bytes.count==count*size
            }
        }
        let allowed:Set<String>=["FWO_1","DATA1","DATA2","DATA3","DATA4","DATA9","DATA10","DATA11","DATA12",
                                 "PBAS1","PBAS2","PLOC1","PLOC2"]
        var tags=[String:Tag](), payloads=[Range<Int>]()
        for i in stride(from:start,to:end,by:28) {
            let size=word(i+16), at=size<=4 ? i+20 : word(i+20)
            let bytes=at..<(at+size)
            guard at>=128, bytes.upperBound<=b.count else { throw ReadIssue("Invalid ABIF data offset.") }
            if size>4 {
                guard !bytes.overlaps(start..<end) else { throw ReadIssue("ABIF data overlaps the directory.") }
                payloads.append(bytes)
            }
            let key=String(decoding:b[i..<(i+4)],as:UTF8.self)+String(word(i+4))
            guard allowed.contains(key) else { continue }
            guard tags[key]==nil else { throw ReadIssue("Duplicate ABIF trace tag.") }
            tags[key]=Tag(type:short(i+8),width:short(i+10),count:word(i+12),bytes:bytes)
            r.sections.append([key,String(at),String(size)])
        }
        // A trace block must not alias a different tag, e.g. a private comment.
        for tag in tags.values where tag.bytes.count>4 {
            guard payloads.filter({$0.overlaps(tag.bytes)}).count==1 else { throw ReadIssue("Overlapping ABIF trace data.") }
        }
        guard let order=tags["FWO_1"], order.matches(2,1), order.count==4,
              b[order.bytes].sorted()==Array("ACGT".utf8) else {
            r.warnings.append("Missing or invalid ABIF channel order. Only the trace directory is available.")
            return r
        }
        let raw=(9...12).allSatisfy { tags["DATA\($0)"]==nil }
        let first=raw ? 1 : 9
        let channels=(first..<(first+4)).compactMap { tags["DATA\($0)"] }
        guard let samples=channels.first?.count, channels.count==4,
              channels.allSatisfy({$0.matches(4,2) && $0.count==samples}) else {
            r.warnings.append("Missing or inconsistent ABIF channels. Only the trace directory is available.")
            return r
        }
        r.metadata += [["Samples",String(samples)],["Signal source",raw ? "Raw (DATA1–4)" : "Analyzed (DATA9–12)"]]
        guard samples<=131072 else {
            r.warnings.append("Over 131,072 samples per channel. Only the ABIF trace directory is available.")
            return r
        }
        // Reorder the four signed big-endian channels according to FWO_1.
        var block=Data(capacity:samples*8)
        for i in order.bytes.sorted(by:{b[$0]<b[$1]}) {
            block.append(contentsOf:b[channels[i-order.bytes.lowerBound].bytes])
        }
        r.trace=StoredTrace(width:2,samples:block,abif:raw ? .raw : .analyzed)
        // Call positions belong to analyzed signals. Never overlay them on raw scans.
        guard !raw, tags.keys.contains(where:{$0.hasPrefix("PBAS") || $0.hasPrefix("PLOC")}) else {return r}
        let set=tags["PBAS2"] != nil && tags["PLOC2"] != nil ? 2 : 1
        guard let labels=tags["PBAS\(set)"], let positions=tags["PLOC\(set)"],
              labels.matches(2,1), positions.matches(4,2), labels.count==positions.count, labels.count<=16384,
              b[labels.bytes].allSatisfy({(33...126).contains($0)}) else {
            r.warnings.append("Incomplete, invalid or oversized ABIF call records. Showing signals without labels.")
            return r
        }
        let peaks=stride(from:positions.bytes.lowerBound,to:positions.bytes.upperBound,by:2).map(short)
        guard peaks.allSatisfy({$0<32768 && $0<samples}) else {
            r.warnings.append("Invalid ABIF peak index. Showing signals without labels.")
            return r
        }
        r.trace?.peaks=peaks
        r.trace?.calls=String(decoding:b[labels.bytes],as:UTF8.self)
        r.metadata += [["Stored calls",String(labels.count)],["Call source",set==2 ? "Original (PBAS2 / PLOC2)" : "Edited (PBAS1 / PLOC1)"]]
        return r
    }

    // Validate all sections before exposing any SCF sample bytes to the viewer.
    private static func traceDirectory(_ b: [UInt8], _ name: String, _ id: String) throws -> Record {
        func word(_ off: Int)->Int {
            Int(b[off])<<24 | Int(b[off+1])<<16 | Int(b[off+2])<<8 | Int(b[off+3])
        }
        let scf=b.first==46
        var r=Record(id:id,name:name,kind:scf ? "SCF archive" : "ZTR archive",size:b.count,versions:[])
        guard b.count >= (scf ? 128:10) else {throw ReadIssue("Truncated trace header.")}
        if scf {
            let version=String(decoding:b[36..<40],as:UTF8.self)
            let width=word(40)
            guard version=="3.00", width==1 || width==2 else {throw ReadIssue("Unsupported SCF header.")}
            let count=word(4), samples=word(8), calls=word(12), bases=word(24)
            let size=count*4*width
            r.metadata=[["Version",version],["Samples",String(count)],["Stored calls",String(calls)]]
            let ranges=[("Samples",samples,size),("Base records",bases,calls*12),
                        ("Comments",word(32),word(28)),("Private data",word(52),word(48))]
            var last=128
            for (title,start,size) in ranges.sorted(by:{$0.1<$1.1}) where size>0 {
                guard start>=last, start+size<=b.count else {throw ReadIssue("Invalid SCF section boundary.")}
                r.sections.append([title,String(start),String(size)])
                last=start+size
            }
            if count>131072 {
                r.warnings.append("Over 131,072 samples per channel. Only the SCF directory is available.")
            } else if count>0 {
                var trace=StoredTrace(width:width,samples:Data(b[samples..<(samples+size)]))
                if calls>16384 {
                    r.warnings.append("Over 16,384 stored calls. Showing signals without labels.")
                } else if calls>0 {
                    // SCF 3.00 stores peak indices first, followed by four
                    // one-byte arrays of estimates, then the recorded labels.
                    // https://staden.sourceforge.net/manual/formats_unix_8.html
                    let peaks=(0..<calls).map { word(bases+4*$0) }
                    let labels=b[(bases+8*calls)..<(bases+9*calls)]
                    if peaks.allSatisfy({$0<count}) && labels.allSatisfy({(33...126).contains($0)}) {
                        trace.peaks=peaks
                        trace.calls=String(decoding:labels,as:UTF8.self)
                    } else {
                        r.warnings.append("Invalid SCF peak index or call label. Showing signals without labels.")
                    }
                }
                r.trace=trace
            }
        } else {
            r.metadata=[["Version","\(b[8]).\(b[9])"]]
            var offset=10
            while offset < b.count {
                guard b.count-offset>=12,r.sections.count<10000 else {throw ReadIssue("Invalid ZTR chunk header.")}
                let tag=b[offset..<(offset+4)]
                let sizeAt=offset+8+word(offset+4)
                guard sizeAt+4<=b.count,tag.allSatisfy({$0>=32 && $0<127}) else {throw ReadIssue("Invalid ZTR metadata.")}
                let size=word(sizeAt)
                guard sizeAt+4+size<=b.count else {throw ReadIssue("Truncated ZTR chunk.")}
                r.sections.append([String(decoding:tag,as:UTF8.self),String(sizeAt+4),String(size)])
                offset=sizeAt+4+size
            }
        }
        guard !r.sections.isEmpty else {throw ReadIssue("Empty trace archive.")}
        return r
    }
    // An alignment stores a source block and a second copy of its existing
    // display rows. Import the stored rows unchanged. Comparisons stay in the UI.
    private static func nested(_ bytes: [UInt8], _ type: Int, _ r: inout Record) throws {
        func word(_ i: Int) -> Int {
            Int(bytes[i])<<24 | Int(bytes[i+1])<<16 | Int(bytes[i+2])<<8 | Int(bytes[i+3])
        }
        func children(_ p: Packet) throws -> [Packet] {
            guard p.size >= 4 else { throw ReadIssue("Missing nested identifier.") }
            let end = p.offset+5+p.size
            var i = p.offset+9, list=[Packet]()
            while i < end {
                guard end-i >= 5, list.count < 10000 else { throw ReadIssue("Incomplete nested directory.") }
                let k=Int(bytes[i]), n=word(i+1)
                guard n <= end-i-5 else { throw ReadIssue("Truncated nested block.") }
                list.append(Packet(code:k, offset:i, size:n, label:labels[k] ?? "Uninterpreted"))
                i += n+5
            }
            return list
        }
        func row(_ packet: Packet) throws -> (Int,String) {
            let blocks = try children(packet)
            guard let data = blocks.first(where: { $0.code == (type==3 ? 0 : 21) }), data.size>1 else {
                throw ReadIssue("No readable display row.")
            }
            let seq=bytes[(data.offset+6)..<(data.offset+5+data.size)]
            guard seq.allSatisfy(validLetter) else { throw ReadIssue("Unsupported letters in a stored row.") }
            return (word(packet.offset+5),String(decoding:seq,as:UTF8.self))
        }
        if type==8 {
            for p in r.packets where p.code==23 {
                let list = try children(p)
                guard list.first?.code==9 else { throw ReadIssue("Unknown embedded gel record.") }
                r.metadata.append(["Embedded ID \(word(p.offset+5))","\(list.count) blocks · types "+list.map{String($0.code)}.joined(separator:", ")])
            }
            if r.lanes.isEmpty { r.warnings.append("No readable saved lane directory. Only container metadata is available.") }
            return
        }
        guard type==3 || type==4 else { throw ReadIssue("Unknown document family.") }
        var titles=[Int:String](), originals=[Int:String]()
        if let p = r.packets.first(where: {$0.code==24}), p.size<4*1024*1024 {
            let body=Data(bytes[(p.offset+5)..<(p.offset+5+p.size)])
            if let object=try? JSONSerialization.jsonObject(with:body) as? [String:Any],
               let items=object["sequences"] as? [[String:Any]] {
                for item in items {
                    if let id=item["ID"] as? Int, let title=item["name"] as? String { titles[id]=String(title.prefix(200)) }
                }
            }
        }
        for p in r.packets where p.code==16 {
            let (key,raw)=try row(p)
            originals[key]=raw
        }
        var out=[StoredRow](), total=0
        for p in r.packets where p.code==25 {
            let parts=try children(p)
            var width=0
            for item in parts where item.code==16 {
                let (key,text)=try row(item)
                total += text.utf8.count
                guard total<=maxLetters, out.count<2000 else { throw ReadIssue("Stored alignment too large to display.") }
                guard width==0 || width==text.utf8.count else { throw ReadIssue("Unequal row widths in stored group.") }
                width=text.utf8.count
                let check = originals[key].map { $0==text.filter { $0 != "-" && $0 != "." } }
                out.append(StoredRow(group:word(p.offset+5), key:key, title:titles[key] ?? "Row \(key)", letters:text, same:check))
            }
        }
        guard !out.isEmpty else { throw ReadIssue("No saved rows available.") }
        r.rows = out
        if out.contains(where:{$0.same==false}) {
            r.warnings.append("A saved row differs from its source after removing gaps. Stored text is shown unchanged.")
        }
    }
    static func validLetter(_ c: UInt8) -> Bool {
        (65...90).contains(c) || (97...122).contains(c) || [42, 45, 46, 63].contains(c)
    }
}
