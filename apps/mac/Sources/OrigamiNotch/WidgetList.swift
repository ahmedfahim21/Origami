import Foundation
import SwiftUI
import Darwin
import CryptoKit
import OpenUIAppleWidgets

/// A checklist explicitly exported to WidgetKit or entered in Edit Widget.
struct WidgetList: Equatable {
    static let pasteboardType = "app.origami.checklist"
    static func imported(_ raw: String) -> WidgetList? {
        guard raw.utf16.count <= 32_000 else { return nil }
        let list = WidgetList(text: raw)
        return (1...96).contains(list.items.count) ? list : nil
    }

    let title: String
    let items: [String]

    init(title: String, items: [String]) {
        self.title = title
        self.items = items
    }

    init(text: String) {
        let parts = text.components(separatedBy: " :: ")
        let hasTitle = parts.count > 1
        let title = hasTitle ? parts[0].trimmingCharacters(in: .whitespacesAndNewlines) : ""
        self.title = title.isEmpty ? "Checklist" : title
        let body = parts.dropFirst(hasTitle ? 1 : 0).joined(separator: " :: ")
        items = body.split { $0 == "|" || $0.isNewline }
            .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    var text: String {
        func clean(_ value: String) -> String {
            value.replacingOccurrences(of: "|", with: "｜").replacingOccurrences(of: " :: ", with: " ∷ ")
                .split(whereSeparator: \.isNewline).joined(separator: " ")
        }
        return clean(title) + " :: " + items.map(clean).joined(separator: " | ")
    }

    /// Independent progress for different lists. No source text in extension defaults.
    var key: String { SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined() }

    func visible(done: Set<Int>, limit: Int, page: Int = 0) -> [Int] {
        guard !items.isEmpty, limit > 0 else { return [] }
        let order = items.indices.filter { !done.contains($0) } + items.indices.filter { done.contains($0) }
        let pages = (items.count + limit - 1) / limit
        return Array(order.dropFirst((max(0, page) % pages) * limit).prefix(limit))
    }
}

/// Shared with the sandboxed extension. Never persist arbitrary pasteboard bytes.
enum MetricTransfer {
    static let pasteboardType = "app.origami.snapshot"
    struct Invalid: LocalizedError {
        var errorDescription: String? { "Choose Copy Snapshot in Origami, then import again." }
    }

    static func encode(_ entry: AnswerEntry) throws -> Data {
        try entry.visual?.validate()
        let data = try JSONEncoder().encode(entry)
        guard data.count <= 8192, valid(entry) else { throw Invalid() }
        return data
    }

    static func decode(_ data: Data?) throws -> AnswerEntry {
        guard let data, data.count <= 8192 else { throw Invalid() }
        let entry = try JSONDecoder().decode(AnswerEntry.self, from: data)
        guard valid(entry) else { throw Invalid() }
        return entry
    }

    @MainActor static func copy(_ entry: AnswerEntry, to pasteboard: NSPasteboard = .general) throws {
        let data = try encode(entry)
        pasteboard.clearContents()
        guard pasteboard.setData(data, forType: .init(pasteboardType)) else {
            throw CocoaError(.fileWriteUnknown)
        }
    }

