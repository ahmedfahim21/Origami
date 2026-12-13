import AppIntents
import SwiftUI
import AppKit
import WidgetKit
import OpenUIAppleWidgets

struct ChecklistConfiguration: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Origami Checklist"
    static var description = IntentDescription("Leave blank for your imported list or separate tasks with |.")
    @Parameter(title: "List") var list: String?
}

struct ToggleTask: AppIntent {
    static var title: LocalizedStringResource = "Toggle task"
    static var isDiscoverable: Bool = false
    @Parameter(title: "List ID") var key: String
    @Parameter(title: "Task") var index: Int

    init() {}
    init(key: String, index: Int) { self.key = key; self.index = index }

    static func checked(_ key: String) -> Set<Int> {
        guard let values = UserDefaults.standard.array(forKey: key) as? [Int] else { return [] }
        return Set(values)
    }

    func perform() async throws -> some IntentResult {
        var done = Self.checked(key)
        if !done.insert(index).inserted { done.remove(index) }
        UserDefaults.standard.set(Array(done), forKey: key)
        return .result()
    }
}

struct NextPage: AppIntent {
    static var title: LocalizedStringResource = "Next checklist page"
    static var isDiscoverable: Bool = false
    @Parameter(title: "List ID") var key: String
    init() {}
    init(key: String) { self.key = key }

    func perform() async throws -> some IntentResult {
        let pageKey = "page." + key
        let defaults = UserDefaults.standard
        defaults.set(defaults.integer(forKey: pageKey) + 1, forKey: pageKey)
        return .result()
    }
}

struct ListEntry: TimelineEntry {
    let date = Date()
    let list: WidgetList
    let done: Set<Int>
    let page: Int
    let configurationIsAutomatic: Bool

    init(_ text: String) {
        let list = WidgetList(text: text.isEmpty ? UserDefaults.standard.string(forKey: "importedList") ?? "" : text)
        configurationIsAutomatic = text.isEmpty
        self.list = list
        page = UserDefaults.standard.integer(forKey: "page." + list.key)
        done = ToggleTask.checked(list.key).intersection(list.items.indices)
    }
}

struct ListProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> ListEntry { ListEntry("Interview prep :: Practise arrays | Trace a graph | Mock interview") }
    func snapshot(for configuration: ChecklistConfiguration, in context: Context) async -> ListEntry {
        if context.isPreview { return placeholder(in: context) }
        return ListEntry(configuration.list ?? "")
    }
    func timeline(for configuration: ChecklistConfiguration, in context: Context) async -> Timeline<ListEntry> {
        Timeline(entries: [ListEntry(configuration.list ?? "")], policy: .never)
    }
}

struct ListView: View {
    @ScaledMetric(relativeTo: .body) private var scale: CGFloat = 1
    @Environment(\.widgetFamily) private var family
    let entry: ListEntry
    var importable = false

