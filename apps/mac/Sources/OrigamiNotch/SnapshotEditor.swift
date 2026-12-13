import OpenUIAppleWidgets
import SwiftUI
import WidgetKit

struct SnapshotEditor: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let document: CardDocument
    @State private var row: Int?
    @State private var snapshot: CardDocument.Snapshot?
    @State private var primary = ""
    @State private var secondary: String?
    @State private var entry: AnswerEntry?
    @State private var copied = false
    @State private var slot = 1
    @State private var published: String?
    @State private var occupant: String?
    @State private var confirming = false
    @State private var follow = true
    @State private var checkID: UUID?
    @ObservedObject private var updates = LiveUpdates.shared

    private var link: WidgetLink? { follow ? availableLink : nil }
    private var mode: String { link == nil ? "Snapshot" : "Linked" }
    private var availableLink: WidgetLink? {
        guard let live = document.card.live, let row, live.itemIds.indices.contains(row), let entry else { return nil }
        return WidgetLink(appId: live.appId, rowId: live.itemIds[row], title: entry.title, primary: primary, secondary: secondary)
    }
    @State private var errorText: String?

    init(document: CardDocument) {
        self.document = document
        _row = State(initialValue: document.suggestedMetricRow)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Desktop widget").font(.title).lineLimit(1).minimumScaleFactor(0.8)
                Spacer()
                Text(document.widgetAdvice).font(.callout).foregroundStyle(.secondary)
            }
            if let entry {
                HStack(spacing: 20) {
                    preview(entry, family: .systemSmall)
                    preview(entry, family: .systemMedium)
                }.frame(maxWidth: .infinity).padding(.vertical, 16)
                    .background(.quaternary.opacity(0.32), in: RoundedRectangle(cornerRadius: 18))
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: entry.title)
            }
            HStack(spacing: 18) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Show").foregroundStyle(.secondary)
                    Picker("Show", selection: $row) {
                        Text("Summary").tag(Int?.none)
                        ForEach(document.reviewedIndices.filter { !document.card.rows[$0].widgetValues.isEmpty }, id: \.self) { index in
                            Text(document.card.rows[index].name).tag(Optional(index))
                        }
                    }.labelsHidden().frame(maxWidth: .infinity)
                }
                if let snapshot, snapshot.labels.count > 1 {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("First value").foregroundStyle(.secondary)
                        Picker("First value", selection: $primary) {
                            ForEach(snapshot.labels, id: \.self) { Text($0).tag($0) }
                        }.labelsHidden().frame(maxWidth: .infinity)
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Second value").foregroundStyle(.secondary)
                        Picker("Second value", selection: $secondary) {
                            Text("None").tag(String?.none)
                            ForEach(snapshot.labels.filter { $0 != primary }, id: \.self) { Text($0).tag(Optional($0)) }
                        }.labelsHidden().frame(maxWidth: .infinity)
                    }
                }
            }.controlSize(.large).padding(.top, 6)
            Spacer(minLength: 0)
            Divider()
            if let errorText { Text(errorText).foregroundStyle(.red) }
            if availableLink != nil {
                Toggle("Follow saved row", isOn: $follow).toggleStyle(.switch).controlSize(.small)
                    .onChange(of: follow) { published = nil; checkID = nil }
            }
            HStack {
                Text(published ?? (copied ? "Click Import on a free Origami slot." :
                    (link == nil ? "Snapshot keeps these values until you publish again." :
                        "Linked updates when the saved row changes while Origami is running.")))
                    .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                if checkID != nil {
                    Spacer()
                    Button("Hide Origami") { NSApp.hide(nil) }.help("Hide Origami to see the desktop")
                }
            }
            HStack {
                Picker("Slot", selection: $slot) {
                    ForEach(1...4, id: \.self) { Text(String($0)).tag($0) }
                }.fixedSize().onChange(of: slot, initial: true) {
                    published = nil
                    copied = false
                    checkID = nil
                    occupant = nil
                    do {
                        occupant = try SnapshotFiles.read(slot, in: SnapshotFiles.folder())?.title ?? updates.settings.widgets[slot]?.title
                    } catch { errorText = error.localizedDescription }
                }
                if let title = occupant {
                    Text(title).foregroundStyle(.secondary).lineLimit(1).truncationMode(.tail)
                    Button("Clear") {
                        do {
                            try updates.publish(nil, slot: slot, link: nil)
                            checkID = nil
                            occupant = nil
                            errorText = nil
                            published = "Slot \(slot) disconnected. Any earlier imported snapshot is visible again."
                        } catch { errorText = error.localizedDescription }
                    }.help("Remove this slot’s published values")
                }
                Spacer()
                Menu("More") {
                    Button("Save Widget.json…") {
                        do {
                            if let entry { try save(.json, "Widget.json") { try MetricTransfer.encode(entry).write(to: $0, options: .atomic) } }
                        } catch { errorText = error.localizedDescription }
                    }.help("Save the displayed values for the OpenUIApple watchOS sample")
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
                }.fixedSize()
                Button("Publish…") { confirming = true }.buttonStyle(.borderedProminent)
                    .confirmationDialog("\(entry?.title ?? "") · Slot \(slot) · \(mode)", isPresented: $confirming, titleVisibility: .visible) {
                        Button(occupant == nil ? "Publish" : "Replace", role: occupant == nil ? nil : .destructive) { publish() }
                        Button("Cancel", role: .cancel) {}
                    } message: {
                        Text((occupant.map { "Replaces \($0). " } ?? "") + "These values will be visible in Edit Widgets and on widgets using this slot.")
                    }
            }.controlSize(.large).disabled(entry == nil)
        }
        .onChange(of: row, initial: true) {
            snapshot = nil
            entry = nil
            do {
                let choice = try document.snapshot(row: row)
                snapshot = choice
                let labels = document.preferredLabels(choice.labels)
                primary = labels.first ?? ""
                secondary = labels.dropFirst().first
                update()
            } catch { errorText = error.localizedDescription }
        }
        .onChange(of: primary) { old, new in
            if secondary == new { secondary = old }
            update()
        }
        .onChange(of: secondary) { update() }
    }

    private func publish() {
        guard let entry else { return }
        do {
            try updates.publish(entry, slot: slot, link: link)
            occupant = entry.title
            errorText = nil
            let id = UUID()
            checkID = id
            let receipt = "\(entry.title) · Slot \(slot) · \(mode)"
            let target = SnapshotFiles.kind(slot)
            published = "\(receipt). Checking widgets…"
            Task { @MainActor in
                do {
                    let configurations: [WidgetInfo] = try await withCheckedThrowingContinuation { continuation in
                        WidgetCenter.shared.getCurrentConfigurations { continuation.resume(with: $0) }
                    }
                    let installed = configurations.contains { $0.kind == target }
                    guard checkID == id else { return }
                    published = installed
                        ? "\(receipt). Widget configured. Check your desktop or Notification Center after macOS refreshes."
                        : "\(receipt). Right-click the desktop → Edit Widgets → Origami → Slot \(slot)."
                } catch {
                    guard checkID == id else { return }
                    published = "\(receipt). Check Edit Widgets → Origami → Slot \(slot)."
                    errorText = "Couldn’t check placement. \(error.localizedDescription)"
                }
            }
        } catch { errorText = error.localizedDescription }
    }

    private func preview(_ entry: AnswerEntry, family: WidgetFamily) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Slot \(slot)")
                Text(mode).foregroundStyle(.secondary)
                Spacer()
                Image(systemName: link == nil ? "camera" : "link")
            }.font(.caption).foregroundStyle(.secondary)
            AnswerWidgetView(entry, family: family)
        }
        .padding(16).frame(width: family == .systemSmall ? 158 : 338, height: 158)
        .foregroundStyle(.white).background(SnapshotBackground(entry: entry)).clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    private func update() {
        checkID = nil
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
