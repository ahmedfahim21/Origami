import SwiftUI

/// Sizes the controller and the views agree on.
enum NotchLayout {
    static let compactWidth: CGFloat = 560
    static let changeBar: CGFloat = 80
}

struct NotchActions {
    var close: () -> Void
    /// Esc: closes at once, like the shortcut.
    var closeByKey: () -> Void
    var selectOnScreen: () -> Void
    var addFromScreen: () -> Void
    var newApp: () -> Void
    var signIn: () -> Void
    var reload: () -> Void
    var togglePoint: () -> Void
    var find: (WindowSearch.Match) -> Void
    var refreshPoint: () -> Void
}

/// Everything in the panel except the app itself, which the controller shows in a web view
/// in the space `showing` leaves clear.
struct NotchRoot: View {
    @ObservedObject var model: NotchModel
    let geometry: NotchGeometry
    let actions: NotchActions

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            header
            // Each screen fades in as the panel resizes to fit it. The old one leaves at once, so the
            // panel is only ever measured with one screen in it.
            ZStack(alignment: .topLeading) {
                content
                    .id(contentKey)
                    .transition(.asymmetric(insertion: .opacity, removal: .identity))
            }
        }
        .frame(width: panelWidth, height: expanded ? geometry.open.height : nil, alignment: .top)
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
        .onExitCommand(perform: actions.closeByKey)
    }

    private var expanded: Bool { model.widgetDraft == nil && !model.pointing && model.phase == .showing && model.account == .signedIn }

    private var panelWidth: CGFloat {
        expanded ? geometry.open.width : min(geometry.open.width, NotchLayout.compactWidth)
    }

    private var sideWidth: CGFloat { geometry.headerSideWidth(panelWidth: panelWidth) }

    private var showsModes: Bool { model.canPoint && (model.pointing || model.phase == .asking) }

    private func mode(_ title: String, _ symbol: String, active: Bool) -> some View {
        Button(action: actions.togglePoint) {
            HStack(spacing: 5) {
                if sideWidth >= 170 { Image(systemName: symbol) }
                Text(title)
            }
            .font(.system(size: 12)).fixedSize()
            .frame(width: sideWidth >= 170 ? 70 : 52, height: 26)
            .foregroundStyle(active ? Color.primary : Color.secondary)
            .background(Capsule().fill(.white.opacity(active ? 0.16 : 0.001)))
            .contentShape(Capsule())
        }
        .buttonStyle(PressStyle()).disabled(active)
    }

    private var header: some View {
        HStack(spacing: 0) {
            HStack(spacing: 5) {
                Ori(mood: oriMood, size: 18)
                if !showsModes || sideWidth >= 157 {
                    Text(expanded ? (model.ideaTitle ?? "Origami") : "Origami")
                        .font(.body).lineLimit(1).truncationMode(.middle)
                }
                Spacer(minLength: 0)
                if showsModes {
                    mode("Make", "square.and.pencil", active: !model.pointing)
                        .help("Make an app from your screen")
                } else if expanded && model.appId != nil && model.canUndo {
                    HeaderButton(symbol: "arrow.uturn.backward", label: "Undo", action: model.undo)
                        .fixedSize().disabled(model.changing)
                }
            }
            .padding(.leading, 15)
            .frame(width: sideWidth)

            Spacer(minLength: 0)

            HStack(spacing: 2) {
                if showsModes {
                    mode("Point", "scope", active: model.pointing)
                        .help("Find text in visible windows (\(Config.pointLabel))")
                }
                Spacer(minLength: 0)
                if model.canStartWidget && !expanded && (model.included.isEmpty || model.account != .signedIn) {
                    HeaderButton(symbol: "square.grid.2x2", label: nil, action: model.beginWidget)
                        .accessibilityLabel("New desktop widget").help("Make a widget on this Mac (\(Config.widgetLabel))")
                }
                if model.widgetDraft == nil && model.account == .signedIn && !model.pointing && model.phase == .asking && !model.adding && !model.recent.isEmpty && (sideWidth >= 188 || !model.included.isEmpty) {
                    Menu {
                        if model.recent.contains(where: { !$0.pending }) {
                            Menu("Preview in notch") {
                                ForEach(model.recent.filter { !$0.pending }) { app in
                                    Button(app.title) { model.previewInNotch(app) }
                                }
                            }
                            Divider()
                        }
                        ForEach(model.recent) { app in
                            Button(app.pending ? "Finish · " + app.title : app.title) { model.resume(app) }
                        }
                    } label: {
                        Image(systemName: "clock.arrow.circlepath").accessibilityLabel("Recent apps")
                    }
                    .menuStyle(.borderlessButton).menuIndicator(.hidden).frame(width: 26)
                    .help("Recent apps")
                    .disabled(model.readingScreen || model.talk != .idle)
                }
                if expanded && model.appId != nil {
                    if let card = model.card {
                        Menu {
                            Button("Use in apps and widgets…") { _ = model.reviewCard(card, true) }
                            Button("Open floating card") { _ = model.showCard(card) }
                        } label: {
                            Label("Use", systemImage: "square.and.arrow.down")
                        }
                        .menuStyle(.borderlessButton).fixedSize()
                        .help("Use in apps and widgets").disabled(model.changing)
                    }
                    HeaderButton(symbol: "plus.rectangle.on.rectangle", label: nil, action: actions.addFromScreen)
                        .accessibilityLabel("Add from screen").help("Add from screen")
                        .disabled(model.changing || model.talk != .idle)
                }
                if expanded || (isFailed && !model.pointing && model.widgetDraft == nil) {
                    HeaderButton(symbol: "plus", label: "New", action: actions.newApp).disabled(model.changing || model.talk != .idle)
                }
                if expanded && model.appId != nil {
                    HeaderButton(symbol: "arrow.up.right.square", label: nil, action: model.openInOrigami)
                        .accessibilityLabel("Open workspace").help("Open workspace")
                }
                if model.account == .signedIn || model.pointing {
                    HeaderButton(symbol: model.pinned ? "pin.fill" : "pin", label: nil) { model.pinned.toggle() }
                        .accessibilityLabel(model.pinned ? "Unpin" : "Pin")
                        .help(model.pinned ? "Close when you click away" : "Keep open while you work in other apps")
                }
                HeaderButton(symbol: "xmark", label: nil, action: actions.close)
                    .accessibilityLabel("Close").help("Close (Esc)")
            }
            .padding(.trailing, 9)
            .frame(width: sideWidth)
        }
        .frame(width: panelWidth, height: geometry.headerHeight)
    }

    /// Which screen is showing; a change fades the new one in.
    private var contentKey: String {
        if model.widgetDraft != nil { return "widget" }
        if model.pointing { return "point" }
        switch model.account {
        case .checking: return "checking"
        case .unreachable: return "unreachable"
        case .signedOut: return "signedOut"
        case .signedIn:
            switch model.phase {
            case .asking: return "asking"
            case .working: return "working"
            case .failed: return "failed"
            case .showing: return "showing"
            }
        }
    }

    /// What Ori is doing: reading your screen, folding the app, pleased with it, or stuck.
    private var oriMood: OriMood {
        switch model.account {
        case .checking, .unreachable, .signedOut: return .still
        case .signedIn:
            switch model.phase {
            case .asking: return model.readingScreen ? .reading : .still
            case .working: return .folding
            case .failed: return .stuck
            case .showing: return model.changing ? .folding : .done
            }
        }
    }

    private var isFailed: Bool { if case .failed = model.phase { return true } else { return false } }

    @ViewBuilder private var content: some View {
        if let draft = model.widgetDraft {
            WidgetComposer(draft: model.editorBinding(for: draft), add: model.addWidget,
                           review: { _ = model.reviewCard($0, false) },
                           cancel: { model.cancelWidget(); model.widgetDraft = nil })
                .id(draft.id)
        } else if let search = model.point {
            PointView(model: model, search: search, actions: actions)
        } else {
            makeContent
        }
    }

    @ViewBuilder private var makeContent: some View {
        switch model.account {
        case .checking:
            Placeholder()
        case .unreachable(let why):
            Message(symbol: "wifi.slash", title: "Can’t connect to Origami", text: why,
                    button: ("Try Again", actions.reload), secondary: model.canPoint ? ("Use Point Offline", actions.togglePoint) : nil)
        case .signedOut:
            Message(symbol: "person.crop.circle", title: "Sign in to make apps",
                    text: "Save your apps, reopen them on your Mac and share them with a link.",
                    button: ("Sign in with Google", actions.signIn), secondary: ("Use Point Offline", actions.togglePoint))
        case .signedIn:
            switch model.phase {
            case .asking: AskView(model: model, selectOnScreen: actions.selectOnScreen)
            case .working: WorkingView(model: model)
            case .failed(let why): Message(symbol: "exclamationmark.triangle", title: "Couldn’t make this app", text: why, button: ("Try Again", model.make), secondary: ("Change what's used", { model.phase = .asking }))
            case .showing: ShowingFrame(model: model)
            }
        }
    }
}

