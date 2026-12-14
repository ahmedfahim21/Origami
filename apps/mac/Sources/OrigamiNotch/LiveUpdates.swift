import AppKit
import SwiftUI
import WidgetKit
import OpenUIAppleWidgets

struct LiveContext: Codable, Equatable {
    struct Source: Codable, Equatable, Identifiable {
        let id: String
        let title: String
        let app: String
        let url: String
        var bundle: String?
        var tabKey: String?

        // Never follow an empty title, a capture, a selection or an unverified browser window.
        func approved() -> Self? {
            guard let scheme = URL(string: url)?.scheme else { return nil }
            if app.isEmpty { return ["http","https"].contains(scheme) ? self : nil }
            guard scheme == "origami-window", title != app, !title.isEmpty, title != "Selected text",
                  !title.hasPrefix("Selection in "), !title.hasPrefix("Picture from "), app != FileSource.label else { return nil }
            let apps = NSWorkspace.shared.runningApplications.filter { $0.localizedName == app }
            guard apps.count == 1, let id = apps.first?.bundleIdentifier else { return nil }
            var result = self
            result.bundle = id
            result.tabKey = nil
            if ScreenReader.browsers[id] != nil {
                guard let key = BrowserPage.registered(id, title) else { return nil }
                result.tabKey = key
            }
            return result
        }
    }

    let appId: String
    let itemIds: [String]
    let sources: [Source]
    var progress: Progress? = nil

    struct Progress: Codable, Equatable {
        let current: Int
        let total: Int
        enum Unit: String, Codable { case problems, topics, days, daysPercent }
        var unit: Unit? = nil
        var alternatives: [Progress]? = nil

        var label: String {
            switch unit {
            case .problems: "Problems done"
            case .topics: "Topics mastered"
            case .days, .daysPercent: "Days done"
            case nil: "Completed"
            }
        }
        var metrics: [Progress] { [self] + (alternatives ?? []) }

        func metric(_ label: String) throws -> Progress {
            let matches = metrics.filter { $0.label == label }
            guard matches.count == 1 else {
                throw CardDocument.DocumentError(message: "This plan no longer shows “\(label)”. Choose a widget metric again.")
            }
            return matches[0]
        }

        func entry(title: String) throws -> AnswerEntry {
            guard (1...1_000_000).contains(total), (0...total).contains(current),
                  unit != .daysPercent || total == 100 else {
                throw CardDocument.DocumentError(message: "The plan reported an invalid task count.")
            }
            // A rounded percentage isn't an exact count of days.
            if unit == .daysPercent {
                return AnswerEntry(date: .now, title: title, primary: .init(label: label, value: "\(current)%"))
            }
            let heading = unit == nil ? title : String("\(label) · \(title)".prefix(100))
            return AnswerEntry(date: .now, title: heading,
                               primary: .init(label: label, value: "\(current) of \(total)"),
                               secondary: .init(label: "Remaining", value: String(total - current)),
                               visual: .progress(current: current, total: total))
        }
    }
}

struct WidgetLink: Codable, Equatable {
    let appId: String
    let rowId: String
    let title: String
    let primary: String
    let secondary: String?
    struct ChartRow: Codable, Equatable {
        let id: String
        let name: String
    }
    var chartRows: [ChartRow]? = nil
    var followsPlan: Bool? = nil

    /// Re-read only the options and metric approved at publish time, in their original order.
    @MainActor func refreshed(_ card: DesktopCard) throws -> AnswerEntry {
        if followsPlan == true {
            guard card.kind == .plan, card.live?.appId == appId, let progress = card.live?.progress else {
                throw CardDocument.DocumentError(message: "Open this plan to update its task count.")
            }
            return try progress.metric(primary).entry(title: title)
        }
        guard let chartRows else { return try resolve(card) }
        let changed = CardDocument.DocumentError(message: "The comparison changed. Review the chart again.")
        guard let live = card.live, live.appId == appId, card.kind == .decide,
              Set(live.itemIds).count == live.itemIds.count else { throw changed }
        let rows = try chartRows.map { ref in
            guard let i = live.itemIds.firstIndex(of: ref.id), card.rows.indices.contains(i),
                  card.rows[i].name == ref.name else { throw changed }
            return card.rows[i]
        }
        let approved = DesktopCard(title: title, kind: .decide, rows: rows)
        guard let series = ComparisonSeries.make(approved).first(where: { $0.label == primary }),
              series.points.count == rows.count else { throw changed }
        return series.summary(title: title)
    }

