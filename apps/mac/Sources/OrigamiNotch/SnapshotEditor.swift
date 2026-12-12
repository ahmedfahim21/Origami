import OpenUIAppleWidgets
import SwiftUI
import WidgetKit

struct SnapshotEditor: View {
    let document: CardDocument
    @State private var row: Int?
    @State private var snapshot: CardDocument.Snapshot?
    @State private var primary = ""
    @State private var secondary: String?
    @State private var entry: AnswerEntry?
    @State private var copied = false
    @State private var errorText: String?

    init(document: CardDocument) {
        self.document = document
        if document.card.kind == .decide {
            _row = State(initialValue: document.reviewedIndices.first { !document.card.rows[$0].widgetValues.isEmpty })
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Desktop snapshot").font(.title2)
            if let entry {
                HStack(spacing: 16) {
                    preview(entry, family: .systemSmall)
                    preview(entry, family: .systemMedium)
                }.frame(maxWidth: .infinity).padding(.vertical, 6)
            }
            Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 8) {
                GridRow {
                    Text("Show")
                    Picker("Show", selection: $row) {
                        Text("Summary").tag(Int?.none)
                        ForEach(document.reviewedIndices.filter { !document.card.rows[$0].widgetValues.isEmpty }, id: \.self) { index in
                            Text(document.card.rows[index].name).tag(Optional(index))
                        }
                    }.labelsHidden()
                }
                if let snapshot, snapshot.labels.count > 1 {
                    GridRow {
                        Text("First value")
                        Picker("First value", selection: $primary) {
                            ForEach(snapshot.labels, id: \.self) { Text($0).tag($0) }
                        }.labelsHidden()
                    }
                    GridRow {
                        Text("Second value")
                        Picker("Second value", selection: $secondary) {
                            Text("None").tag(String?.none)
                            ForEach(snapshot.labels.filter { $0 != primary }, id: \.self) { Text($0).tag(Optional($0)) }
                        }.labelsHidden()
                    }
                }
            }
            Spacer(minLength: 0)
            if let errorText { Text(errorText).foregroundStyle(.red) }
            Text(copied ? "Click the import arrow on Origami Snapshot to update it. The small widget shows the first value." :
                 "Right-click the desktop → Edit Widgets → Origami Snapshot. Copy here, then click Import on the widget.")
                .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            HStack {
                Button("Save Widget.json…") {
                    do {
                        if let entry { try save(.json, "Widget.json") { try MetricTransfer.encode(entry).write(to: $0, options: .atomic) } }
                    } catch { errorText = error.localizedDescription }
                }.help("Save the displayed values for the OpenUIApple watchOS sample")
                Spacer()
                Button {
                    do {
                        guard let entry else { return }
                        try MetricTransfer.copy(entry)
                        errorText = nil
                        copied = true
                    } catch { errorText = error.localizedDescription }
                } label: {
                    Label(copied ? "Copied" : "Copy Snapshot", systemImage: copied ? "checkmark" : "doc.on.doc")
                }.buttonStyle(.borderedProminent)
            }.disabled(entry == nil)
        }
        .onChange(of: row, initial: true) {
            snapshot = nil
            entry = nil
            do {
                let choice = try document.snapshot(row: row)
                snapshot = choice
                primary = choice.labels.first ?? ""
                secondary = choice.labels.dropFirst().first
                update()
            } catch { errorText = error.localizedDescription }
        }
        .onChange(of: primary) { old, new in
            if secondary == new { secondary = old }
            update()
        }
        .onChange(of: secondary) { update() }
    }

    private func preview(_ entry: AnswerEntry, family: WidgetFamily) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(entry.date, style: .time).font(.caption).foregroundStyle(.secondary)
            AnswerWidgetView(entry, family: family)
        }
        .padding(16).frame(width: family == .systemSmall ? 158 : 338, height: 158)
        .background(SnapshotBackground()).clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    private func update() {
        copied = false
        errorText = nil
        entry = nil
        do {
            if let snapshot {
                let value = try snapshot.entry(primary: primary, secondary: secondary)
                _ = try MetricTransfer.encode(value)
                entry = value
            }
        } catch { errorText = error.localizedDescription }
    }
}
