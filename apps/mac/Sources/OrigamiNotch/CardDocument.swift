import SwiftUI
import OpenUIApple
import PDFKit

/// Each preview owns a local copy. Only explicitly exported rows reach the PDF.
@MainActor
struct CardDocument {
    let card: DesktopCard
    let preview: AppleDocument

    init(_ card: DesktopCard, done: Set<Int>) throws {
        self.card = card
        preview = try Self.render(card, done: done, selected: nil)
    }

    var selected: Set<Int> {
        let state = preview.state
        return Set(card.rows.indices.filter { state["$row\($0)"] == "true" })
    }

    func pdf() throws -> PDFDocument {
        guard card.kind == .decide else { return try preview.pdf() }
        guard !selected.isEmpty else { throw DocumentError(message: "Select at least one row.") }
        return try Self.render(card, done: [], selected: selected).pdf()
    }

    struct DocumentError: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    private static func render(_ card: DesktopCard, done: Set<Int>, selected: Set<Int>?) throws -> AppleDocument {
        func literal<T: Encodable>(_ value: T) throws -> String {
            String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
        }
        var defaults: [String] = []
        var children = ["Heading(\(try literal(card.title)))"]
        if card.kind == .decide && selected == nil {
            var headers: [String] = []
            for detail in card.rows.flatMap(\.details) where !headers.contains(detail.label) {
                headers.append(detail.label)
            }
            let values = card.rows.map { row in
                [row.name] + headers.map { label in
                    row.details.filter { $0.label == label }.map(\.value).joined(separator: " · ")
                }
            }
            children.append("Table(\(try literal(["Item"] + headers)), \(try literal(values)))")
            children.append("Text(\"Include in the PDF shortlist\")")
        }
        for (index, row) in card.rows.enumerated() {
            if let selected, !selected.contains(index) { continue }
            let name = try literal(row.name)
            if selected == nil && card.kind != .learn {
                defaults.append("$row\(index) = \(card.kind == .decide || done.contains(index))")
                children.append("Checkbox(\(name), $row\(index))")
            } else {
                children.append("Text(\(name))")
            }
            if !row.details.isEmpty && (card.kind != .decide || selected != nil) {
                let lines = row.details.map { $0.label + "   " + $0.value }
                children.append("List(\(try literal(lines)))")
            }
        }
        let doc = try AppleDocument()
        doc.push((defaults + ["root = Card([" + children.joined(separator: ", ") + "])"]).joined(separator: "\n"))
        doc.finish()
        guard doc.errors.isEmpty else { throw DocumentError(message: doc.errors.joined(separator: "\n")) }
        return doc
    }
}

private struct NativeAnswer: NSViewRepresentable {
    let document: AppleDocument
    let changed: (AppleDocument) -> Void

    func makeNSView(context: Context) -> AnswerView {
        let view = AnswerView()
        let changed = changed
        document.onChange = { [weak document, weak view] in
            if let document { view?.display(document); changed(document) }
        }
        return view
    }

    func updateNSView(_ view: AnswerView, context: Context) { view.display(document) }
}

struct CardExportSheet: View {
    let card: DesktopCard
    let done: Set<Int>
    @Environment(\.dismiss) private var dismiss
    @State private var document: CardDocument?
    @State private var errorMessage: String?
    @State private var canExport = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let document {
                NativeAnswer(document: document.preview) { [kind = card.kind, enabled = $canExport] model in
                    enabled.wrappedValue = kind != .decide || model.state.values.contains("true")
                }
            } else if errorMessage == nil { ProgressView() }
            if let errorMessage { Text(errorMessage).foregroundStyle(.red).textSelection(.enabled) }
            HStack {
                Text("Changes here apply only to the PDF.").foregroundStyle(.secondary)
                Spacer()
                Button("Close") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Save PDF…") { save() }.disabled(!canExport)
            }
        }
        .padding(20)
        .frame(width: 620, height: 510)
        .task {
            do {
                document = try CardDocument(card, done: done)
                canExport = !card.rows.isEmpty
            } catch { errorMessage = error.localizedDescription }
        }
    }

    private func save() {
        guard let document else { return }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.pdf]
        panel.nameFieldStringValue = card.kind == .decide ? "Shortlist.pdf" : "Origami.pdf"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            guard let data = try document.pdf().dataRepresentation() else { throw CocoaError(.fileWriteUnknown) }
            try data.write(to: url, options: .atomic)
            dismiss()
        } catch { errorMessage = error.localizedDescription }
    }
}
