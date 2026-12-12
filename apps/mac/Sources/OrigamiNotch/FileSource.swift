import Foundation
import PDFKit

/// Only the filename and reviewable text leave the file reader. No paths or bookmarks.
struct FileSource: Sendable {
    static let label = "Imported file"
    static let extensions = ["pdf", "txt", "md", "markdown", "csv", "tsv"]
    let name: String
    let lines: [String]
    let table: String?

    enum Problem: LocalizedError {
        case unsupported, tooLarge, locked, noText, invalidTable, tooLong, imagePage(Int)
        var errorDescription: String? {
            switch self {
            case .unsupported: return "Choose a PDF, UTF-8 text, Markdown, CSV or TSV file."
            case .tooLarge: return "Choose a smaller file. PDFs can be up to 20 MB and other files up to 1 MB."
            case .locked: return "This PDF is locked or restricts copying. Choose a readable copy."
            case .noText: return "No readable text. Try Capture on the part you need."
            case .invalidTable: return "Check the column headings, quotes and number of cells in each row."
            case .tooLong: return "Choose a shorter excerpt or capture the relevant section. This exceeds the source limit."
            case .imagePage(let page): return "PDF page \(page) has no readable text. Try Capture on that page."
            }
        }
    }

    static func read(_ url: URL) throws -> Self {
        let ext = url.pathExtension.lowercased()
        guard url.isFileURL, extensions.contains(ext) else { throw Problem.unsupported }
        let info = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
        guard info.isRegularFile == true, info.isSymbolicLink != true, let size = info.fileSize else { throw Problem.unsupported }
        let limit = (ext == "pdf" ? 20 : 1) * 1024 * 1024
        guard size <= limit else { throw Problem.tooLarge }
        let handle = try FileHandle(forReadingFrom: url)
        let bytes: Data?
        do { bytes = try handle.read(upToCount: limit + 1) }
        catch {
            try handle.close()
            throw error
        }
        try handle.close()
        guard let bytes, !bytes.isEmpty else { throw Problem.noText }
        guard bytes.count <= limit else { throw Problem.tooLarge }
        guard bytes.count == size else { throw CocoaError(.fileReadUnknown) }
        return try parse(bytes, name: url.lastPathComponent, ext: ext)
    }

    static func parse(_ bytes: Data, name: String, ext: String) throws -> Self {
        var lines: [String] = []
        var table: String?
        var used = 0
        func append(_ text: String) throws {
            let line = text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !line.isEmpty else { return }
            used += line.utf16.count + 1
            guard used <= 46_000, lines.count < 3000 else { throw Problem.tooLong }
            lines.append(line)
        }

        if ext == "pdf" {
            guard bytes.starts(with: "%PDF-".utf8), let pdf = PDFDocument(data: bytes) else { throw Problem.noText }
            guard !pdf.isLocked, pdf.allowsCopying else { throw Problem.locked }
            guard pdf.pageCount <= 100 else { throw Problem.tooLong }
            for index in 0..<pdf.pageCount {
                try Task.checkCancellation()
                try autoreleasepool {
                    guard let text = pdf.page(at: index)?.string, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    else { throw Problem.imagePage(index + 1) }
                    for line in text.split(whereSeparator: \.isNewline) where !line.trimmingCharacters(in: .whitespaces).isEmpty {
                        try append("Page \(index + 1) · \(line)")
                    }
                }
            }
        } else {
            guard !bytes.contains(0), var text = String(data: bytes, encoding: .utf8) else { throw Problem.unsupported }
            if text.first == "\u{FEFF}" { text.removeFirst() }
            if ext == "csv" || ext == "tsv" {
                let rows = try cells(text, delimiter: ext == "csv" ? "," : "\t")
                guard let header = rows.first, rows.count >= 2, header.count >= 2, !header.contains(""),
                      Set(header).count == header.count else { throw Problem.invalidTable }
                for (i, row) in rows.dropFirst().enumerated() {
                    guard row.count == header.count else { throw Problem.invalidTable }
                    let labelled = zip(header, row).compactMap { key, value in value.isEmpty ? nil : key + " = " + value }
                    let line = "Row \(i + 2) · " + labelled.joined(separator: " · ")
                    guard line.utf16.count <= 500 else { throw Problem.tooLong }
                    try append(line)
                }
                table = rows.map { $0.joined(separator: "\t") }.joined(separator: "\n")
            } else {
                for line in text.split(whereSeparator: \.isNewline) { try append(String(line)) }
            }
        }
        guard lines.contains(where: { $0.utf16.count > 1 || $0.contains(where: \.isNumber) }) else { throw Problem.noText }
        return Self(name: name, lines: lines, table: table)
    }

    /// Keep commas in prices, quoted newlines, escaped quotes and empty columns aligned.
    private static func cells(_ text: String, delimiter: Character) throws -> [[String]] {
        var rows: [[String]] = [], row: [String] = []
        var field = "", quoted = false, closed = false
        func finishField() throws {
            guard row.count < 100 else { throw Problem.tooLong }
            row.append(field.trimmingCharacters(in: .whitespaces))
            field = ""
            closed = false
        }
        func finishRow() throws {
            if row.isEmpty && field.isEmpty && !closed { return }
            try finishField()
            guard rows.count < 3001 else { throw Problem.tooLong }
            rows.append(row)
            row = []
        }
        for c in text {
            if quoted {
                if c == "\"" { quoted = false; closed = true }
                else { field.append(c.isNewline || c == "\t" ? " " : c) }
            } else if c == delimiter { try finishField() }
            else if c.isNewline { try finishRow() }
            else if c == "\"" && (closed || field.isEmpty) {
                if closed { field.append("\"") }
                quoted = true
                closed = false
            } else if closed || c == "\"" { throw Problem.invalidTable }
            else { field.append(c == "\t" ? " " : c) }
        }
        guard !quoted else { throw Problem.invalidTable }
        try finishRow()
        return rows
    }
}
