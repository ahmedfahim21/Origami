import SwiftUI
import OpenUIApple
import QuickLook
import MapKit
import UniformTypeIdentifiers

private struct NativeAnswer: NSViewRepresentable {
    let document: AppleDocument
    let changed: (AppleDocument) -> Void

    func makeCoordinator() -> AppleDocument { document }

    static func dismantleNSView(_ view: AnswerView, coordinator: AppleDocument) {
        coordinator.onChange = nil
    }

    func makeNSView(context: Context) -> AnswerView {
        let view = AnswerView()
        let changed = changed
        document.onChange = { [weak document, weak view] in
            if let document { view?.display(document); changed(document) }
        }
        return view
    }

    func updateNSView(_ view: AnswerView, context: Context) { view.display(document) }
}

struct CardExportSheet: View {
    static let preferredSize = NSSize(width: 940, height: 550)
    let card: DesktopCard
    let done: Set<Int>
    var close: (() -> Void)?
    @Environment(\.dismiss) private var dismiss
    @State private var document: CardDocument?
    @State private var failure: String?

    var body: some View {
        VStack(spacing: 0) {
            if let document {
                CardActions(document: document, destination: CardActions.initialDestination(for: card))
            } else if let failure {
                ContentUnavailableView("Couldn’t open this card", systemImage: "doc.badge.ellipsis", description: Text(failure))
            } else {
                ProgressView("Preparing preview…").frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            Divider()
            HStack {
                Text("Changes here leave the original card intact.")
                    .foregroundStyle(.secondary)
                Spacer()
                Button("Done") {
                    if let close { close() } else { dismiss() }
                }.keyboardShortcut(.cancelAction)
            }.padding(14)
        }
        .frame(minWidth: 760, idealWidth: Self.preferredSize.width, maxWidth: .infinity,
               minHeight: 520, idealHeight: Self.preferredSize.height, maxHeight: .infinity)
        .onReceive(NotificationCenter.default.publisher(for: LiveUpdates.updated)) { notification in
            guard let fresh = notification.object as? DesktopCard else { return }
            do {
                if let next = try document?.refreshed(with: fresh) { document = next }
            } catch {
                document = nil
                failure = error.localizedDescription
            }
        }
        .task {
            do { document = try CardDocument(card, done: done) }
            catch { failure = error.localizedDescription }
        }
    }
}

struct CardActions: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    enum Destination: String {
        case review = "Review", widget = "Desktop widget", calendar = "Calendar", maps = "Maps", updates = "Updates", apps = "Mac apps"
    }
    static func initialDestination(for card: DesktopCard) -> Destination {
        if card.openWidget { return .widget }
        return card.proposedDate != nil ? .calendar : .review
    }

    let document: CardDocument
    @State var destination = Destination.review
    @State private var widgetChoice = WidgetChoice()
    @State private var table = false
    private let series: [ComparisonSeries]

    init(document: CardDocument, destination: Destination = .review) {
        self.document = document
        _destination = State(initialValue: destination)
        self.series = ComparisonSeries.make(document.card)
    }
    @State private var places: AppleDocument?
    @State private var errorText: String?
    @State private var selection: Set<Int>?
    @State private var pdf: AnswerPDF?
    @State private var pdfFailed = false
    @State private var preview: URL?