private struct HeaderButton: View {
    let symbol: String
    let label: String?
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: symbol)
                if let label { Text(label) }
            }
            .font(.system(size: 11))
            .padding(.horizontal, 7).padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
        .foregroundStyle(.white.opacity(0.75))
        .background(Capsule().fill(.white.opacity(label == nil ? 0.001 : 0.10)))
    }
}

private struct Placeholder: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            RoundedRectangle(cornerRadius: 8).fill(.white.opacity(0.07)).frame(height: 36)
            RoundedRectangle(cornerRadius: 8).fill(.white.opacity(0.05)).frame(width: 240, height: 22)
        }
        .padding(.horizontal, 14).padding(.bottom, 16)
    }
}

private struct Message: View {
    let symbol: String
    let title: String
    let text: String
    let button: (String, () -> Void)
    var secondary: (String, () -> Void)?

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: symbol).font(.system(size: 24))
                .foregroundStyle(.secondary).frame(width: 32, height: 32)
            VStack(alignment: .leading, spacing: 5) {
                Text(title).font(.title3)
                Text(text).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                HStack {
                    Spacer()
                    if let secondary { Button(secondary.0, action: secondary.1) }
                    Button(button.0, action: button.1).buttonStyle(.borderedProminent).tint(Color(nsColor: .systemBlue))
                }.padding(.top, 9)
            }
        }
        .padding(16).background(.white.opacity(0.09), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .padding(.horizontal, 12).padding(.bottom, 12)
    }
}

