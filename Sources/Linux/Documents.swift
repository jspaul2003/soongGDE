import Foundation

// The desktop host owns file selection. Only the host can pass a path here.
// Use stdin for requests so paths and collection contents stay out of argv.
@main struct Documents {
    struct Request: Decodable {
        let action: String
        let directory, path, hash, name, id: String?
        let keys: [String]?
        let paths: [String:String]?
    }

    static func main() {
        do {
            let input = FileHandle.standardInput.readDataToEndOfFile()
            let request = try JSONDecoder().decode(Request.self, from: input)
            let output = try execute(request)
            FileHandle.standardOutput.write(output)
        } catch {
            FileHandle.standardError.write(Data(error.localizedDescription.utf8))
            exit(1)
        }
    }

    static func execute(_ request: Request) throws -> Data {
        let encoder = JSONEncoder()
        if request.action == "read", let path = request.path {
            let record: Record
            if let hash = request.hash {
                record = try Shelf.checked(Shelf.Item(hash: hash, path: path))
            } else {
                record = try Reader.open(URL(fileURLWithPath: path))
            }
            return try encoder.encode(record.displayRecord)
        }
        guard let directory = request.directory else { throw ReadIssue("Missing library path.") }
        let shelf = Shelf(directory: URL(fileURLWithPath: directory, isDirectory: true))
        switch request.action {
        case "add":
            let paths = (request.paths ?? [:]).mapValues { URL(fileURLWithPath: $0) }
            try shelf.add(request.name ?? "", request.keys ?? [], paths: paths)
        case "remove": try shelf.remove(request.id ?? "")
        case "files": return try encoder.encode(shelf.files(request.id ?? ""))
        case "list": break
        default: throw ReadIssue("Unknown library action.")
        }
        return try JSONSerialization.data(withJSONObject: shelf.summary())
    }
}