    var body: some View {
        let list = entry.list
        let spacing = WidgetSpacing(scale: scale)
        let limit = family == .systemLarge ? 7 : family == .systemSmall ? 2 : spacing.checklistRows
        HStack(spacing: spacing.gap(12)) {
            if family == .systemMedium && !list.items.isEmpty {
                PaperBanner(asset: PaperArt.asset(list.title))
                    .frame(width: spacing.artworkWidth)
                    .overlay(alignment: .bottomLeading) {
                        ZStack {
                            Circle().stroke(.white.opacity(0.26), lineWidth: 3)
                            Circle().trim(from: 0, to: CGFloat(entry.done.count) / CGFloat(list.items.count))
                                .stroke(.mint, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                            Text("\(entry.done.count)/\(list.items.count)").foregroundStyle(.white)
                                .font(.caption.monospacedDigit()).minimumScaleFactor(0.68).lineLimit(1)
                        }.frame(width: 39, height: 39).padding(4)
                            .background(.black.opacity(0.8), in: Circle()).padding(7)
                            .accessibilityLabel("\(entry.done.count) of \(list.items.count) completed")
                    }
            }
            VStack(alignment: .leading, spacing: spacing.gap(7)) {
                if family == .systemLarge { PaperBanner(asset: PaperArt.asset(list.title)).frame(height: 70) }
                HStack {
                    if importable {
                        Button(intent: ImportOrigamiList()) { Image(systemName: "square.and.arrow.down").widgetAccentable() }
                            .buttonStyle(.plain).accessibilityLabel("Import the checklist copied from Origami")
                    } else { Image(systemName: "checklist").widgetAccentable() }
                    Text(list.title).font(.body).lineLimit(1).privacySensitive()
                    Spacer(minLength: 2)
                    if list.items.count > limit {
                        Button(intent: NextPage(key: list.key)) {
                            Image(systemName: "chevron.right.circle")
                        }.buttonStyle(.plain).accessibilityLabel("Next checklist page")
                    }
                    if !list.items.isEmpty && family != .systemMedium {
                        Text("\(entry.done.count)/\(list.items.count)").font(.caption2).monospacedDigit().foregroundStyle(.secondary)
                    }
                }
                if list.items.isEmpty {
                    if family != .systemSmall && scale <= 1.2 { PaperBanner(asset: "work").frame(height: 42) }
                    Text(UserDefaults.standard.string(forKey: "importProblem") ?? "Copy a list in Origami, then import it here.")
                        .font(.caption).foregroundStyle(.secondary)
                    Button(intent: ImportOrigamiList()) { Label("Import list", systemImage: "square.and.arrow.down") }
                        .font(.caption)
                } else {
                    if family == .systemMedium { Divider() }
                    else { ProgressView(value: Double(entry.done.count), total: Double(list.items.count)) }
                    ForEach(list.visible(done: entry.done, limit: limit, page: entry.page), id: \.self) { i in
                        let checked = entry.done.contains(i)
                        Button(intent: ToggleTask(key: list.key, index: i)) {
                            HStack(spacing: 6) {
                                Image(systemName: checked ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(checked ? Color.blue : Color.secondary)
                                Text(list.items[i]).font(.callout).lineLimit(1).strikethrough(checked).privacySensitive()
                                Spacer(minLength: 0)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .containerBackground(for: .widget) {
            LinearGradient(colors: [.mint.opacity(0.18), .cyan.opacity(0.04)], startPoint: .topLeading, endPoint: .bottomTrailing)
        }
    }
}

struct OrigamiWidget: Widget {
    static let kind = "OrigamiChecklistMedium"
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: Self.kind, intent: ChecklistConfiguration.self, provider: ListProvider()) { entry in
            ListView(entry: entry, importable: (entry.configurationIsAutomatic))
        }
        .configurationDisplayName("Origami Checklist")
        .description("Keep your next tasks on the desktop and check them off here.")
        .supportedFamilies([.systemMedium])
    }
}


// An explicit button is the only place that reads the app-specific pasteboard type.
// Ordinary clipboard text, including passwords, is never a candidate for import.
struct ImportOrigamiList: AppIntent {
    static var title: LocalizedStringResource = "Import copied Origami checklist"
    static var isDiscoverable: Bool = false

    @MainActor func perform() async throws -> some IntentResult {
        let store = UserDefaults.standard
        if let text = NSPasteboard.general.string(forType: .init(WidgetList.pasteboardType)),
           let list = WidgetList.imported(text) {
            store.set(list.text, forKey: "importedList")
            store.removeObject(forKey: "importProblem")
        } else {
            store.set("Copy for Widget first, or use Edit Widget → List.", forKey: "importProblem")
            throw ImportProblem()
        }
        return .result()
    }
    struct ImportProblem: LocalizedError {
        var errorDescription: String? { "Copy for Widget in Origami, or use Edit Widget → List." }
    }
}

struct FocusConfiguration: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Origami Focus"
    @Parameter(title: "What are you working on?", default: "Deep work") var subject: String
    @Parameter(title: "Minutes", default: 25, inclusiveRange: (1, 120)) var minutes: Int
}

struct FocusEntry: TimelineEntry {
    let date: Date
    let title: String
    let minutes: Int
    let end: Date?
    var key: String { "focus." + WidgetList(title: title, items: [String(minutes)]).key }
    init(_ title: String, _ minutes: Int, date: Date = .now) {
        self.title = title
        self.minutes = minutes
        self.date = date
        end = UserDefaults.standard.object(forKey: "focus." + WidgetList(title: title, items: [String(minutes)]).key) as? Date
    }
}

struct ToggleFocus: AppIntent {
    static var title: LocalizedStringResource = "Start or stop focus"
    static var isDiscoverable: Bool = false
    @Parameter(title: "Session") var key: String
    @Parameter(title: "Minutes") var minutes: Int
    init() {}
    init(_ entry: FocusEntry) { key = entry.key; minutes = entry.minutes }
    func perform() async throws -> some IntentResult {
        let defaults = UserDefaults.standard
        if let end = defaults.object(forKey: key) as? Date, end > .now {
            defaults.removeObject(forKey: key)
        } else {
            defaults.set(Date.now.addingTimeInterval(Double(minutes) * 60), forKey: key)
        }
        return .result()
    }
}

struct FocusProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> FocusEntry { FocusEntry("Deep work", 25) }
    func snapshot(for configuration: FocusConfiguration, in context: Context) async -> FocusEntry {
        FocusEntry(configuration.subject, configuration.minutes)
    }
    func timeline(for configuration: FocusConfiguration, in context: Context) async -> Timeline<FocusEntry> {
        let now = FocusEntry(configuration.subject, configuration.minutes)
        if let end = now.end, end > now.date {
            return Timeline(entries: [now, FocusEntry(now.title, now.minutes, date: end)], policy: .never)
        }
        return Timeline(entries: [now], policy: .never)
    }
}

struct FocusView: View {
    let entry: FocusEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.showsWidgetContainerBackground) private var hasBackground
    var body: some View {
        FocusFace(entry: entry, compact: family == .systemSmall, hasBackground: hasBackground)
    }
}

struct FocusFace: View {
    @ScaledMetric(relativeTo: .callout) private var scale: CGFloat = 1
    let entry: FocusEntry
    let compact: Bool
    let hasBackground: Bool
    var body: some View {
        let running = (entry.end ?? .distantPast) > entry.date
        let spacing = WidgetSpacing(scale: scale)
        VStack(alignment: .leading, spacing: spacing.gap(compact ? 6 : 10)) {
            HStack(spacing: spacing.gap(6)) {
                Image(systemName: running ? "timer" : "hourglass").widgetAccentable()
                Text(entry.title).lineLimit(1).privacySensitive()
                Spacer(minLength: 0)
            }.font(.callout)
            if let end = entry.end, running {
                Text(timerInterval: entry.date...end, countsDown: true)
                    .font(.system(size: compact ? 33 : 40, design: .rounded)).monospacedDigit()
                    .lineLimit(1).minimumScaleFactor(0.65)
                ProgressView(timerInterval: end.addingTimeInterval(-Double(entry.minutes) * 60)...end, countsDown: false) {
                    EmptyView()
                } currentValueLabel: { EmptyView() }
                .tint(.mint).accessibilityLabel("Time elapsed")
            } else {
                Text(entry.end == nil ? "\(entry.minutes) min" : "Done")
                    .font(.system(size: compact ? 31 : 40, design: .rounded)).monospacedDigit()
                    .lineLimit(1).minimumScaleFactor(0.68)
            }
            Spacer(minLength: 0)
            Button(intent: ToggleFocus(entry)) {
                HStack(spacing: spacing.gap(5)) {
                    Image(systemName: running ? "stop.fill" : "play.fill").font(.caption)
                    ViewThatFits(in: .horizontal) {
                        Text(running ? "Stop" : entry.end == nil ? "Start focus" : "Start again").fixedSize()
                        Text(running ? "Stop" : "Start")
                    }
                }
                .font(.callout).lineLimit(1).minimumScaleFactor(0.8)
                .frame(maxWidth: compact ? .infinity : 125, minHeight: 30)
                .background(.primary.opacity(0.16), in: Capsule())
            }.buttonStyle(.plain)
        }
        .padding(.trailing, compact || !hasBackground ? 0 : 132)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(hasBackground ? Color.white : Color.primary)
        .containerBackground(for: .widget) { FocusBackground(compact: compact) }
    }
}

struct FocusBackground: View {
    let compact: Bool
    var body: some View {
        LinearGradient(colors: [Color(red: 0.07, green: 0.21, blue: 0.25),
                                Color(red: 0.06, green: 0.09, blue: 0.17)],
                       startPoint: .topLeading, endPoint: .bottomTrailing)
            .overlay(alignment: .trailing) {
                if !compact, let art = PaperArt.image("study") {
                    Image(nsImage: art).resizable().scaledToFill()
                        .frame(width: 156).clipped()
                        .mask(LinearGradient(colors: [.clear, .black, .black], startPoint: .leading, endPoint: .trailing))
                }
            }
    }
}

struct FocusWidget: Widget {
    static let kind = "OrigamiFocusSmall"
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: Self.kind, intent: FocusConfiguration.self, provider: FocusProvider()) { entry in
            FocusView(entry: entry)
        }
        .configurationDisplayName("Origami Focus")
        .description("Start a timed session from your desktop. Edit its name and duration.")
        .supportedFamilies([.systemSmall])
    }
}

#if !CHECK_WIDGET_GALLERY
@main
#endif
struct OrigamiWidgets: WidgetBundle {
    var body: some Widget {
        SnapshotWidgets().body
        FocusWidget()
        OrigamiWidget()
    }
}

struct SnapshotWidgets: WidgetBundle {
    var body: some Widget {
        SnapshotWidget<Slot2>()
        SnapshotWidget<Slot1>()
        SnapshotWidget<Slot3>()
        SnapshotWidget<Slot4>()
    }
}

struct UpdateSnapshot: AppIntent {
    static var title: LocalizedStringResource = "Update Origami Snapshot"
    static var isDiscoverable: Bool = false
    @Parameter(title: "Slot") var slot: Int
    @Parameter(title: "Clear") var clear: Bool