private struct InputSurface: ViewModifier {
    func body(content: Content) -> some View {
        content.padding(.horizontal, 14).frame(height: 56)
            .background(.white.opacity(0.11), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

private struct PointView: View {
    @ObservedObject var model: NotchModel
    let search: WindowSearch
    let actions: NotchActions
    @State private var copied: String?
    @FocusState private var focused: Bool
    private let tint = Color(nsColor: .systemBlue)

    var body: some View {
        let matches = search.matches
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 11) {
                Image(systemName: "magnifyingglass").font(.system(size: 19)).foregroundStyle(.secondary)
                TextField(search.filter == .text ? "Find text across windows" : "Filter by surrounding text", text: Binding(get: { model.point?.query ?? "" }, set: { model.point?.query = $0 }))
                    .textFieldStyle(.plain).font(.system(size: 20)).focused($focused)
                    .onSubmit { if let first = matches.first { actions.find(first) } }
                if search.loading {
                    ProgressView().controlSize(.small)
                } else {
                    Button(action: actions.refreshPoint) {
                        Image(systemName: "arrow.clockwise").frame(width: 24, height: 24)
                    }.buttonStyle(.borderless).help("Read windows again")
                }
            }.modifier(InputSurface())
            Picker("Look for", selection: Binding(get: { search.filter }, set: { model.point?.filter = $0 })) {
                ForEach(WindowSearch.Filter.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }.pickerStyle(.segmented).labelsHidden()
            if let problem = search.problem {
                Text(problem).fixedSize(horizontal: false, vertical: true)
            } else if search.loading {
                Text("Reading visible windows…").foregroundStyle(.secondary)
            } else if search.windows.isEmpty {
                Text("No readable windows. Open a document and refresh.")
            } else if search.filter == .text && search.query.trimmingCharacters(in: .whitespacesAndNewlines).count < 2 {
                if search.reviews.isEmpty || !search.query.isEmpty {
                    Text("Find a phrase in " + search.windows.map(\.app).joined(separator: ", ") + ". Enter at least two characters.").lineLimit(2)
                } else {
                    VStack(spacing: 5) {
                        ForEach(search.reviews) { review in
                            Button { _ = model.reviewCard(review.card, false) } label: {
                                HStack(spacing: 12) {
                                    Image(systemName: review.icon).font(.system(size: 17)).frame(width: 26).foregroundStyle(tint)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(review.action).font(.system(size: 14))
                                        Text(review.apps).foregroundStyle(.secondary).lineLimit(1)
                                    }
                                    Spacer()
                                    Image(systemName: "chevron.right").foregroundStyle(.secondary)
                                }
                                .padding(.horizontal, 14).frame(height: 51)
                                .background(.white.opacity(0.075), in: RoundedRectangle(cornerRadius: 12))
                            }.buttonStyle(PressStyle()).help("Review extracted values and their sources before sharing or saving")
                        }
                    }
                }
            } else if matches.isEmpty {
                Text("No match. Try a shorter phrase or refresh after switching windows.")
            }
            if !matches.isEmpty {
                ScrollView {
                    LazyVStack(spacing: 4) {
                        ForEach(matches) { match in result(match, first: match.id == matches.first?.id) }
                    }
                }.frame(height: CGFloat(min(matches.count, 4)) * 54)
            }
            Divider()
            HStack {
                Label(copied ?? "On this Mac only", systemImage: copied == nil ? "lock" : "checkmark")
                    .font(.caption).foregroundStyle(.secondary)
                Spacer()
                if search.collected.isEmpty, let review = search.review(matches) {
                    Button(review.action) { _ = model.reviewCard(review.card, false) }.buttonStyle(.borderedProminent)
                } else if !search.collected.isEmpty {
                    Button("Clear") { model.point?.collected.removeAll() }.buttonStyle(.borderless)
                    Button("Make list (\(search.collected.count))") {
                        var draft = WidgetDraft(text: search.collected.joined(separator: "\n"), title: "From my Mac")
                        draft.format = .checklist
                        model.widgetDraft = draft
                    }.buttonStyle(.borderedProminent)
                }
            }
        }
        .font(.system(size: 12)).padding(.horizontal, 14).padding(.bottom, 14)
        .onAppear { focused = true }
        .task(id: copied) {
            guard copied != nil else { return }
            do { try await Task.sleep(for: .seconds(2)); copied = nil }
            catch is CancellationError { return }
            catch { log("Origami: point status: \(error)") }
        }
    }

    private func result(_ match: WindowSearch.Match, first: Bool) -> some View {
        let selected = search.collected.contains(match.line)
        return HStack(spacing: 6) {
            Button { actions.find(match) } label: {
                HStack(spacing: 12) {
                    if let bundle = match.window.bundle {
                        Image(nsImage: NSWorkspace.shared.icon(forFile: bundle.path)).resizable().frame(width: 28, height: 28)
                    } else {
                        Image(systemName: "macwindow").frame(width: 28)
                    }
                    VStack(alignment: .leading, spacing: 3) {
                        Text(match.window.app + "  ·  " + match.window.title).font(.system(size: 11)).foregroundStyle(.secondary)
                        (Text(match.before) + Text(match.hit).foregroundColor(tint) + Text(match.after)).font(.system(size: 14))
                    }.lineLimit(1)
                    Spacer()
                    Image(systemName: first ? "return" : "arrow.up.right").foregroundStyle(tint)
                }.padding(.horizontal, 13).frame(height: 50)
                    .background(.white.opacity(first ? 0.10 : 0.045), in: RoundedRectangle(cornerRadius: 12))
            }.buttonStyle(PressStyle()).help("Bring forward and highlight")
            Button {
                NSPasteboard.general.clearContents()
                copied = NSPasteboard.general.setString(match.hit, forType: .string) ? "Copied" : "Couldn’t copy"
            } label: { Image(systemName: "doc.on.doc").frame(width: 24, height: 32) }
                .buttonStyle(.borderless).help("Copy matching value").accessibilityLabel("Copy \(match.hit)")
            PointMenu(match: match, model: model, status: $copied)
            Button { model.point?.toggle(match.line) } label: {
                Image(systemName: selected ? "checkmark.circle.fill" : "plus.circle")
                    .foregroundStyle(selected ? tint : Color.secondary).frame(width: 24, height: 32)
            }.buttonStyle(.borderless).disabled(!selected && search.collected.count >= 96)
                .help(selected ? "Remove line" : "Collect this line for a checklist")
                .accessibilityLabel(selected ? "Remove line" : "Collect line")
        }
    }
}

// MARK: Asking

private struct AskView: View {
    @ObservedObject var model: NotchModel
    let selectOnScreen: () -> Void
    @FocusState private var focused: Bool
    private let tint = Color(nsColor: .systemBlue)

