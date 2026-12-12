import SwiftUI

struct DesktopCard: Decodable, Equatable {
    enum Kind: String, Decodable { case plan, decide, learn }
    struct Detail: Decodable, Equatable {
        let label: String
        let value: String
    }
    struct Row: Decodable, Equatable {
        let name: String
        let details: [Detail]
    }
    let title: String
    let kind: Kind
    let rows: [Row]
    // Imported completion belongs to the local card. A page message cannot set it.
    private(set) var initiallyDone: Set<Int> = []
    private enum CodingKeys: CodingKey { case title, kind, rows }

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
    private var panels: [NSPanel] = []
    private var cascade = NSPoint.zero

    func show(_ card: DesktopCard) {
        let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 356, height: 308),
                            styleMask: [.titled, .closable, .resizable, .fullSizeContentView, .nonactivatingPanel],
                            backing: .buffered, defer: false)
        panel.title = card.title
        panel.titleVisibility = .hidden
        panel.titlebarAppearsTransparent = true
        panel.isReleasedWhenClosed = false
        panel.isMovableByWindowBackground = true
        panel.hidesOnDeactivate = false
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.delegate = self
        panel.contentView = NSHostingView(rootView: CardView(card: card, setFloating: { [weak panel] pinned in
            panel?.level = pinned ? .floating : .normal
        }))
        panel.minSize = NSSize(width: 322, height: 238)
        let area = NSScreen.main?.visibleFrame ?? panel.screen?.visibleFrame ?? panel.frame
        let origin = NSPoint(x: area.maxX - panel.frame.width - 18, y: area.maxY - 18)
        if panels.isEmpty || cascade.y - panel.frame.height < area.minY { cascade = origin }
        panel.setFrameTopLeftPoint(cascade)
        cascade = NSPoint(x: max(area.minX, cascade.x - 24), y: cascade.y - 32)
        panels.append(panel)
        panel.alphaValue = 0
        panel.orderFrontRegardless()
        NSAnimationContext.runAnimationGroup { animation in
            animation.duration = Motion.reduceMotion ? 0 : Motion.openDuration
            animation.timingFunction = Motion.easeOut
            panel.animator().alphaValue = 1
        }
    }

    func windowWillClose(_ notification: Notification) {
        panels.removeAll { $0 === notification.object as? NSWindow }
    }

    func closeAll() {
        for panel in panels { panel.close() }
    }

    func makeList(_ text: String, title: String = "Checklist") throws {
        show(try .checklist(text, title: title))
    }
}

struct CardView: View {
    let card: DesktopCard
    let setFloating: (Bool) -> Void
    @State private var floating = true
    @State private var done: Set<Int>
    @State private var index = 0
    @State private var revealed = false
    @State private var message: String?

    init(card: DesktopCard, setFloating: @escaping (Bool) -> Void) {
        self.card = card
        self.setFloating = setFloating
        _done = State(initialValue: card.initiallyDone)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Spacer()
                Button {
                    floating.toggle()
                    setFloating(floating)
                } label: { Image(systemName: floating ? "pin.fill" : "pin") }
                    .help(floating ? "Stop floating above other windows" : "Keep on top")
                    .accessibilityLabel(floating ? "Unpin" : "Pin")
                if done.count < card.rows.count {
                    Menu {
                        Button("Copy list for Apple’s widget gallery") {
                            NSPasteboard.general.clearContents()
                            message = NSPasteboard.general.setString(card.remaining(done).text, forType: .string)
                                ? "In Edit Widgets, add Origami Checklist. Edit its List to paste." : "Couldn’t copy the list."
                        }
                    } label: { Image(systemName: "ellipsis.circle") }
                    .menuStyle(.borderlessButton).menuIndicator(.hidden).frame(width: 23)
                    .accessibilityLabel("More options")
                }
                ShareLink(item: card.summary(done)) { Image(systemName: "square.and.arrow.up") }
                    .help("Share a text summary")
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
                                    details(row)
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
        .onChange(of: done) { message = nil }
    }

    private func details(_ row: DesktopCard.Row) -> some View {
        ForEach(row.details.indices, id: \.self) { i in
            let detail = row.details[i]
            HStack(alignment: .firstTextBaseline) {
                Text(detail.label).font(.caption).foregroundStyle(.secondary)
                Spacer()
                Text(detail.value).multilineTextAlignment(.trailing).monospacedDigit()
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
