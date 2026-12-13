import OpenUIAppleWidgets
import SwiftUI
import WidgetKit

// Belongs to the sheet. Switching destinations recreates SnapshotEditor.
struct WidgetChoice {
    var size: SlotSize?
    var layout: SlotLayout?
    var follow = true

    func validLayout(in options: [SlotLayout], fallback: SlotLayout) -> SlotLayout {
        guard let layout, options.contains(layout) else { return fallback }
        return layout
    }
}

struct SnapshotEditor: View {
    @Binding var choice: WidgetChoice
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let document: CardDocument
    private let layouts: [SlotLayout]
    private let series: [ComparisonSeries]
    @State private var layout: SlotLayout
    @State private var size: SlotSize = .medium
    @State private var chart = 0
    @State private var event: Int?
    @State private var day: Date
    @State private var row: Int?
    @State private var snapshot: CardDocument.Snapshot?
    @State private var primary = ""
    @State private var secondary: String?
    @State private var entry: AnswerEntry?
    @State private var copied = false
    private var slot: Int { size.slot }
    @State private var published: String?
    @State private var occupied: [Int: String] = [:]
    @State private var readFailure: String?
    private var occupant: String? { occupied[slot] }
    @State private var visibleSlots = LiveUpdates.Slots()
    @State private var reviewedSlots = LiveUpdates.Slots()
    @State private var confirming = false
    @State private var clearing = false
    @State private var confirmingExport = false
    @State private var metric: String?
    @State private var checkID: UUID?
    @ObservedObject private var updates = LiveUpdates.shared

    private var link: WidgetLink? { choice.follow ? availableLink : nil }
    private var mode: String { link == nil ? "Snapshot" : "Linked" }
    private var availableLink: WidgetLink? {
        if layout == .progress { return document.progressLink(for: metric) }
        if layout == .comparison, series.indices.contains(chart) { return document.chartLink(series[chart]) }
        guard layout == .spotlight, let live = document.card.live, let row, live.itemIds.indices.contains(row), let entry else { return nil }
        return WidgetLink(appId: live.appId, rowId: live.itemIds[row], title: entry.title, primary: primary, secondary: secondary)
    }
    @State private var errorText: String?