    @ViewBuilder private var sending: some View {
        if model.readingScreen {
            RoundedRectangle(cornerRadius: 13).fill(.white.opacity(0.08))
                .frame(width: 186, height: 26).accessibilityHidden(true)
        } else if !model.included.isEmpty {
            HStack(spacing: 8) {
                Text("Sending · \(model.included.count)").foregroundStyle(.secondary)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(model.included) { source in
                            Button { model.toggle(source.id) } label: {
                                HStack(spacing: 5) {
                                    Image(systemName: source.symbol).foregroundStyle(tint)
                                    Text(source.sendLabel).lineLimit(1).frame(maxWidth: 198)
                                    Image(systemName: "xmark").font(.system(size: 10)).foregroundStyle(.secondary)
                                }
                                .padding(.horizontal, 9).frame(height: 26)
                                .background(.white.opacity(0.10), in: Capsule())
                            }.buttonStyle(.plain).help("Remove \(source.progressTitle)")
                                .accessibilityLabel("Remove \(source.sendLabel)")
                        }
                    }
                }
            }.frame(height: 26).font(.system(size: 12)).disabled(model.changing || model.readingFile)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if model.adding {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(model.ideaTitle ?? "Current app").font(.system(size: 15)).lineLimit(1)
                        Text(model.changing ? model.stage ?? "Adding…" : "Add new items and keep your settings")
                            .font(.system(size: 11)).foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button("Cancel", action: model.cancelAdding).disabled(model.changing)
                    Button("Add \(model.included.count)", action: model.make)
                        .buttonStyle(.borderedProminent)
                        .disabled(!model.canMake)
                }
                .padding(12).background(RoundedRectangle(cornerRadius: 12).fill(.white.opacity(0.07)))
            } else {
                if let question = model.question {
                    HStack(alignment: .top) {
                        Text(question).font(.system(size: 16)).fixedSize(horizontal: false, vertical: true)
                        Spacer()
                        Button("Back", action: model.dismissQuestion).buttonStyle(.borderless).foregroundStyle(tint)
                    }.padding(.horizontal, 5)
                }
                HStack(spacing: 11) {
                    if model.talk == .listening {
                        LevelMeter(level: model.level)
                    } else {
                        Image(systemName: "sparkles").font(.system(size: 19)).foregroundStyle(.secondary)
                    }
                    TextField(model.question == nil ? "What would you like to make?" : "Your answer", text: $model.goal)
                        .textFieldStyle(.plain).font(.system(size: 20)).focused($focused).onSubmit(model.make)
                    Button(action: model.make) {
                        Image(systemName: "arrow.up.circle.fill").font(.system(size: 30))
                            .symbolRenderingMode(.palette)
                            .foregroundStyle(.white, model.canMake ? tint : Color.secondary.opacity(0.4))
                    }
                    .buttonStyle(.plain).disabled(!model.canMake)
                    .accessibilityLabel("Build in workspace")
                    .help(model.included.isEmpty ? "Choose a source first" : "Open workspace (Return)")
                }.modifier(InputSurface())
                sending
                if model.question == nil { suggestions }
                if !model.choices.isEmpty {
                    Flow {
                        ForEach(model.choices, id: \.self) { choice in
                            Button { model.goal = choice; model.make() } label: { Text(choice).lineLimit(1).frame(maxWidth: 440) }
                                .buttonStyle(.bordered).disabled(!model.canMake)
                        }
                    }
                }
            }
            if model.adding { sending }
            if model.readingScreen {
                VStack(spacing: 6) {
                    HStack {
                        ProgressView().controlSize(.small)
                        Text("Reading your screen…").foregroundStyle(.secondary)
                    }.frame(height: 24)
                    VStack(spacing: 0) {
                        ForEach(0..<min(4, model.sources.isEmpty ? 4 : model.sources.count), id: \.self) { _ in
                            HStack {
                                RoundedRectangle(cornerRadius: 5).fill(.white.opacity(0.12)).frame(width: 20, height: 20)
                                RoundedRectangle(cornerRadius: 4).fill(.white.opacity(0.08)).frame(width: 160, height: 10)
                                Spacer()
                            }.frame(height: 35)
                        }
                    }.padding(.horizontal, 10)
                }
            } else {
                if model.readingFile {
                    HStack { ProgressView().controlSize(.small); Text("Reading file on this Mac…") }
                }
                SourceList(model: model, selectOnScreen: selectOnScreen).disabled(model.changing || model.readingFile)
                if !model.included.isEmpty {
                    if model.reviewing {
                        ScrollView {
                            VStack(alignment: .leading, spacing: 10) {
                                ForEach(model.included) { source in
                                    VStack(alignment: .leading, spacing: 4) {
                                        Label(source.app, systemImage: source.symbol).foregroundStyle(.secondary)
                                        switch source.kind {
                                        case .file(let file):
                                            Text(file.name).foregroundStyle(.secondary)
                                            Text(file.lines.joined(separator: "\n"))
                                        case .selection(let text): Text(text)
                                        case .tab(let url, _): Text(url)
                                        case .window(_, let lines): Text(lines.joined(separator: "\n"))
                                        case .shot(let shot):
                                            if shot.needsPicture {
                                                Image(nsImage: NSImage(cgImage: shot.image, size: .zero)).resizable().scaledToFit().frame(maxHeight: 112)
                                                Text("Image and recognized text").foregroundStyle(.secondary)
                                                Text(shot.lines.joined(separator: "\n"))
                                            } else {
                                                Text(shot.lines.joined(separator: "\n"))
                                            }
                                        }
                                    }.frame(maxWidth: .infinity, alignment: .leading)
                                }
                            }.font(.system(size: 12)).textSelection(.enabled).padding(10)
                        }.frame(height: 140).background(RoundedRectangle(cornerRadius: 10).fill(.white.opacity(0.06)))
                    }
                    if !model.canMake && !model.readingFile && !model.changing && model.talk == .idle {
                        Text("Use up to 12 sources and 4 screen regions.").font(.system(size: 11)).foregroundStyle(.secondary)
                    }
                }
            }
            if !model.adding {
                Divider()
                HStack(spacing: 10) {
                    if let recent = model.recent.first, model.question == nil, model.talk == .idle {
                        Button { model.resume(recent) } label: {
                            Label(recent.title, systemImage: "clock.arrow.circlepath")
                                .lineLimit(1).truncationMode(.tail)
                        }.buttonStyle(.plain).help("Reopen " + recent.title).disabled(model.readingScreen)
                    }
                    Spacer()
                    Label(model.talk == .idle ? "Hold \(Config.talkLabel) to speak" : model.talk == .listening ? "Listening…" : "Transcribing…", systemImage: "waveform")
                    if model.goal.isEmpty && model.question == nil && model.canMake {
                        Divider().frame(height: 12)
                        Text(model.fragment == nil ? "Choose for me  ↵" : "Add context  ↵")
                    }
                }.font(.system(size: 12)).foregroundStyle(.secondary).frame(height: 18)
            }
            if let notice = model.notice {
                Text(notice).font(.system(size: 12)).foregroundStyle(Color(red: 1, green: 0.71, blue: 0.76))
            }
            if let problem = model.talkProblem {
                Label(problem, systemImage: "mic.slash").font(.system(size: 11)).foregroundStyle(Color(red: 1, green: 0.71, blue: 0.76))
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(model.problems, id: \.self) { problem in
                Label(problem, systemImage: "exclamationmark.triangle").font(.system(size: 11)).foregroundStyle(Color(red: 1, green: 0.71, blue: 0.76))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.horizontal, 14).padding(.bottom, 14)
        .onAppear { focused = !model.adding }
        .onChange(of: model.question) { focused = true }
    }