    init() {}
    init(_ slot: Int, clear: Bool = false) { self.slot = slot; self.clear = clear }

    @MainActor func perform() async throws -> some IntentResult {
        let defaults = UserDefaults.standard
        let key = SnapshotItem.key(slot)
        if clear {
            defaults.removeObject(forKey: key)
        } else {
            do {
                let entry = try MetricTransfer.decode(NSPasteboard.general.data(forType: .init(MetricTransfer.pasteboardType)))
                defaults.set(try MetricTransfer.encode(entry), forKey: key)
            } catch {
                defaults.set(true, forKey: key + ".failed")
                WidgetCenter.shared.reloadTimelines(ofKind: SnapshotFiles.kind(slot))
                throw MetricTransfer.Invalid()
            }
        }
        defaults.removeObject(forKey: key + ".failed")
        WidgetCenter.shared.reloadTimelines(ofKind: SnapshotFiles.kind(slot))
        return .result()
    }
}

struct SnapshotItem: TimelineEntry {
    var date = Date()
    let slot: Int
    let value: AnswerEntry?
    let failed: Bool
    var gallery = false
    var vacantPreview: Bool { gallery && value == nil && !failed }
    var published = false
    var linked = false

    static func key(_ slot: Int) -> String { "origami.snapshot.\(slot)" }