    private var included: Int { document.card.kind == .decide ? (selection ?? document.selected).count : document.card.rows.count }

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 6) {
                PaperBanner(asset: PaperArt.asset(document.card.title + " " + series.map(\.label).joined(separator: " ")))
                    .frame(height: 88).padding(.bottom, 6)
                Text(document.card.title).font(.title3).lineLimit(3).help(document.card.title)
                Group {
                    if document.isWorkspacePlan {
                        Text(included == 1 ? "1 source input" : "\(included) source inputs")
                    } else {
                        Text(document.card.kind == .decide ? "\(included) of \(document.card.rows.count) selected" : "\(included) items")
                    }
                }.foregroundStyle(.secondary)
                Divider().padding(.vertical, 8)
                tab(.review, series.isEmpty ? "doc.text" : "chart.bar.xaxis")
                tab(.widget, "widget.small")
                tab(.calendar, "calendar")
                tab(.apps, "square.and.arrow.up")
                if places != nil { tab(.maps, "map") }
                if document.card.live != nil { tab(.updates, "arrow.triangle.2.circlepath") }
                Spacer()
            }
            .padding(14).frame(width: 184).background(.bar)
            Divider()
            VStack(spacing: 16) {
                switch destination {
                case .review:
                    if !series.isEmpty {
                        HStack {
                            Text(document.card.title).font(.title).lineLimit(1)
                            Spacer()
                            Picker("View", selection: $table) {
                                Label("Chart", systemImage: "chart.bar.fill").tag(false)
                                Label("Table", systemImage: "tablecells").tag(true)
                            }.labelsHidden().pickerStyle(.segmented).fixedSize()
                        }
                    }
                    if !series.isEmpty && !table {
                        ComparisonChart(series: series, total: document.card.rows.count, selected: selection ?? document.selected)
                            .padding(18).background(.quaternary.opacity(0.38), in: RoundedRectangle(cornerRadius: 16))
                    } else {
                        NativeAnswer(document: document.preview) { _ in
                            pdf = nil
                            pdfFailed = false
                            refreshSelection()
                        }.padding(.horizontal, -18).padding(.top, -16)
                    }
                    HStack {
                        if let pdf {
                            Image(systemName: "doc.richtext").draggable(pdf).help("Drag this PDF to another app")
                            ShareLink(item: pdf, preview: SharePreview(pdf.filename)) {
                                Label("Share PDF", systemImage: "square.and.arrow.up")
                            }
                        } else {
                            if included == 0 {
                                Text("Select an item to export.").foregroundStyle(.secondary)
                            } else if pdfFailed {
                                Button("Retry PDF") { pdfFailed = false }
                            } else {
                                ProgressView("Preparing PDF…").controlSize(.small)
                                    .task(id: selection) {
                                        do {
                                            try await Task.sleep(for: .milliseconds(200))
                                            pdf = try document.answerPDF()
                                        } catch is CancellationError {
                                            return
                                        } catch {
                                            pdfFailed = true
                                            errorText = error.localizedDescription
                                        }
                                    }
                            }
                        }
                        Spacer()
                        if !series.isEmpty && !table {
                            Button("Edit shortlist") { table = true }
                        }
                        Button("Save CSV…") {
                            attempt {
                                let data = try document.csv()
                                try save(.commaSeparatedText, document.suggestedName + ".csv") { try data.write(to: $0, options: .atomic) }
                            }
                        }.disabled(included == 0).help("Open this spreadsheet in Numbers")
                        Button("Save PDF…") {
                            attempt {
                                let answer = try pdf ?? document.answerPDF()
                                try save(.pdf, answer.filename) { preview = try answer.write(to: $0).url }
                            }
                        }.buttonStyle(.borderedProminent)
                        .disabled(included == 0)
                    }
                case .apps:
                    AppleActions(document: document)
                case .updates:
                    if let live = document.card.live { UpdateEditor(live: live) }
                case .widget:
                    SnapshotEditor(document: document, choice: $widgetChoice)
                case .calendar:
                    CalendarEditor(document: document)
                case .maps:
                    if let places { MapEditor(document: places) }
                }
            }.id(ObjectIdentifier(document.preview))
                .frame(maxWidth: .infinity, maxHeight: .infinity).padding(20)
                .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: destination)
        }
        .quickLookPreview($preview)
        .onAppear { refreshSelection() }
        .onChange(of: ObjectIdentifier(document.preview)) {
            pdf = nil
            pdfFailed = false
            refreshSelection()
        }
        .alert("Couldn’t complete that action", isPresented: .init(get: { errorText != nil }, set: { if !$0 { errorText = nil } })) {
            Button("OK") { errorText = nil }
        } message: { Text(errorText ?? "") }
    }

    private func tab(_ target: Destination, _ icon: String) -> some View {
        Button { destination = target } label: {
            HStack(spacing: 9) {
                Image(systemName: icon).foregroundStyle(destination == target ? Color.accentColor : .secondary).frame(width: 18)
                Text(target.rawValue)
            }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(8).contentShape(Rectangle())
                .background(destination == target ? Color.accentColor.opacity(0.15) : .clear, in: RoundedRectangle(cornerRadius: 8))
        }
        .buttonStyle(.plain)
        .disabled(target != .review && included == 0)
        .accessibilityAddTraits(destination == target ? .isSelected : [])
    }

    private func refreshSelection() {
        selection = document.selected
        places = nil
        attempt { places = try document.places() }
    }

    private func attempt(_ action: () throws -> Void) {
        do { try action() } catch { errorText = error.localizedDescription }
    }
}