    private var suggestions: some View {
        let match = model.suggested
        let actions = match.related.isEmpty ? match.actions : Array(match.actions.prefix(2))
        return HStack(spacing: 6) {
            if model.readingScreen {
                ForEach(0..<3, id: \.self) { _ in Capsule().fill(.white.opacity(0.08)).frame(width: 100, height: 24) }
            } else if actions.isEmpty {
                Text(model.included.isEmpty ? "Choose sources to get suggestions" :
                    model.goal.isEmpty ? "Add context to your selection" :
                        model.reviewing ? "Review the selected sources, then press Return" : "Return to build in a workspace")
                    .font(.callout).foregroundStyle(.secondary)
            }
            ForEach(actions, id: \.label) { action in
                let adding = action == actions.first && !match.related.isEmpty
                Button { model.choose(action) } label: {
                    HStack(spacing: 5) {
                        Text(action.label).lineLimit(1)
                        if adding {
                            Text("+\(match.related.count)").foregroundStyle(.white.opacity(0.75)).monospacedDigit()
                        }
                    }.font(.callout)
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .background(.white.opacity(adding ? 0.17 : 0.09), in: Capsule())
                }.buttonStyle(PressStyle())
                    .help(adding ? "Review with " + model.sources.filter { match.related.contains($0.id) }.map(\.title).joined(separator: ", ") : action.request)
            }
            Spacer(minLength: 0)
            if !actions.isEmpty {
                if match.related.isEmpty {
                    Label("Workspace", systemImage: "macwindow").font(.caption).foregroundStyle(.secondary)
                } else {
                    Text("Related sources").font(.caption).foregroundStyle(.secondary)
                }
            }
        }.frame(height: 28).padding(.horizontal, 4)
    }

}

