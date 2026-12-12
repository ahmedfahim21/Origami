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
    @State private var slot = 1
    @State private var published: String?
    @ObservedObject private var updates = LiveUpdates.shared

    private var link: WidgetLink? {
        guard let live = document.card.live, let row, live.itemIds.indices.contains(row), let entry else { return nil }
        return WidgetLink(appId: live.appId, rowId: live.itemIds[row], title: entry.title, primary: primary, secondary: secondary)
    }
    @State private var errorText: String?

    init(document: CardDocument) {
        self.document = document
        if document.card.kind == .decide {
            _row = State(initialValue: document.reviewedIndices.first { !document.card.rows[$0].widgetValues.isEmpty })
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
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
            Text(published ?? (copied ? "Click Import on a free Origami Snapshot widget." :
                 "Add Origami Snapshot in Edit Widgets. Choose its slot below. " +
                 (link == nil ? "Publishing replaces the slot with the preview." : "Linking follows the saved row. Choose Updates for automatic source refresh.")))
                .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            HStack {
                Picker("Slot", selection: $slot) {
                    ForEach(1...4, id: \.self) { Text(String($0)).tag($0) }
                }.fixedSize().onChange(of: slot) { published = nil }
                Button("Clear") {
                    do {
                        try updates.publish(nil, slot: slot, link: nil)
                        published = "Slot \(slot) is disconnected. Any earlier imported snapshot is visible again."
                    } catch { errorText = error.localizedDescription }
                }.help("Remove this slot’s published values")
                Spacer()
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
                }
                Button(link == nil ? "Publish" : "Link widget") {
                    do {
                        guard let entry else { return }
                        try updates.publish(entry, slot: slot, link: link)
                        errorText = nil
                        published = "Slot \(slot) updated. In Edit Widget, choose slot \(slot)." + (link == nil ? "" : " Changes to this saved row follow automatically.")
                    } catch { errorText = error.localizedDescription }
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
        published = nil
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
