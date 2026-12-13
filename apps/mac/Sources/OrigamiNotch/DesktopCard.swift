import SwiftUI

struct DesktopCard: Codable, Equatable {
    enum Kind: String, Codable { case plan, decide, learn }
    struct Detail: Codable, Equatable {
        let label: String
        let value: String
    }
    struct Row: Codable, Equatable {
        let name: String
        let details: [Detail]
    }
    let title: String
    let kind: Kind
    let rows: [Row]
    var live: LiveContext? = nil
    var proposedDate: Date? = nil
    var openWidget = false
    // Imported completion belongs to the local card. A page message cannot set it.
    private(set) var initiallyDone: Set<Int> = []
    private enum CodingKeys: CodingKey { case title, kind, rows, live }

    enum InputError: LocalizedError {
        case empty, tooLong
        var errorDescription: String? {
            switch self {
            case .empty: return "Select or copy some text first. Use one line per item."
            case .tooLong: return "Choose up to 96 lines and 32,000 characters for a desktop card."
            }
        }
    }

    static func checklist(_ text: String, title: String = "Checklist") throws -> DesktopCard {
        guard text.utf16.count <= 32_000 else { throw InputError.tooLong }
        var rows: [Row] = []
        var checked: Set<Int> = []
        for line in text.split(whereSeparator: \.isNewline) {
            let item = line.trimmingCharacters(in: .whitespaces)
            let prefix = item.prefixMatch(of: #/(?:(?:[-*•]|\d+[.)])\s+)?(?:([☐☑✓✔]|\[[ xX]\])(?:\s+|$))?/#)
            let name = String(item[(prefix?.range.upperBound ?? item.startIndex)...])
            guard !name.isEmpty else { continue }
            guard rows.count < 96 else { throw InputError.tooLong }
            if let marker = prefix?.output.1, marker != "[ ]", marker != "☐" {
                checked.insert(rows.count)
            }
            rows.append(Row(name: name, details: []))
        }
        guard !rows.isEmpty else { throw InputError.empty }
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        var card = DesktopCard(title: trimmed.isEmpty ? "Checklist" : trimmed, kind: .plan, rows: rows)
        card.initiallyDone = checked
        return card
    }

    func remaining(_ done: Set<Int>) -> WidgetList {
        WidgetList(title: title, items: rows.indices.filter { !done.contains($0) }.map { rows[$0].name })
    }

    func summary(_ done: Set<Int>) -> String {
        ([title] + rows.enumerated().map { index, row in
            let prefix = kind == .plan ? (done.contains(index) ? "☑ " : "☐ ") : ""
            return prefix + ([row.name] + row.details.map { $0.label + " " + $0.value }).joined(separator: " · ")
        }).joined(separator: "\n")
    }
}

/// A card is a local snapshot. Checking off a task never modifies a generated app's private state.
@MainActor final class CardWindows: NSObject, NSWindowDelegate {
    static let shared = CardWindows()
    private var panels: [UUID: NSPanel] = [:]
    private var reviews: [NSWindow: String] = [:]
    private var shelf: WidgetShelf?
    private var account: String?
    private var cascade = NSPoint.zero
    private var terminating = false
    var count: Int { panels.count }

    func restore() {
        do {
            let url = URL.applicationSupportDirectory.appending(path: "app.origami.notch/widgets.json")
            shelf = try WidgetShelf(file: url)
            setAccount(nil)
        } catch { report(error) }
    }

    func setAccount(_ user: String?) {
        for (window, owner) in reviews where !owner.isEmpty && owner != user { window.close() }
        account = user
        guard let shelf else { return }
        for widget in shelf.widgets {
            if widget.isVisible(to: user) {
                if panels[widget.id] == nil { present(widget) }
            } else {
                panels.removeValue(forKey: widget.id)?.close()
            }
        }
    }