@MainActor func save(_ type: UTType, _ name: String, write: (URL) throws -> Void) rethrows {
    let panel = NSSavePanel()
    panel.nameFieldStringValue = name
    panel.allowedContentTypes = [type]
    if panel.runModal() == .OK, let url = panel.url { try write(url) }
}

private struct CalendarEditor: View {
    let document: CardDocument
    @State private var row: Int
    @State private var start = Calendar.current.dateInterval(of: .hour, for: .now)?.end ?? Date.now
    @State private var minutes = 30
    @State private var errorText: String?
    @State private var saved: URL?
    @State private var addingReminder = false
    @State private var reminded = false

    init(document: CardDocument) {
        self.document = document
        if let date = document.card.proposedDate { _start = State(initialValue: date) }
        let indices = document.reviewedIndices
        let done = document.selected
        let next = document.card.kind == .plan ? indices.first { !done.contains($0) } : nil
        _row = State(initialValue: next ?? indices.first ?? -1)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Schedule an item", systemImage: "calendar.badge.plus").font(.title2)
            Text("Open the saved event to review it in your calendar app.").foregroundStyle(.secondary)
            Form {
                Picker("Item", selection: $row) {
                    ForEach(document.reviewedIndices, id: \.self) { i in Text(document.card.rows[i].name).tag(i) }
                }
                DatePicker("Starts", selection: $start, displayedComponents: [.date, .hourAndMinute])
                Stepper("\(minutes) minutes", value: $minutes, in: 5...240, step: 5)
                LabeledContent("Time zone", value: TimeZone.current.identifier)
            }.formStyle(.grouped).disabled(addingReminder)
            if let errorText { Text(errorText).foregroundStyle(.red) }
            HStack {
                Button(reminded ? "Reminder added" : "Add timed reminder") {
                    addingReminder = true
                    Task {
                        defer { addingReminder = false }
                        do {
                            try await MacActions.reminders([document.card.rows[row].name], due: start)
                            reminded = true
                            errorText = nil
                        } catch { errorText = error.localizedDescription }
                    }
                }.disabled(addingReminder || reminded || !document.reviewedIndices.contains(row) || start <= Date.now)
                Spacer()
                if let saved {
                    Button("Open event") {
                        if !NSWorkspace.shared.open(saved) { errorText = "Couldn’t open the saved event." }
                    }
                }
                Button("Save event…") {
                    do {
                        errorText = nil
                        let data = try document.calendarData(row: row, start: start, minutes: minutes)
                        try save(UTType(filenameExtension: "ics") ?? .data, document.suggestedName + ".ics") {
                            try data.write(to: $0, options: .atomic)
                            saved = $0
                        }
                    } catch { errorText = error.localizedDescription }
                }.disabled(!document.reviewedIndices.contains(row)).buttonStyle(.borderedProminent)
            }
        }
        .onChange(of: row) { saved = nil; reminded = false }
        .onChange(of: start) { saved = nil; reminded = false }
        .onChange(of: minutes) { saved = nil }
    }
}

private struct MapEditor: View {
    let document: AppleDocument
    @State private var items: [MKMapItem] = []
    @State private var index = 0
    @State private var errorText: String?

    var body: some View {
        NativeAnswer(document: document) { _ in }
            .onAppear {
                do { items = try document.mapItems() } catch { errorText = error.localizedDescription }
            }
        if let errorText { Text(errorText).foregroundStyle(.red) }
        if items.indices.contains(index) {
            HStack {
                Picker("Destination", selection: $index) {
                    ForEach(items.indices, id: \.self) { i in Text(items[i].name ?? "Place \(i + 1)").tag(i) }
                }
                Button("Open in Maps") {
                    if !items[index].openInMaps(launchOptions: nil) { errorText = "Couldn’t open Maps." }
                }.buttonStyle(.borderedProminent)
            }
        }
    }
}