    @MainActor func resolve(_ card: DesktopCard) throws -> AnswerEntry {
        guard let live = card.live, live.appId == appId,
              let index = live.itemIds.firstIndex(of: rowId), card.rows.indices.contains(index),
              card.rows[index].name == title else {
            throw CardDocument.DocumentError(message: "The linked row changed. Choose the widget values again.")
        }
        let doc = try CardDocument(card, done: [])
        return try doc.snapshot(row: index).entry(primary: primary, secondary: secondary)
    }
}

@MainActor final class LiveUpdates: ObservableObject {
    static let shared = LiveUpdates()
    static let updated = Notification.Name("OrigamiReviewedCardUpdated")
    struct Settings: Codable, Equatable {
        var watches: [String: [LiveContext.Source]] = [:]
        var widgets: [Int: WidgetLink] = [:]
        var apps: Set<String> { Set(watches.keys).union(widgets.values.map(\.appId)) }
    }
    struct Reply: Decodable {
        let error: String?
        let warnings: [String]?
        let card: DesktopCard?
        let unchanged: Bool?
        let revision: String?
    }

    @Published private(set) var settings = Settings()
    // Every writer (including automatic refresh) goes through the main actor.
    // Compare by revision, since two different plans can have the same title.
    struct Slots: Equatable {
        private var versions: [Int: UUID] = [:]
        mutating func changed(_ slot: Int) { versions[slot] = UUID() }
        func matches(_ other: Slots, slot: Int) -> Bool { versions[slot] == other.versions[slot] }

        func check(_ reviewed: Slots, slot: Int) throws {
            guard matches(reviewed, slot: slot) else {
                throw CardDocument.DocumentError(message: "Slot \(slot) changed. Check its new contents before replacing it.")
            }
        }
    }
    @Published private(set) var slots = Slots()
    @Published private(set) var status: [String: String] = [:]
    @Published private(set) var working = Set<String>()
    @Published private(set) var problem: String?
    private(set) var owner: String?
    private var timer: Timer?
    private var configured = false
    private var revisions: [String: String] = [:]
    private var lastRead: [String: Date] = [:]
    private var session = UUID()
    var run: (([String: Any]) async throws -> Reply)?
    private let reader = ScreenReader()