    init(document: CardDocument, choice: Binding<WidgetChoice>) {
        _choice = choice
        _size = State(initialValue: choice.wrappedValue.size ?? .medium)
        self.document = document
        layouts = document.slotLayouts
        series = document.widgetSeries
        let needsTaskCounts = document.card.kind == .plan && document.card.live != nil && document.progressLink == nil
        let fallback: SlotLayout = needsTaskCounts && layouts.contains(.list) ? .list : layouts.first ?? .spotlight
        _layout = State(initialValue: choice.wrappedValue.validLayout(in: layouts, fallback: fallback))
        _day = State(initialValue: document.card.proposedDate ?? .now)
        _metric = State(initialValue: document.card.live?.progress?.label)
        _row = State(initialValue: document.suggestedMetricRow ?? (document.isWorkspacePlan ? document.metricRows.first : nil))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Desktop widget").font(.title2)
                Spacer()
                Picker("Size", selection: $size) {
                    ForEach(SlotSize.allCases, id: \.self) { option in
                        Text(option.rawValue).tag(option)
                    }
                }.pickerStyle(.segmented).fixedSize()
                .onChange(of: size) {
                    choice.size = size
                    published = nil
                    copied = false
                    checkID = nil
                }
            }
            Picker("Layout", selection: $layout) {
                ForEach(layouts, id: \.self) { option in Text(option.rawValue).tag(option) }
            }.pickerStyle(.segmented).labelsHidden().controlSize(.large)
            GeometryReader { geo in
                ZStack {
                    RoundedRectangle(cornerRadius: 18).fill(.quaternary.opacity(0.32))
                    if let entry {
                        let dimensions = size.dimensions
                        let scale = max(0, min(1, (geo.size.width - 24) / dimensions.width, (geo.size.height - 20) / dimensions.height))
                        WidgetFace(entry: entry, linked: link != nil, size: size)
                            .padding(16).frame(width: dimensions.width, height: dimensions.height)
                            .background(SnapshotBackground(entry: entry))
                            .environment(\.colorScheme, .dark)
                            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                            .shadow(color: .black.opacity(0.18), radius: 8, y: 4)
                            .scaleEffect(scale)
                            .frame(width: dimensions.width * scale, height: dimensions.height * scale)
                            .id(layout.rawValue + size.rawValue)
                            .transition(.opacity)
                    }
                }.frame(width: geo.size.width, height: geo.size.height)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: layout)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: size)
            }.frame(minHeight: 160, maxHeight: 364)
            configuration
            Divider()
            if let readFailure {
                HStack {
                    Text(readFailure).foregroundStyle(.red)
                    Button("Retry") { readSlots() }
                }
            } else if let errorText { Text(errorText).foregroundStyle(.red) }
            HStack {
                Text(published ?? (copied ? "Click Import on a free Origami slot." :
                    (link == nil ? "Snapshot keeps these values until you publish again." :
                        "Linked · Updates with your app while Origami runs.")))
                    .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                if checkID != nil {
                    Spacer()
                    Button("Hide Origami") { NSApp.hide(nil) }.help("Hide Origami to see the desktop")
                }
            }
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(size.name)
                    Text(occupant ?? "Available").font(.caption).foregroundStyle(.secondary)
                        .lineLimit(1).truncationMode(.tail)
                }.frame(maxWidth: 240, alignment: .leading)
                Spacer()
                exportMenu
                    .confirmationDialog("Clear \(size.name)?", isPresented: $clearing, titleVisibility: .visible) {
                        Button("Clear", role: .destructive) { clear() }
                    } message: {
                        Text("Remove \(occupant ?? "this widget") from this slot. Your app stays saved.")
                    }
                    .confirmationDialog("Save \(entry?.title ?? "") as Widget.json?", isPresented: $confirmingExport, titleVisibility: .visible) {
                        Button("Save…") { saveSnapshot() }
                        Button("Cancel", role: .cancel) {}
                    } message: {
                        Text(disclosure + "\nThe file includes every value listed here, even if the preview shows fewer.")
                    }
                Button(occupant != nil ? "Replace Slot \(slot)…" : layout == .progress ? "Publish to Slot \(slot)" : "Publish to Slot \(slot)…") {
                    reviewedSlots = visibleSlots
                    // A progress preview already shows the approved counter. Lists and
                    // charts can include values that don't fit at the selected size.
                    if occupant == nil && layout == .progress { publish() }
                    else { confirming = true }
                }.buttonStyle(.borderedProminent)
                    .confirmationDialog("\(entry?.title ?? "") · \(layout.rawValue) · \(size.name) · \(mode)", isPresented: $confirming, titleVisibility: .visible) {
                        Button(occupant == nil ? "Publish" : "Replace", role: occupant == nil ? nil : .destructive) { publish() }
                        Button("Cancel", role: .cancel) {}
                    } message: {
                        Text((occupant.map { "Replaces \($0). " } ?? "") + disclosure)
                    }
            }.controlSize(.large).disabled(entry == nil || readFailure != nil)
        }
        .onAppear { readSlots(chooseSize: choice.size == nil) }
        .onChange(of: updates.slots) {
            if !updates.slots.matches(visibleSlots, slot: slot) {
                checkID = nil
                published = nil
            }
            readSlots()
        }
        .onChange(of: choice.follow) { published = nil; checkID = nil }
        .onChange(of: layout, initial: true) { choice.layout = layout; configure() }
        .onChange(of: row) { configure() }
        .onChange(of: metric) { update() }
        .onChange(of: chart) { update() }
        .onChange(of: event) { update() }
        .onChange(of: day) { update() }
        .onChange(of: primary) { old, new in
            if secondary == new { secondary = old }
            update()
        }
        .onChange(of: secondary) { update() }
    }

    private func readSlots(chooseSize: Bool = false) {
        do {
            let folder = try SnapshotFiles.folder()
            var current: [Int: String] = [:]
            for number in SnapshotFiles.slots {
                current[number] = try SnapshotFiles.read(number, in: folder)?.title ?? updates.settings.widgets[number]?.title
            }
            occupied = current
            visibleSlots = updates.slots
            readFailure = nil
            guard chooseSize else { return }
            let preferred: [SlotSize] = [.medium, .small, .large, .wide]
            size = preferred.first { availableLink != nil && updates.settings.widgets[$0.slot] == availableLink }
                ?? preferred.first { current[$0.slot] == nil } ?? .medium
            choice.size = size
        } catch {
            readFailure = "Couldn’t check widget slots. \(error.localizedDescription)"
        }
    }

    private func clear() {
        do {
            try updates.slots.check(reviewedSlots, slot: slot)
            try updates.publish(nil, slot: slot, link: nil)
            visibleSlots = updates.slots
            checkID = nil
            occupied[slot] = nil
            errorText = nil
            published = "Slot \(slot) cleared. Any earlier import is visible again."
        } catch { errorText = error.localizedDescription }
    }

    private func publish() {
        guard let entry else { return }
        do {
            try updates.slots.check(reviewedSlots, slot: slot)
            try updates.publish(entry, slot: slot, link: link)
            visibleSlots = updates.slots
            occupied[slot] = entry.title
            errorText = nil
            let id = UUID()
            checkID = id
            let receipt = "\(size.name) · \(mode)"
            log("Origami: saved widget \(SnapshotFiles.kind(slot)), linked \(link != nil)")
            let target = SnapshotFiles.kind(slot)
            published = "\(receipt). Checking widgets…"
            Task { @MainActor in
                do {
                    let configurations: [WidgetInfo] = try await withCheckedThrowingContinuation { continuation in
                        WidgetCenter.shared.getCurrentConfigurations { continuation.resume(with: $0) }
                    }
                    let installed = configurations.contains { $0.kind == target && $0.family == size.family }
                    guard checkID == id else { return }
                    log("Origami: checked widget \(target), matching placement \(installed)")
                    published = installed
                        ? "\(receipt) saved. Refresh requested from macOS."
                        : "Saved. Right-click the desktop → Edit Widgets → Origami → \(size.name)."
                } catch {
                    guard checkID == id else { return }
                    published = "\(receipt). Check Edit Widgets → Origami → Slot \(slot)."
                    errorText = "Couldn’t check placement. \(error.localizedDescription)"
                }
            }
        } catch { errorText = error.localizedDescription }
    }

    private var disclosure: String {
        switch entry?.visual {
        case let .comparison(label, bars):
            return label + "\n" + bars.map { $0.name + " · " + $0.display }.joined(separator: "\n")
        case let .list(names, total): return "\(total) total\n" + names.joined(separator: "\n")
        case .countdown, .progress, nil: return [entry?.primary, entry?.secondary].compactMap { $0 }.map { $0.label + " · " + $0.value }.joined(separator: "\n")
        }
    }

    @ViewBuilder private var configuration: some View {
        switch layout {
        case .spotlight: metricPickers
        case .comparison:
            HStack {
                Picker("Compare", selection: $chart) {
                    ForEach(series.indices, id: \.self) { index in Text(series[index].label).tag(index) }
                }.fixedSize()
                Spacer()
                if series.indices.contains(chart) {
                    let count = min(series[chart].points.count, AnswerVisual.limit)
                    Text("\(count) comparable values · up to \(AnswerVisual.limit)")
                        .font(.callout).foregroundStyle(.secondary)
                }
            }
        case .progress:
            if let progress = document.card.live?.progress {
                if progress.metrics.count > 1 {
                    Picker("Track", selection: $metric) {
                        ForEach(progress.metrics, id: \.label) { option in
                            Text(option.label).tag(Optional(option.label))
                        }
                    }.pickerStyle(.segmented)
                } else {
                    Text("Across the whole plan · \(progress.label)").font(.callout).foregroundStyle(.secondary)
                }
            } else {
                Text("Counts checked rows in Review. This snapshot stays fixed.").font(.callout).foregroundStyle(.secondary)
            }
        case .list:
            Text(document.isWorkspacePlan ? "This list shows source inputs. It doesn’t track scheduled tasks." :
                document.card.kind == .plan ? "The next six unfinished items in plan order." : "The first six reviewed names in their original order.")
                .font(.callout).foregroundStyle(.secondary)
        case .countdown:
            HStack {
                Picker("Event", selection: $event) {
                    Text(document.card.title).tag(Int?.none)
                    ForEach(document.reviewedIndices, id: \.self) { i in Text(document.card.rows[i].name).tag(Optional(i)) }
                }
                DatePicker("Date", selection: $day, displayedComponents: .date).fixedSize()
            }
        }
    }

    private var metricPickers: some View {
        HStack(spacing: 18) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Show").foregroundStyle(.secondary)
                    Picker("Show", selection: $row) {
                        if !document.isWorkspacePlan { Text("Summary").tag(Int?.none) }
                        ForEach(document.metricRows, id: \.self) { index in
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
            }.controlSize(.regular)
    }

    private var exportMenu: some View {
        Menu("More") {
            if availableLink != nil {
                Toggle("Keep linked to app", isOn: $choice.follow)
                Divider()
            }
            if occupant != nil {
                Button("Clear Slot \(slot)…", role: .destructive) {
                    reviewedSlots = visibleSlots
                    clearing = true
                }
                Divider()
            }
            Button("Save Widget.json…") {
                confirmingExport = true
            }.help("Save a static snapshot for OpenUIApple")
            if layout == .spotlight {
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
            }
        }.fixedSize()
    }

    private func saveSnapshot() {
        guard let entry else { return }
        do {
            try save(.json, "Widget.json") { url in
                try MetricTransfer.encode(entry).write(to: url, options: .atomic)
                errorText = nil
            }
        } catch { errorText = error.localizedDescription }
    }

    private func configure() {
        snapshot = nil
        if layout == .spotlight {
            do {
                let choice = try document.snapshot(row: row)
                snapshot = choice
                let labels = document.preferredLabels(choice.labels)
                primary = labels.first ?? ""
                secondary = labels.dropFirst().first
            } catch {
                entry = nil
                errorText = error.localizedDescription
                return
            }
        }
        update()
    }

    private func update() {
        checkID = nil
        copied = false
        published = nil
        errorText = nil
        entry = nil
        do {
            let value: AnswerEntry
            if let snapshot {
                value = try snapshot.entry(primary: primary, secondary: secondary)
            } else {
                value = try document.slotContent(layout, series: series.indices.contains(chart) ? series[chart] : nil, event: event, day: day, metric: metric)
            }
            _ = try MetricTransfer.encode(value)
            entry = value
        } catch is AnswerVisual.ValidationError {
            errorText = "Use shorter names without line breaks, then try again."
        } catch { errorText = error.localizedDescription }
    }
}
