import AppIntents
import SwiftUI
import WidgetKit

struct ChecklistConfiguration: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Origami Checklist"
    static var description = IntentDescription("Paste from Copy for Widget, or separate tasks with a | character.")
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

    init(_ text: String) {
        let list = WidgetList(text: text)
        self.list = list
        page = UserDefaults.standard.integer(forKey: "page." + list.key)
        done = ToggleTask.checked(list.key).intersection(list.items.indices)
    }
}

struct ListProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> ListEntry { ListEntry("") }
    func snapshot(for configuration: ChecklistConfiguration, in context: Context) async -> ListEntry {
        ListEntry(configuration.list ?? "")
    }
    func timeline(for configuration: ChecklistConfiguration, in context: Context) async -> Timeline<ListEntry> {
        Timeline(entries: [ListEntry(configuration.list ?? "")], policy: .never)
    }
}

struct ListView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ListEntry

    var body: some View {
        let list = entry.list
        let limit = family == .systemLarge ? 9 : 3
        VStack(alignment: .leading, spacing: 7) {
            HStack {
                Image(systemName: "checklist").foregroundStyle(.blue).widgetAccentable()
                Text(list.title).font(.body).lineLimit(1).privacySensitive()
                Spacer(minLength: 2)
                if list.items.count > limit {
                    Button(intent: NextPage(key: list.key)) {
                        Image(systemName: "chevron.right.circle")
                    }.buttonStyle(.plain).accessibilityLabel("Next checklist page")
                }
                if !list.items.isEmpty {
                    Text("\(entry.done.count)/\(list.items.count)").font(.caption2).monospacedDigit().foregroundStyle(.secondary)
                }
            }
            if list.items.isEmpty {
                Text("Choose Copy for Widget on a desktop card, then paste into Edit Widget → List.")
                    .font(.caption).foregroundStyle(.secondary).minimumScaleFactor(0.8)
            } else {
                ProgressView(value: Double(entry.done.count), total: Double(list.items.count))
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
        .containerBackground(.background, for: .widget)
    }
}

@main struct OrigamiWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "OrigamiChecklist", intent: ChecklistConfiguration.self, provider: ListProvider()) { entry in
            ListView(entry: entry)
        }
        .configurationDisplayName("Origami Checklist")
        .description("Keep your next tasks on the desktop and check them off here.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