private struct SourceList: View {
    @ObservedObject var model: NotchModel
    let selectOnScreen: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 14) {
                Text(model.included.isEmpty ? "Choose sources" : "Sources · \(model.included.count) selected")
                    .foregroundStyle(.secondary)
                Spacer()
                if let draft = model.selectedWidget {
                    Button { model.addWidget(draft) } label: { Label("Float card", systemImage: "square.grid.2x2") }
                        .help("Add a local " + draft.format.rawValue.lowercased() + " card to your desktop")
                } else if model.canStartWidget && !model.included.isEmpty {
                    Button(action: model.beginWidget) { Label("Card", systemImage: "square.grid.2x2") }
                        .help("Choose what to add to a desktop widget")
                }
                if !model.included.isEmpty {
                    Button { model.reviewing.toggle() } label: {
                        Label(model.reviewing ? "Hide Preview" : "Review", systemImage: "eye")
                    }.help("Review what will be sent")
                }
                Button(action: model.chooseFile) { Label("File", systemImage: "paperclip") }
                    .help("Review a PDF, text file or spreadsheet export")
                    .disabled(model.included.count >= 12 || model.talk != .idle)
                Button(action: selectOnScreen) {
                    Label("Capture  \(Config.selectShortcutLabel)", systemImage: "viewfinder")
                }.help("Drag around part of the screen")
            }
            .buttonStyle(.borderless).font(.system(size: 12)).frame(height: 24).padding(.horizontal, 4)
            if !model.sources.isEmpty {
                ScrollView {
                    VStack(spacing: 0) {
                        ForEach(model.sources) { source in
                            SourceRow(source: source) { model.toggle(source.id) }
                        }
                    }
                }
                .frame(height: min(4, CGFloat(model.sources.count)) * 35)
                .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        }
    }
}

