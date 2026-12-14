import Foundation

// Personal notes are separate from source documents. Read a bounded amount so
// a damaged or externally enlarged note cannot prevent opening the source.
enum PersonalNotes {
    static let limit = 400000
    static let warning = "The saved personal note could not be loaded (unreadable, invalid UTF-8, or over 400,000 bytes). Its file was left unchanged."

    struct InvalidNote: Error {}

    static func load(_ url: URL) throws -> String? {
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        let values = try url.resourceValues(forKeys: [.isRegularFileKey])
        guard values.isRegularFile == true else { throw InvalidNote() }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        let data = try handle.read(upToCount: limit + 1) ?? Data()
        guard data.count <= limit, let text = String(data: data, encoding: .utf8) else {
            throw InvalidNote()
        }
        return text
    }
}
