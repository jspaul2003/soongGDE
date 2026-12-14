import Foundation
import CryptoKit
@main struct Check {
    static func main() {
        do { try check() } catch {
            FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8))
            exit(1)
        }
    }
    static func check() throws {
        for path in CommandLine.arguments.dropFirst() {
            var rec = try Reader.open(URL(fileURLWithPath: path))
            rec.note = SHA256.hash(data: Data(rec.sequence.utf8)).map { String(format: "%02x", $0) }.joined()
            rec.sequence = ""
            print(String(decoding: try JSONEncoder().encode(rec), as: UTF8.self))
        }
    }
}