private struct SourceRow: View {
    let source: NotchModel.Source
    let toggle: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: toggle) {
            HStack(spacing: 9) {
                if case .shot(let shot) = source.kind {
                    Image(nsImage: NSImage(cgImage: shot.image, size: .zero)).resizable().scaledToFill()
                        .frame(width: 20, height: 18).clipShape(RoundedRectangle(cornerRadius: 4))
                } else if let icon = source.icon {
                    Image(nsImage: icon).resizable().frame(width: 20, height: 20)
                } else {
                    Image(systemName: source.symbol).frame(width: 20)
                }
                Text(source.title).lineLimit(1).truncationMode(.middle)
                Spacer(minLength: 4)
                Text(source.app).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                Image(systemName: source.included ? "checkmark.circle.fill" : "circle")
                    .symbolRenderingMode(.palette)
                    .foregroundStyle(source.included ? Color.white : Color.secondary.opacity(0.6), Color(nsColor: .systemBlue))
                    .font(.system(size: 16)).frame(width: 18)
            }
            .padding(.horizontal, 10).frame(height: 35)
            .background(.white.opacity(hovering ? 0.09 : 0)).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .accessibilityValue(source.included ? "Selected" : "Not selected")
        .help(source.progressTitle)
    }
}

// MARK: Working