    /// An ephemeral review can be opened directly from the notch, without saving a floating card.
    @discardableResult func review(_ card: DesktopCard, fromAccount: Bool) -> Bool {
        guard !fromAccount || account != nil else {
            report(URLError(.userAuthenticationRequired))
            return false
        }
        let window = NSWindow(contentRect: .zero, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = card.openWidget ? "Desktop widget" : "Review and export"
        window.isReleasedWhenClosed = false
        window.isRestorable = false
        window.delegate = self
        // Closing a standalone review otherwise lets AppKit choose a sibling
        // library window, losing the context that opened the editor.
        let source = NSApp.keyWindow
        let view = NSHostingView(rootView: CardExportSheet(card: card, done: card.initiallyDone) { [weak window, weak source] in
            window?.close()
            if let source, source.windowController is WorkspaceWindow,
               source.isVisible, !source.isMiniaturized {
                source.makeKeyAndOrderFront(nil)
            }
        })
        window.contentView = view
        window.setContentSize(CardExportSheet.preferredSize)
        window.center()
        reviews[window] = fromAccount ? account : ""
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
        return true
    }

    @discardableResult func show(_ card: DesktopCard, fromAccount: Bool = false) -> Bool {
        guard !fromAccount || account != nil else {
            report(URLError(.userAuthenticationRequired))
            return false
        }
        do {
            let widget = SavedWidget(card: card, owner: fromAccount ? account : nil)
            guard shelf != nil else { throw CocoaError(.fileReadUnknown) }
            try shelf?.save(widget)
            present(widget)
            return true
        } catch {
            report(error)
            return false
        }
    }

    private func update(_ id: UUID, change: (inout SavedWidget) -> Void) {
        guard var item = shelf?.widgets.first(where: { $0.id == id }) else { return }
        let previous = item
        change(&item)
        guard item != previous else { return }
        do { try shelf?.save(item) } catch { report(error) }
    }

    private func report(_ error: Error) {
        log("Origami: could not save or restore widgets: \(error)")
        let alert = NSAlert(error: error)
        alert.messageText = "Couldn’t save or restore floating windows"
        alert.runModal()
    }

    private func present(_ widget: SavedWidget) {
        let card = widget.card
        let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 356, height: 308),
                            styleMask: [.titled, .closable, .resizable, .fullSizeContentView, .nonactivatingPanel],
                            backing: .buffered, defer: false)
        panel.title = card.title
        panel.titleVisibility = .hidden
        panel.titlebarAppearsTransparent = true
        panel.isReleasedWhenClosed = false
        panel.isMovableByWindowBackground = true
        panel.hidesOnDeactivate = false
        panel.level = widget.pinned ? .floating : .normal
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.contentView = NSHostingView(rootView: CardView(card: card, checked: widget.done, pinned: widget.pinned, setFloating: { [weak self, weak panel] pinned in
            panel?.level = pinned ? .floating : .normal
            self?.update(widget.id) { $0.pinned = pinned }
        }, saveProgress: { [weak self] done in
            self?.update(widget.id) { $0.done = done }
        }))
        panel.minSize = NSSize(width: 322, height: 238)
        let area = NSScreen.main?.visibleFrame ?? panel.screen?.visibleFrame ?? panel.frame
        let origin = NSPoint(x: area.maxX - panel.frame.width - 18, y: area.maxY - 18)
        if panels.isEmpty || cascade.y - panel.frame.height < area.minY { cascade = origin }
        if let frame = widget.frame, NSScreen.screens.contains(where: { $0.visibleFrame.contains(frame) }) {
            panel.setFrame(frame, display: false)
        } else {
            panel.setFrameTopLeftPoint(cascade)
            cascade = NSPoint(x: max(area.minX, cascade.x - 24), y: cascade.y - 32)
        }
        panels[widget.id] = panel
        panel.delegate = self
        update(widget.id) { $0.frame = panel.frame }
        panel.alphaValue = 0
        panel.orderFrontRegardless()
        NSAnimationContext.runAnimationGroup { animation in
            animation.duration = Motion.reduceMotion ? 0 : Motion.openDuration
            animation.timingFunction = Motion.easeOut
            panel.animator().alphaValue = 1
        }
    }

    func windowDidMove(_ notification: Notification) { saveFrame(notification) }
    func windowDidEndLiveResize(_ notification: Notification) { saveFrame(notification) }

    private func saveFrame(_ notification: Notification) {
        guard let panel = notification.object as? NSPanel, !panel.inLiveResize,
              let id = panels.first(where: { $0.value === panel })?.key else { return }
        update(id) { $0.frame = panel.frame }
    }

    func windowWillClose(_ notification: Notification) {
        if let window = notification.object as? NSWindow { reviews.removeValue(forKey: window) }
        guard !terminating, let panel = notification.object as? NSPanel,
              let id = panels.first(where: { $0.value === panel })?.key else { return }
        panels.removeValue(forKey: id)
        do { try shelf?.remove(id) } catch { report(error) }
    }

    func showAll() {
        for panel in panels.values { panel.orderFrontRegardless() }
    }

    func prepareToQuit() { terminating = true }

    func makeList(_ text: String, title: String = "Checklist") throws {
        show(try .checklist(text, title: title))
    }
}

struct CardView: View {
    let card: DesktopCard
    let setFloating: (Bool) -> Void
    let saveProgress: (Set<Int>) -> Void
    @State private var floating: Bool
    @State private var done: Set<Int>
    @State private var index = 0
    @State private var revealed = false
    @State private var message: String?
    @State private var showingExport = false