    static func load(_ slot: Int, folder: URL? = nil) -> Self {
        do {
            if let publication = try SnapshotFiles.publication(slot, in: folder ?? SnapshotFiles.folder()) {
                return Self(slot: slot, value: publication.entry, failed: false, published: true, linked: publication.linked)
            }
        } catch {
            NSLog("Origami: cannot read published widget %@", error.localizedDescription)
            return Self(slot: slot, value: nil, failed: true, published: true)
        }
        let key = key(slot)
        let defaults = UserDefaults.standard
        let failed = defaults.bool(forKey: key + ".failed")
        guard let data = defaults.data(forKey: key) else { return Self(slot: slot, value: nil, failed: failed) }
        do { return Self(slot: slot, value: try MetricTransfer.decode(data), failed: failed) }
        catch { return Self(slot: slot, value: nil, failed: true) }
    }
}

struct SnapshotProvider: TimelineProvider {
    let slot: Int
    func placeholder(in context: Context) -> SnapshotItem {
        SnapshotItem(slot: slot, value: nil, failed: false, gallery: true)
    }
    func getSnapshot(in context: Context, completion: @escaping (SnapshotItem) -> Void) {
        var item = SnapshotItem.load(slot)
        item.gallery = context.isPreview
        completion(item)
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<SnapshotItem>) -> Void) {
        let item = SnapshotItem.load(slot)
        NSLog("Origami: timeline slot %ld, published %d, failed %d", slot, item.published ? 1 : 0, item.failed ? 1 : 0)
        if case .countdown = item.value?.visual {
            // Prepare future dates now so the count can change offline, without waking the app.
            let entries = SnapshotFiles.midnights(after: item.date).map { date in
                var next = item
                next.date = date
                return next
            }
            completion(Timeline(entries: [item] + entries, policy: .atEnd))
        } else {
            completion(Timeline(entries: [item], policy: .after(item.date.addingTimeInterval(1800))))
        }
    }
}