    private static func valid(_ entry: AnswerEntry) -> Bool {
        func clean(_ text: String, _ limit: Int) -> Bool {
            text.count <= limit && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
                text.rangeOfCharacter(from: .controlCharacters) == nil
        }
        func validMetric(_ metric: AnswerEntry.Metric) -> Bool {
            clean(metric.label, 30) && clean(metric.value, 28)
        }
        return clean(entry.title, 500) && validMetric(entry.primary)
            && (entry.secondary.map(validMetric) ?? true) && entry.primary.label != entry.secondary?.label
    }
}

enum PaperArt {
    static func asset(_ text: String) -> String {
        let words = text.lowercased()
        if words.contains(#/\b(cricket|ipl|ranji|t20|odi)\b/#) { return "cricket" }
        if words.contains(#/\b(flats?|apartments?|housing|house hunting|bhk|\d+bhk|real estate|home loans?)\b/#) { return "housing" }
        if words.contains(#/\b(cars?|hatchbacks?|sedans?|suvs?|evs?|test drives?)\b/#) { return "car" }
        if words.contains(#/\b(gardens?|gardening|houseplants?|plant care|balcony plants|watering)\b/#) { return "garden" }
        if words.contains(#/\b(weddings?|shaadi|sangeet|mehendi)\b/#) { return "wedding" }
        if words.contains(#/\b(movies?|films?|cinema|bollywood|tollywood)\b/#) { return "cinema" }
        if words.contains(#/\b(astronomy|stargazing|telescopes?|solar system|planets?)\b/#) { return "astronomy" }
        if words.contains(#/\b(cameras?|photography|dslr|mirrorless)\b/#) { return "camera" }
        if words.contains(#/\b(bengaluru|bangalore|indiranagar)\b/#) { return "bengaluru" }
        if words.contains("jaipur") { return "jaipur" }
        if words.contains(#/\b(phones?|iphone|samsung|galaxy|pixel|laptops?|macbook|storage|battery)\b/#) { return "technology" }
        if words.contains(#/\b(colleges?|iit|nit|bits|campus|tuition|admission)\b/#) { return "campus" }
        if words.contains(#/\b(study|exams?|prep|interview|revision|lessons?|quiz|flashcards?|learn)\b/#) { return "study" }
        if words.contains(#/\b(flights?|trains?|hotels?|trips?|travel|packing|weekend|itinerary|departure)\b/#) { return "travel" }
        if words.contains(#/\b(expenses?|budget|savings|total|balance|cost|bills?|price|invoices?)\b/#) { return "budget" }
        if words.contains(#/\b(meals?|recipes?|food|cooking|dinner|lunch)\b/#) { return "food" }
        if words.contains(#/\b(gym|workouts?|fitness|runs?|steps|reps)\b/#) { return "fitness" }
        if words.contains(#/\b(music|playlist|songs?|guitar|piano)\b/#) { return "music" }
        if words.contains(#/\b(kannada|market|groceries)\b/#) { return "market" }
        return "work"
    }

    static func image(_ asset: String) -> NSImage? {
        if let url = Bundle.main.url(forResource: asset, withExtension: "jpg") { return NSImage(byReferencing: url) }
        #if DEBUG
        // SwiftPM previews run without the packaged artwork.
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        return NSImage(contentsOf: root.appending(path: "../../../web/public/art/" + asset + ".webp").standardizedFileURL)
        #else
        return nil
        #endif
    }
}

struct PaperBanner: View {
    let asset: String
    var body: some View {
        if let picture = PaperArt.image(asset) {
            Color.clear.overlay { Image(nsImage: picture).resizable().scaledToFill() }
                .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
                .accessibilityHidden(true)
        }
    }
}

struct SnapshotBackground: View {
    let entry: AnswerEntry?
    var body: some View {
        switch entry?.visual {
        case .progress:
            LinearGradient(colors: [Color(red: 0.29, green: 0.2, blue: 0.65), Color(red: 0.15, green: 0.1, blue: 0.39)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
        case .countdown:
            LinearGradient(colors: [Color(red: 0.7, green: 0.1, blue: 0.3), Color(red: 0.43, green: 0.04, blue: 0.23)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: "calendar").resizable().scaledToFit().foregroundStyle(.white.opacity(0.08))
                        .rotationEffect(.degrees(-15)).offset(x: 33, y: 28)
                }.clipped().accessibilityHidden(true)
        default: illustrated
        }
    }

    private var illustrated: some View {
        let asset = PaperArt.asset([entry?.title, entry?.primary.label, entry?.secondary?.label].compactMap { $0 }.joined(separator: " "))
        return Color(red: 0.1, green: 0.12, blue: 0.18).overlay {
            if let art = PaperArt.image(asset) {
                Image(nsImage: art).resizable().scaledToFill()
                    .overlay(LinearGradient(colors: [.black.opacity(0.56), .clear, .black.opacity(0.8)], startPoint: .top, endPoint: .bottom))
                    .overlay(LinearGradient(colors: [.black.opacity(0.54), .clear], startPoint: .leading, endPoint: .trailing))
            }
        }.overlay(.black.opacity(entry?.visual != nil ? 0.36 : 0)).clipped().accessibilityHidden(true)
    }
}

/// The extension is granted read-only access to this directory, never to the
/// host's saved apps, source bindings or web session.
enum SnapshotFiles {
    static let slots = SlotSize.allCases.map(\.slot).sorted()

    static func midnights(after now: Date, calendar: Calendar = .current) -> [Date] {
        let today = calendar.startOfDay(for: now)
        return (1...7).compactMap { offset in
            calendar.date(byAdding: .day, value: offset, to: today).map { calendar.startOfDay(for: $0) }
        }
    }

    // WidgetKit batches all cached sizes of a kind. A retired small Slot 1
    // otherwise rejects the entire medium reload. Storage stays keyed by slot.
    static func kind(_ slot: Int) -> String {
        slot == SlotSize.medium.slot ? "OrigamiSlot1Medium" : "OrigamiSnapshot\(slot)"
    }

    // Mode travels atomically with the approved values. The extension never reads row IDs.
    struct Publication: Codable {
        let entry: AnswerEntry
        let linked: Bool

        init(entry: AnswerEntry, linked: Bool) {
            self.entry = entry
            self.linked = linked
        }

        private enum DraftKey: CodingKey { case visual }

        init(from decoder: Decoder) throws {
            let fields = try decoder.container(keyedBy: CodingKeys.self)
            guard fields.contains(.entry) else {
                self.init(entry: try AnswerEntry(from: decoder), linked: false)
                return
            }
            let value = try fields.decode(AnswerEntry.self, forKey: .entry)
            let linked = try fields.decode(Bool.self, forKey: .linked)
            // Preserve slots published by the preview that stored the drawing beside the entry.
            let draft = try decoder.container(keyedBy: DraftKey.self)
            if value.visual == nil, let visual = try draft.decodeIfPresent(AnswerVisual.self, forKey: .visual) {
                try visual.validate()
                self.init(entry: AnswerEntry(date: value.date, title: value.title, primary: value.primary,
                                             secondary: value.secondary, visual: visual), linked: linked)
            } else {
                self.init(entry: value, linked: linked)
            }
        }
    }

    static func folder() throws -> URL {
        guard let path = getpwuid(getuid())?.pointee.pw_dir else { throw CocoaError(.fileNoSuchFile) }
        return URL(fileURLWithPath: String(cString: path), isDirectory: true)
            .appending(path: "Library/Application Support/app.origami.notch/Published/")
    }

    static func file(_ slot: Int, in folder: URL) throws -> URL {
        guard slots.contains(slot) else { throw MetricTransfer.Invalid() }
        return folder.appending(path: "slot-\(slot).json")
    }

    static func read(_ slot: Int, in folder: URL) throws -> AnswerEntry? {
        try publication(slot, in: folder)?.entry
    }

    static func publication(_ slot: Int, in folder: URL) throws -> Publication? {
        let url = try file(slot, in: folder)
        do {
            let data = try Data(contentsOf: url)
            let value = try JSONDecoder().decode(Publication.self, from: data)
            _ = try MetricTransfer.encode(value.entry)
            return value
        } catch CocoaError.fileReadNoSuchFile { return nil }
    }

    static func publish(_ entry: AnswerEntry?, slot: Int, in folder: URL, linked: Bool = false) throws {
        let file = try file(slot, in: folder)
        if let entry {
            _ = try MetricTransfer.encode(entry)
            let data = try JSONEncoder().encode(Publication(entry: entry, linked: linked))
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            try data.write(to: file, options: .atomic)
        } else if FileManager.default.fileExists(atPath: file.path) {
            try FileManager.default.removeItem(at: file)
        }
    }
}