    func setAccount(_ next: String?) {
        guard !configured || next != owner || problem != nil else { return }
        configured = true
        timer?.invalidate()
        session = UUID()
        working.removeAll()
        pending.removeAll()
        forced.removeAll()
        lastRead.removeAll()
        revisions.removeAll()
        status.removeAll()
        settings = Settings()
        owner = next
        problem = nil
        do {
            let folder = try SnapshotFiles.folder()
            if let previous = UserDefaults.standard.array(forKey: "accountSnapshotSlots") as? [Int], !previous.isEmpty,
               next == nil || next != UserDefaults.standard.string(forKey: "accountSnapshotOwner") {
                for slot in previous {
                    try SnapshotFiles.publish(nil, slot: slot, in: folder)
                    slots.changed(slot)
                    WidgetCenter.shared.reloadTimelines(ofKind: SnapshotFiles.kind(slot))
                }
                UserDefaults.standard.removeObject(forKey: "accountSnapshotSlots")
                UserDefaults.standard.removeObject(forKey: "accountSnapshotOwner")
            }
            guard let next else { return }
            if let data = UserDefaults.standard.data(forKey: "updates." + next) {
                settings = try JSONDecoder().decode(Settings.self, from: data)
            }
            timer = Timer.scheduledTimer(withTimeInterval: 120, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.tick() }
            }
            tick()
        } catch { report(error) }
    }

    private func report(_ error: Error) {
        problem = error.localizedDescription
        log("Origami: updating Mac settings failed: \(error)")
    }

    private func save(_ next: Settings) throws {
        guard let owner, problem == nil else { throw URLError(.userAuthenticationRequired) }
        UserDefaults.standard.set(try JSONEncoder().encode(next), forKey: "updates." + owner)
        settings = next
    }

    func watch(_ appId: String, _ sources: [LiveContext.Source]) {
        do {
            var next = settings
            next.watches[appId] = sources.isEmpty ? nil : sources
            try save(next)
            status[appId] = sources.isEmpty ? "Automatic source refresh is off." : "Checking sources…"
            lastRead[appId] = nil
            if !sources.isEmpty { refresh(appId, force: true) }
        } catch { report(error) }
    }

    func stop(_ id: String) {
        do {
            for (slot, link) in settings.widgets where link.appId == id { try publish(nil, slot: slot, link: nil) }
            watch(id, [])
        } catch { report(error) }
    }

    func publish(_ entry: AnswerEntry?, slot: Int, link: WidgetLink?) throws {
        var next = settings
        if let old = next.widgets[slot] { revisions[old.appId] = nil }
        if let link { revisions[link.appId] = nil }
        next.widgets[slot] = link
        if problem != nil || (link != nil && owner == nil) { throw URLError(.userAuthenticationRequired) }
        try SnapshotFiles.publish(entry, slot: slot, in: SnapshotFiles.folder(), linked: link != nil)
        if owner != nil { try save(next) }
        UserDefaults.standard.set(Array(next.widgets.keys), forKey: "accountSnapshotSlots")
        UserDefaults.standard.set(owner, forKey: "accountSnapshotOwner")
        slots.changed(slot)
        WidgetCenter.shared.reloadTimelines(ofKind: SnapshotFiles.kind(slot))
    }

    private func tick() {
        for id in settings.apps {
            if settings.widgets.values.contains(where: { $0.appId == id }) || due(id) { refresh(id) }
        }
    }

    private func due(_ id: String) -> Bool {
        Date.now.timeIntervalSince(lastRead[id] ?? .distantPast) >= 15 * 60
    }

    func controlsSaved(_ id: String) {
        guard settings.widgets.values.contains(where: { $0.appId == id }) else { return }
        if working.contains(id) { pending.insert(id) }
        else { refresh(id, controlsOnly: true) }
    }

    private var pending = Set<String>()
    private var forced = Set<String>()
    func refresh(_ id: String, force: Bool = false, controlsOnly: Bool = false) {
        guard let owner, let run, settings.apps.contains(id) else { return }
        guard working.insert(id).inserted else {
            if force { forced.insert(id) }
            return
        }
        let generation = session
        let old = settings
        let requested = slots
        let sources = !controlsOnly && (force || due(id)) ? settings.watches[id, default: []] : []
        if !sources.isEmpty {
            lastRead[id] = .now
            status[id] = "Checking sources…"
        }
        Task {
            defer {
                if generation == session {
                    working.remove(id)
                    let saved = pending.remove(id) != nil
                    if forced.remove(id) != nil { refresh(id, force: true) }
                    else if saved { controlsSaved(id) }
                }
            }
            do {
                let lines = await reader.approvedLines(sources, automatic: !force)
                guard generation == session, old.watches[id] == settings.watches[id] else { return }
                let input = sources.compactMap { source -> [String: Any]? in
                    guard source.app.isEmpty || lines[source.id] != nil else { return nil }
                    var ref: [String: Any] = ["id": source.id, "url": source.url]
                    if let text = lines[source.id] { ref["lines"] = text }
                    return ref
                }
                var request: [String: Any] = ["owner": owner, "id": id, "sources": input]
                if !force && sources.isEmpty, let revision = revisions[id] { request["since"] = revision }
                let reply = try await run(request)
                guard generation == session, old.watches[id] == settings.watches[id] else { return }
                if pending.contains(id) || (reply.unchanged == true && request["since"] != nil) { return }
                guard let card = reply.card, card.live?.appId == id, let warnings = reply.warnings else {
                    throw CardDocument.DocumentError(message: reply.error ?? "Invalid update response.")
                }
                NotificationCenter.default.post(name: Self.updated, object: card)
                var issues = warnings
                for source in sources where !source.app.isEmpty && lines[source.id] == nil {
                    if source.tabKey == nil {
                        issues.append("Reopen " + source.title + " in " + source.app + " to refresh it.")
                        continue
                    }
                    if source.bundle == BraveRead.bundle {
                        issues.append("Keep the original Brave tab in its front window. Automatic reads pause while you use Brave. Choose Check now to retry.")
                        continue
                    }
                    issues.append("Couldn’t read \(source.title). Keep one copy of this page in the front browser window. Close duplicate tabs.")
                }
                for (slot, link) in old.widgets.sorted(by: { $0.key < $1.key }) where link.appId == id && link == settings.widgets[slot] {
                    guard slots.matches(requested, slot: slot) else {
                        pending.insert(id)
                        continue
                    }
                    do {
                        let updated = try link.refreshed(card)
                        let publication = try SnapshotFiles.publication(slot, in: SnapshotFiles.folder())
                        let previous = publication?.entry
                        if publication?.linked != true || previous?.visual != updated.visual || previous?.title != updated.title || previous?.primary != updated.primary || previous?.secondary != updated.secondary {
                            try publish(updated, slot: slot, link: link)
                        }
                    } catch {
                        log("Origami: widget slot \(slot) refresh failed: \(error)")
                        issues.append("Slot \(slot): \(error.localizedDescription)")
                    }
                }
                if !pending.contains(id), old.widgets == settings.widgets {
                    revisions[id] = issues.isEmpty ? reply.revision : nil
                }
                if !issues.isEmpty || !sources.isEmpty || settings.watches[id] == nil {
                    status[id] = issues.isEmpty ? "Checked " + Date.now.formatted(date: .omitted, time: .shortened) : issues.joined(separator: " · ")
                }
            } catch {
                guard generation == session else { return }
                log("Origami: refresh failed: \(error)")
                status[id] = error.localizedDescription
            }
        }
    }
}

