import Foundation

// Collections contain only paths and hashes for documents the user chose.
struct Shelf {
    struct Item: Codable { let hash, path: String }
    struct Group: Codable { let id, name: String; let items: [Item] }
    let directory: URL
    private var index: URL { directory.appendingPathComponent("Collections.json") }
    func all() throws -> [Group] {
        if !FileManager.default.fileExists(atPath:index.path){return []}
        let data=try Data(contentsOf:index)
        guard data.count<=8*1024*1024 else { throw ReadIssue("Collection index too large.") }
        return try JSONDecoder().decode([Group].self,from:data)
    }
    func summary() throws -> [[String:Any]] {
        try all().map { ["id":$0.id,"name":$0.name,"count":$0.items.count] }
    }
    private func store(_ entries: [Group]) throws {
        let data=try JSONEncoder().encode(entries)
        guard data.count<=8*1024*1024 else { throw ReadIssue("Collection index too large.") }
        try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true)
        try data.write(to:index,options:.atomic)
    }
    @discardableResult func add(_ name: String, _ keys: [String], paths: [String:URL]) throws -> Group {
        let title=name.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !title.isEmpty, title.count<=90 else {throw ReadIssue("Enter a collection name up to 90 characters.")}
        guard !keys.isEmpty, keys.count<=50, Set(keys).count==keys.count else {throw ReadIssue("Select 1–50 documents.")}
        var entries=try all()
        guard !entries.contains(where:{$0.name.localizedCaseInsensitiveCompare(title) == .orderedSame}) else {
            throw ReadIssue("That collection name is already in use.")
        }
        let items=try keys.map { k -> Item in
            guard let url=paths[k],url.isFileURL else {throw ReadIssue("A selected file is no longer open.")}
            return Item(hash:k,path:url.path)
        }
        let group=Group(id:UUID().uuidString,name:title,items:items)
        entries.insert(group,at:0)
        try store(entries)
        return group
    }
    func remove(_ id: String) throws {
        let list=try all()
        guard list.contains(where:{$0.id==id}) else {throw ReadIssue("Unknown collection.")}
        try store(list.filter{$0.id != id})
    }
    func files(_ id: String) throws -> [Item] {
        guard let items=try all().first(where:{$0.id==id})?.items, !items.isEmpty,items.count<=50 else {
            throw ReadIssue("Missing or invalid collection.")
        }
        return items
    }
    static func checked(_ item: Item) throws -> Record {
        let doc=try Reader.open(URL(fileURLWithPath:item.path))
        guard doc.id==item.hash else {throw ReadIssue("Contents changed since this collection was saved. Open the file directly to review it.")}
        return doc
    }
}