private struct WorkingView: View {
    @ObservedObject var model: NotchModel
    var body: some View {
        HStack(spacing: 12) {
            ProgressView().controlSize(.small)
            VStack(alignment: .leading, spacing: 3) {
                Text(model.ideaTitle ?? (model.goal.isEmpty ? "From your Mac" : model.goal))
                    .font(.title3).lineLimit(1)
                Text(model.stage ?? "Opening workspace").font(.callout).foregroundStyle(.secondary)
            }
            Spacer()
            Button("Stop", action: model.stop).controlSize(.small)
        }.padding(.horizontal, 18).padding(.vertical, 16)
    }
}

// MARK: Showing

/// Leaves the middle clear for the web view, with the change box under it.
private struct ShowingFrame: View {
    @ObservedObject var model: NotchModel

    var body: some View {
        VStack(spacing: 0) {
            Spacer(minLength: 0)
            VStack(alignment: .leading, spacing: 4) {
                if let notice = model.notice {
                    Text(notice).font(.system(size: 11)).foregroundStyle(Color(red: 1, green: 0.71, blue: 0.76)).lineLimit(2)
                }
                if let feedback = model.feedback, model.notice == nil {
                    Label(feedback, systemImage: "checkmark.circle").foregroundStyle(.secondary).font(.system(size: 11))
                }
                HStack(spacing: 8) {
                    if model.talk == .listening { LevelMeter(level: model.level) }
                    TextField(placeholder, text: $model.change)
                        .textFieldStyle(.plain).font(.system(size: 13))
                        .onSubmit(model.sendChange)
                        .disabled(model.changing || model.appId == nil)
                    if model.changing {
                        ProgressView().controlSize(.mini)
                    } else if model.change.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3 {
                        HeaderButton(symbol: "arrow.up", label: "Apply", action: model.sendChange)
                    }
                }
                .padding(.horizontal, 12).padding(.vertical, 8)
                .background(RoundedRectangle(cornerRadius: 10).fill(.white.opacity(0.07)))
            }
            .padding(.horizontal, 14).padding(.bottom, 12)
            .frame(height: NotchLayout.changeBar, alignment: .bottom)
        }
    }

    private var placeholder: String {
        if model.appId == nil { return "Finishing the app…" }
        if model.changing { return model.stage ?? "Changing the app" }
        let hints = model.suggestions.prefix(2)
        return hints.isEmpty ? "Say what to change" : "Change it: “\(hints.joined(separator: "”, “"))”"
    }
}

/// Lays children out in rows, wrapping when a row is full.
struct Flow: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        return CGSize(width: proposal.width ?? rows.map(\.width).max() ?? 0, height: rows.last.map { $0.y + $0.height } ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for row in arrange(width: bounds.width, subviews: subviews) {
            var x = bounds.minX
            for i in row.items {
                let size = subviews[i].sizeThatFits(.unspecified)
                subviews[i].place(at: CGPoint(x: x, y: bounds.minY + row.y), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
        }
    }

    private struct Row { var items: [Int] = []; var width: CGFloat = 0; var height: CGFloat = 0; var y: CGFloat = 0 }

    private func arrange(width: CGFloat, subviews: Subviews) -> [Row] {
        var rows: [Row] = []
        var row = Row()
        for i in subviews.indices {
            let size = subviews[i].sizeThatFits(.unspecified)
            if !row.items.isEmpty, row.width + spacing + size.width > width {
                rows.append(row)
                row = Row(y: row.y + row.height + spacing)
            }
            row.width += (row.items.isEmpty ? 0 : spacing) + size.width
            row.height = max(row.height, size.height)
            row.items.append(i)
        }
        if !row.items.isEmpty { rows.append(row) }
        return rows
    }
}

/// Track the current microphone sample without queuing delayed updates.
private struct LevelMeter: View {
    let level: Float
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private static let shape: [CGFloat] = [0.55, 0.85, 1, 0.8, 0.5]

    var body: some View {
        HStack(spacing: 2) {
            ForEach(Self.shape.indices, id: \.self) { i in
                Capsule().fill(.white)
                    .frame(width: 2.5, height: 16)
                    .scaleEffect(y: reduceMotion ? 0.6 : max(0.18, CGFloat(level) * Self.shape[i]), anchor: .center)
                    .opacity(reduceMotion ? 0.45 + 0.55 * Double(min(1, max(0, level))) : 1)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.08), value: level)
            }
        }
        .frame(width: 22, height: 16)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Listening")
    }
}