struct UpdateEditor: View {
    let live: LiveContext
    @ObservedObject var updates = LiveUpdates.shared
    @State private var selected = Set<String>()
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Keep this app up to date").font(.title2)
            Text("About every 15 minutes while Origami runs, send the selected pages or matching open window text for extraction. Changed content uses your allowance. Sharing pauses updates.")
                .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(live.sources) { source in
                        let approved = source.approved()
                        let available = approved != nil
                        Toggle(isOn: Binding(get: { selected.contains(source.id) }, set: { value in
                            if value { selected.insert(source.id) } else { selected.remove(source.id) }
                        })) {
                            VStack(alignment: .leading) {
                                Text(source.title).lineLimit(1)
                                Text(source.app.isEmpty ? source.url : source.app + (approved?.bundle == BraveRead.bundle ? " · Briefly selects this tab, then returns" : approved?.tabKey != nil ? " · Same tab on this Mac" : available ? " · Exact window title" : " · Unavailable"))
                                    .font(.caption).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
                            }
                        }.disabled(!available && !selected.contains(source.id))
                    }
                    if live.sources.isEmpty { Text("Selections, screenshots and imported files are one-time captures.") }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
            if let message = updates.problem ?? updates.status[live.appId] { Text(message).font(.callout).textSelection(.enabled) }
            HStack {
                if updates.working.contains(live.appId) { ProgressView().controlSize(.small) }
                if updates.settings.apps.contains(live.appId) {
                    Button("Check now") { updates.refresh(live.appId, force: true) }
                    Button("Stop all updates") { updates.stop(live.appId); selected.removeAll() }
                }
                Spacer()
                Button(selected.isEmpty && updates.settings.watches[live.appId] != nil ? "Stop reading sources" : "Save and refresh") {
                    updates.watch(live.appId, live.sources.filter { selected.contains($0.id) }.compactMap { $0.approved() })
                }.buttonStyle(.borderedProminent)
                    .disabled((selected.isEmpty && updates.settings.watches[live.appId] == nil) ||
                              live.sources.contains { selected.contains($0.id) && $0.approved() == nil })
            }.disabled(updates.working.contains(live.appId))
        }
        .onAppear { selected = Set(updates.settings.watches[live.appId, default: []].map(\.id)) }
    }
}
