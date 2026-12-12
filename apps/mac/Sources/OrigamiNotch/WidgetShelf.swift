import Foundation

/// Only explicitly added widgets are saved. Values and checkmarks stay on this Mac.
/// Account widgets are restored after the same user signs in. Local lists work offline.
struct SavedWidget: Identifiable, Codable, Equatable {
    let id: UUID
    let owner: String?
    var card: DesktopCard
    var done: Set<Int>
    var pinned = true
    var frame: CGRect?

    init(card: DesktopCard, owner: String?) {
        id = UUID()
        self.owner = owner
        self.card = card
        done = card.initiallyDone
    }

    func isVisible(to user: String?) -> Bool { owner == nil || owner == user }
}

struct WidgetShelf {
    let file: URL
    private(set) var widgets: [SavedWidget] = []

    init(file: URL) throws {
        self.file = file
        guard FileManager.default.fileExists(atPath: file.path) else { return }
        let loaded = try JSONDecoder().decode([SavedWidget].self, from: Data(contentsOf: file))
        guard Set(loaded.map(\.id)).count == loaded.count,
              loaded.allSatisfy({ (1...96).contains($0.card.rows.count) && $0.done.isSubset(of: $0.card.rows.indices) }) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        widgets = loaded
    }

    /// Keep the last saved state if a write fails. A corrupt file must never be replaced with an empty one.
    mutating func save(_ widget: SavedWidget) throws {
        var next = widgets
        if let i = next.firstIndex(where: { $0.id == widget.id }) {
            next[i] = widget
        } else {
            next.append(widget)
        }
        try commit(next)
    }

    mutating func remove(_ id: UUID) throws {
        try commit(widgets.filter { $0.id != id })
    }

    private mutating func commit(_ next: [SavedWidget]) throws {
        let folder = file.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let data = try JSONEncoder().encode(next)
        try data.write(to: file, options: .atomic)
        widgets = next
    }
}
