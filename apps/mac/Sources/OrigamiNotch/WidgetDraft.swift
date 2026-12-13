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
    enum InputError: LocalizedError, Equatable {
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
    private var importedTable: [String] = []
    private var originalName = ""

    init(file: FileSource) {
        self.init(text: file.table ?? file.lines.joined(separator: "\n"), title: file.name)
        if let table = file.table {
            format = .table
            importedTable = Self.lines(table)
            originalName = file.name
        }
    }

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

    // Apply the same detection as importing selected text for a first paste.
    // Never override an explicit format or reinterpret subsequent edits.
    var editorText: String {
        get { text }
        set {
            if format == .checklist, text.isEmpty, newValue.count > 1 {
                format = Self(text: newValue).format
            }
            text = newValue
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
        guard lines.count <= (format == .table ? 98 : 96) else { throw DesktopCard.InputError.tooLong }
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
        // Markdown uses optional border pipes and a non-data alignment row.
        // Keep the original indices for errors and source citations.
        let bordered = delimiter == "|" && lines[0].hasPrefix("|") && lines[0].hasSuffix("|")
        let table = lines.map { line in
            var cells = line.components(separatedBy: delimiter).map { $0.trimmingCharacters(in: .whitespaces) }
            if bordered && cells.first == "" && cells.last == "" {
                cells = Array(cells.dropFirst().dropLast())
            }
            return cells
        }
        let headers = table[0]
        guard table.count > 1, (2...9).contains(headers.count), !headers.contains(""), Set(headers).count == headers.count else {
            throw InputError.invalidTable
        }
        let aligned = delimiter == "|" && table[1].count == headers.count &&
            table[1].allSatisfy { $0.wholeMatch(of: #/:?-{3,}:?/#) != nil }
        let start = aligned ? 2 : 1
        guard table.count > start else { throw InputError.invalidTable }
        guard table.count - start <= 96 else { throw DesktopCard.InputError.tooLong }
        let rows = try (start..<table.count).map { i -> DesktopCard.Row in
            let cells = table[i]
            guard cells.count == headers.count, !cells[0].isEmpty else { throw InputError.invalidRow(i + 1) }
            var details = cells.indices.dropFirst().compactMap { j -> DesktopCard.Detail? in
                cells[j].isEmpty ? nil : .init(label: headers[j], value: cells[j])
            }
            // Cite the original filename even if the card is renamed. A changed
            // heading or row can no longer substantiate the imported values.
            if importedTable.first == lines.first, importedTable.indices.contains(i),
               importedTable[i] == lines[i] {
                var label = "Source"
                while headers.contains(label) { label = "File " + label }
                details.append(.init(label: label, value: "\(originalName) · Row \(i + 1)"))
            }
            return .init(name: cells[0], details: details)
        }
        return .init(title: label, kind: .decide, rows: rows)
    }
}
