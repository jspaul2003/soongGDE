import Foundation
@main struct Check {
    static func rejected(_ action:() throws -> Void) {
        do {try action();fatalError("expected rejection")} catch {}
    }
    static func main() throws {
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        defer {try? FileManager.default.removeItem(at:dir)}
        let shelf=Shelf(directory:dir)
        let file=dir.appendingPathComponent("Original.fa")
        let bytes=Data(">Fixture\nNNNN\n".utf8)
        try bytes.write(to:file)
        let id=try Reader.open(file).id
        let group=try shelf.add("  Demo  ",[id],paths:[id:file])
        precondition(group.name=="Demo")
        let after=Shelf(directory:dir)
        let item=try after.files(group.id)[0]
        let doc=try Shelf.checked(item)
        precondition(doc.id==id && doc.name=="Original.fa")
        rejected{try shelf.add("demo",[id],paths:[id:file])}
        rejected{try shelf.add("",[id],paths:[id:file])}
        rejected{try shelf.add("Empty",[],paths:[:])}
        rejected{try shelf.add("Missing",[id],paths:[:])}
        rejected{try shelf.add("Dup",[id,id],paths:[id:file])}
        try Data(">Changed\nNNN\n".utf8).write(to:file)
        rejected{_ = try Shelf.checked(item)}
        try FileManager.default.moveItem(at:file,to:dir.appendingPathComponent("Moved.fa"))
        rejected{_ = try Shelf.checked(item)}
        try bytes.write(to:file)
        try shelf.remove(group.id)
        let summary=try shelf.summary(),saved=try Data(contentsOf:file)
        precondition(summary.isEmpty && saved==bytes)
        rejected{_ = try after.files(group.id)}
        print("Collection tests passed for saving, reopening, duplicates, blank names, changed files, missing files, removal and original preservation.")
    }
}
