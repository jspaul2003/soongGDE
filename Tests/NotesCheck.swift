import Foundation

@main struct NotesCheck {
    static func main() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let note = directory.appendingPathComponent("note.txt")
        let missing = try PersonalNotes.load(note)
        precondition(missing == nil)
        for text in ["", "\nNote <draft> & details", String(repeating: "é", count: 200000)] {
            try Data(text.utf8).write(to: note)
            let loaded = try PersonalNotes.load(note)
            precondition(loaded == text)
        }
        for data in [Data([0xff, 0xfe]), Data(repeating: 65, count: PersonalNotes.limit + 1)] {
            try data.write(to: note)
            do { _ = try PersonalNotes.load(note); fatalError("Expected invalid-note rejection") }
            catch is PersonalNotes.InvalidNote {}
            let remaining = try Data(contentsOf: note)
            precondition(remaining == data)
        }
        do { _ = try PersonalNotes.load(directory); fatalError("Expected directory rejection") }
        catch is PersonalNotes.InvalidNote {}
        print("Personal note bounds, UTF-8, missing files and preservation checks passed")
    }
}
