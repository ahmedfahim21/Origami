import Foundation

/// A local, editable input. Only text explicitly added to the desktop is persisted.
struct WidgetDraft: Identifiable, Equatable {
    enum Format: String, CaseIterable, Identifiable {
        case checklist = "Checklist"
        case study = "Study cards"
        case table = "Table"
        var id: Self { self }

        var hint: String {
            switch self {
            case .checklist: return "One task per line. Checked items stay checked."
            case .study: return "One card per line. Separate the question and answer with :: or a tab."
            case .table: return "Use a header row and at least one item. Separate columns with tabs or |."
            }
        }
    }
    enum InputError: LocalizedError {
        case missingPair(Int)
        case invalidTable
        case invalidRow(Int)
        var errorDescription: String? {
            switch self {
            case .missingPair(let row): return "Line \(row) needs a question and an answer."
            case .invalidTable: return "Use 2–9 named columns and at least one data row."
            case .invalidRow(let row): return "Check the name and column count on row \(row)."
            }
        }
    }

    let id = UUID()
    var title = ""
    var text: String
    var format: Format
    var loading: Bool

    init(text: String = "", title: String = "", loading: Bool = false) {
        self.title = title
        self.text = text
        self.loading = loading
        let lines = Self.lines(text)
        if !lines.isEmpty && lines.allSatisfy({ $0.contains("::") }) {
            format = .study
        } else if lines.count > 1 && lines.allSatisfy({ $0.contains("\t") || $0.contains("|") }) {
            format = .table
        } else {
            format = .checklist
        }
    }

    private static func lines(_ raw: String) -> [String] {
        raw.split(whereSeparator: \.isNewline)
            .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: " ")) }
            .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
    }

    func card() throws -> DesktopCard {
        guard text.utf16.count <= 32_000 else { throw DesktopCard.InputError.tooLong }
        let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let label = name.isEmpty ? format.rawValue : String(name.prefix(100))
        if format == .checklist { return try .checklist(text, title: label) }
        let lines = Self.lines(text)
        guard !lines.isEmpty else { throw DesktopCard.InputError.empty }
        guard lines.count <= (format == .table ? 97 : 96) else { throw DesktopCard.InputError.tooLong }
        if format == .study {
            let rows = try lines.enumerated().map { i, line -> DesktopCard.Row in
                guard let separator = line.range(of: "::") ?? line.range(of: "\t") else { throw InputError.missingPair(i + 1) }
                let front = line[..<separator.lowerBound].trimmingCharacters(in: .whitespaces)
                let back = line[separator.upperBound...].trimmingCharacters(in: .whitespaces)
                guard !front.isEmpty, !back.isEmpty else { throw InputError.missingPair(i + 1) }
                return .init(name: front, details: [.init(label: "Answer", value: back)])
            }
            return .init(title: label, kind: .learn, rows: rows)
        }
        let delimiter = lines[0].contains("\t") ? "\t" : "|"
        let table = lines.map { line in
            line.components(separatedBy: delimiter).map { $0.trimmingCharacters(in: .whitespaces) }
        }
        let headers = table[0]
        guard table.count > 1, (2...9).contains(headers.count), !headers.contains(""), Set(headers).count == headers.count else {
            throw InputError.invalidTable
        }
        let rows = try table.dropFirst().enumerated().map { i, cells -> DesktopCard.Row in
            guard cells.count == headers.count, !cells[0].isEmpty else { throw InputError.invalidRow(i + 2) }
            let details = cells.indices.dropFirst().compactMap { j -> DesktopCard.Detail? in
                cells[j].isEmpty ? nil : .init(label: headers[j], value: cells[j])
            }
            return .init(name: cells[0], details: details)
        }
        return .init(title: label, kind: .decide, rows: rows)
    }
}