protocol SnapshotSlot { static var size: SlotSize { get } }
enum Slot1: SnapshotSlot { static let size = SlotSize.medium }
enum Slot2: SnapshotSlot { static let size = SlotSize.small }
enum Slot3: SnapshotSlot { static let size = SlotSize.large }
enum Slot4: SnapshotSlot { static let size = SlotSize.wide }

struct SnapshotWidget<Slot: SnapshotSlot>: Widget {
    private var slot: Int { Slot.size.slot }
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: SnapshotFiles.kind(slot), provider: SnapshotProvider(slot: slot)) { item in
            SlotWidgetView(item: item, size: Slot.size)
                .containerBackground(for: .widget) {
                    if item.vacantPreview { Color.secondary.opacity(0.08) }
                    else { SnapshotBackground(entry: item.value) }
                }
        }
        // Interpolated LocalizedStringKey traps while WidgetKit builds gallery descriptors.
        .configurationDisplayName(Text(verbatim: Slot.size.name))
        .description("Publish from Desktop widget in Origami. Each size has its own slot.")
        .supportedFamilies([Slot.size.family])
    }
}

private struct SlotWidgetView: View {
    @Environment(\.colorScheme) private var scheme
    let item: SnapshotItem
    let size: SlotSize

    var body: some View {
        Group {
            if item.vacantPreview {
                VacantSlotFace(size: size)
            } else if item.published && item.failed {
                Label("Can’t read slot \(item.slot). Publish again in Origami.", systemImage: "exclamationmark.triangle")
                    .font(.callout)
            } else if item.published, let value = item.value {
                WidgetFace(entry: value, linked: item.linked, size: size, now: item.date)
                    .privacySensitive()
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(item.failed ? "Copy again" : "Slot \(item.slot)").lineLimit(1)
                        Spacer()
                        if item.value != nil {
                            Button(intent: UpdateSnapshot(item.slot, clear: true)) { Image(systemName: "xmark.circle") }
                                .accessibilityLabel("Clear snapshot")
                            Button(intent: UpdateSnapshot(item.slot)) { Image(systemName: "square.and.arrow.down") }
                                .accessibilityLabel("Import copied snapshot")
                        }
                    }.font(.caption).buttonStyle(.plain)
                    if let value = item.value {
                        AnswerWidgetView(value)
                    } else {
                        Spacer(minLength: 0)
                        Text("Publish to slot \(item.slot) in Origami.").font(.callout)
                        Button(intent: UpdateSnapshot(item.slot)) { Label("Import", systemImage: "square.and.arrow.down") }
                            .font(.caption).help("Import a copied metric")
                    }
                }
            }
        }.foregroundStyle(item.vacantPreview ? Color.primary : Color.white)
            .environment(\.colorScheme, item.vacantPreview ? scheme : .dark)
    }
}