    init(card: DesktopCard, checked: Set<Int>? = nil, pinned: Bool = true, setFloating: @escaping (Bool) -> Void, saveProgress: @escaping (Set<Int>) -> Void = { _ in }) {
        self.card = card
        self.setFloating = setFloating
        self.saveProgress = saveProgress
        _floating = State(initialValue: pinned)
        _done = State(initialValue: checked ?? card.initiallyDone)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Spacer()
                if card.kind == .plan && done.count < card.rows.count {
                    Button("Copy for Widget") {
                        message = WidgetExport.copy(card.remaining(done)) ? WidgetExport.instructions : "Couldn’t copy the list."
                    }.controlSize(.small)
                }
                Button {
                    floating.toggle()
                    setFloating(floating)
                } label: { Image(systemName: floating ? "pin.fill" : "pin") }
                    .help(floating ? "Stop floating above other windows" : "Keep on top")
                    .accessibilityLabel(floating ? "Stop keeping window on top" : "Keep window on top")
                Menu {
                    if card.kind != .plan && done.count < card.rows.count {
                        Button("Copy for Widget") {
                            message = WidgetExport.copy(card.remaining(done)) ? WidgetExport.instructions : "Couldn’t copy the list."
                        }
                    }
                    Button("Copy summary for Notes") { copy(card.summary(done)) }
                } label: { Image(systemName: "ellipsis.circle") }
                .menuStyle(.borderlessButton).menuIndicator(.hidden).frame(width: 23)
                .accessibilityLabel("Copy and export")
                ShareLink(item: card.summary(done)) { Image(systemName: "square.and.arrow.up") }
                    .help("Share a text summary")
                Button { showingExport = true } label: { Label("Use…", systemImage: "square.and.arrow.down") }
                    .help("Review and export")
                    .accessibilityLabel("Review and export")
                    .sheet(isPresented: $showingExport) { CardExportSheet(card: card, done: done) }
            }.buttonStyle(.borderless).frame(height: 18)
            HStack {
                Text(card.title).font(.title2).lineLimit(1).help(card.title)
                Spacer()
                Text(card.kind == .plan ? "\(done.count) of \(card.rows.count)" : card.kind == .learn ? "\(index + 1) / \(card.rows.count)" : "\(card.rows.count) items")
                    .foregroundStyle(.secondary).monospacedDigit()
            }
            if card.kind == .learn {
                study
            } else {
                if card.kind == .plan { ProgressView(value: Double(done.count), total: Double(card.rows.count)) }
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 10) {
                        ForEach(card.rows.indices, id: \.self) { i in
                            let row = card.rows[i]
                            HStack(alignment: .top, spacing: 9) {
                                if card.kind == .plan {
                                    Button {
                                        if !done.insert(i).inserted { done.remove(i) }
                                    } label: {
                                        Image(systemName: done.contains(i) ? "checkmark.circle.fill" : "circle")
                                            .font(.title3).foregroundStyle(done.contains(i) ? Color.accentColor : Color.secondary)
                                    }.buttonStyle(.plain).accessibilityLabel((done.contains(i) ? "Reopen " : "Complete ") + row.name)
                                }
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(row.name).font(.body).strikethrough(done.contains(i))
                                    if !row.details.isEmpty {
                                        DisclosureGroup("Details") { details(row) }
                                            .font(.caption).foregroundStyle(.secondary)
                                    }
                                }.opacity(done.contains(i) ? 0.6 : 1)
                            }
                            if i < card.rows.count - 1 { Divider() }
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled)
                }
            }
            if !done.isEmpty {
                Button("Reset checklist") { done.removeAll(); message = nil }.buttonStyle(.borderless).controlSize(.small)
            }
            if let message { Text(message).font(.caption).foregroundStyle(.secondary) }
        }
        .padding(.horizontal, 18).padding(.top, 7).padding(.bottom, 14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(.regularMaterial)
        .onChange(of: done) { message = nil; saveProgress(done) }
    }

    private func copy(_ value: String) {
        NSPasteboard.general.clearContents()
        message = NSPasteboard.general.setString(value, forType: .string) ? "Copied" : "Couldn’t copy."
    }

    private func details(_ row: DesktopCard.Row) -> some View {
        ForEach(row.details.indices, id: \.self) { i in
            let detail = row.details[i]
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(detail.label).font(.caption).foregroundStyle(.secondary)
                    Text(detail.value).font(.body).foregroundStyle(.primary).monospacedDigit()
                        .fixedSize(horizontal: false, vertical: true)
                }.padding(.vertical, 3)
            }
        }
    }

    private var study: some View {
        VStack(spacing: 12) {
            ScrollView {
                VStack(spacing: 12) {
                    Text(card.rows[index].name).font(.title3).multilineTextAlignment(.center)
                    if revealed { details(card.rows[index]) }
                }.frame(maxWidth: .infinity)
            }
            HStack {
                Button("Previous") { index -= 1; revealed = false }.disabled(index == 0)
                Spacer()
                if !card.rows[index].details.isEmpty {
                    Button(revealed ? "Hide" : "Reveal") { revealed.toggle() }.buttonStyle(.borderedProminent)
                }
                Spacer()
                Button("Next") { index += 1; revealed = false }.disabled(index == card.rows.count - 1)
            }
        }
    }
}

@MainActor enum WidgetExport {
    static let instructions = "In Edit Widgets, add Origami Checklist. Click Import list on the widget."
    static func copy(_ list: WidgetList, to board: NSPasteboard = .general) -> Bool {
        guard WidgetList.imported(list.text) != nil else { return false }
        let item = NSPasteboardItem()
        guard item.setString(list.text, forType: .init(WidgetList.pasteboardType)),
              item.setString(list.text, forType: .string) else { return false }
        board.clearContents()
        return board.writeObjects([item])
    }
}
