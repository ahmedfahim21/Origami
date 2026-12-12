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
            .animation(Motion.contentIn, value: contentKey)
        }
        .frame(width: panelWidth, height: expanded ? geometry.open.height : nil, alignment: .top)
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
        .onExitCommand(perform: actions.closeByKey)
    }

    private var expanded: Bool { !model.pointing && model.phase == .showing && model.account == .signedIn }

    private var panelWidth: CGFloat {
        expanded ? geometry.open.width : min(geometry.open.width, NotchLayout.compactWidth)
    }

    private var sideWidth: CGFloat { geometry.headerSideWidth(panelWidth: panelWidth) }

    private var showsModes: Bool { model.canPoint && (model.pointing || model.phase == .asking) }

    private func mode(_ title: String, _ symbol: String, active: Bool, color: Color) -> some View {
        Button(action: actions.togglePoint) {
            HStack(spacing: 5) {
                if sideWidth >= 170 { Image(systemName: symbol) }
                Text(title)
            }
            .font(.system(size: 12)).fixedSize()
            .frame(width: sideWidth >= 170 ? 70 : 52, height: 26)
            .foregroundStyle(active ? Color.black : Color.white.opacity(0.8))
            .background(Capsule().fill(active ? color : .white.opacity(0.10)))
            .contentShape(Capsule())
        }
        .buttonStyle(PressStyle()).disabled(active)
    }

    private var header: some View {
        HStack(spacing: 0) {
            HStack(spacing: 5) {
                Ori(flavor: flavor ?? .lemon, mood: oriMood, size: 18).rotationEffect(.degrees(-9))
                if !showsModes || sideWidth >= 157 {
                    Text(expanded ? (model.ideaTitle ?? "Origami") : "Origami")
                        .font(.system(size: 13, design: .rounded)).lineLimit(1).truncationMode(.middle)
                }
                Spacer(minLength: 0)
                if showsModes {
                    mode("Make", "sparkles", active: !model.pointing, color: Flavor.lavender.color)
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
                    mode("Point", "scope", active: model.pointing, color: Flavor.mint.color)
                        .help("Find text in visible windows (\(Config.pointLabel))")
                }
                Spacer(minLength: 0)
                if model.account == .signedIn && !model.pointing && model.phase == .asking && !model.adding && !model.recent.isEmpty {
                    Menu {
                        ForEach(model.recent) { app in
                            Button(app.title) { model.resume(app) }
                        }
                    } label: {
                        Image(systemName: "clock.arrow.circlepath").accessibilityLabel("Recent apps")
                    }
                    .menuStyle(.borderlessButton).menuIndicator(.hidden).frame(width: 26)
                    .help("Recent apps")
                    .disabled(model.readingScreen || model.talk != .idle)
                }
                if expanded && model.appId != nil {
                    HeaderButton(symbol: "plus.rectangle.on.rectangle", label: sideWidth >= 245 ? "Add from screen" : nil, action: actions.addFromScreen)
                        .accessibilityLabel("Add from screen").help("Add from screen")
                        .disabled(model.changing || model.talk != .idle)
                }
                if expanded || (isFailed && !model.pointing) {
                    HeaderButton(symbol: "plus", label: "New", action: actions.newApp).disabled(model.changing || model.talk != .idle)
                }
                if expanded && model.appId != nil {
                    HeaderButton(symbol: "arrow.up.right.square", label: nil, action: model.openInOrigami)
                        .accessibilityLabel("Open on web").help("Open on web")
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

    /// The app's flavour once there is an idea to take it from; ink before that.
    private var flavor: Flavor? {
        guard let title = model.ideaTitle, model.phase == .working || model.phase == .showing else { return nil }
        return Flavor.of(title)
    }

    /// What Ori is doing: reading your screen, folding the app, pleased with it, or stuck.
    private var oriMood: OriMood {
        switch model.account {
        case .checking: return .idle
        case .unreachable, .signedOut: return .still
        case .signedIn:
            switch model.phase {
            case .asking: return model.readingScreen ? .reading : .idle
            case .working: return .folding
            case .failed: return .stuck
            case .showing: return model.changing ? .folding : .done
            }
        }
    }

    private var isFailed: Bool { if case .failed = model.phase { return true } else { return false } }

    @ViewBuilder private var content: some View {
        if let search = model.point {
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
            Message(text: "Can't reach Origami at \(Config.origin.absoluteString). \(why)", button: ("Try again", actions.reload))
        case .signedOut:
            Message(text: "Sign in to make apps from what's on your screen. It's the same account as the Origami site.", button: ("Sign in with Google", actions.signIn))
        case .signedIn:
            switch model.phase {
            case .asking: AskView(model: model, selectOnScreen: actions.selectOnScreen)
            case .working: WorkingView(model: model)
            case .failed(let why): Message(text: why, button: ("Try again", model.make), secondary: ("Change what's used", { model.phase = .asking }))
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
    let text: String
    let button: (String, () -> Void)
    var secondary: (String, () -> Void)?

    var body: some View {
        HStack(spacing: 20) {
            PaperStack(flavor: .lavender, mood: .still)
            VStack(alignment: .leading, spacing: 12) {
                Text(text).font(.system(size: 13)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                HStack {
                    Button(button.0, action: button.1).buttonStyle(.borderedProminent).tint(.white.opacity(0.9)).foregroundStyle(.black)
                    if let secondary { Button(secondary.0, action: secondary.1).buttonStyle(.bordered) }
                }
                .controlSize(.regular)
                Text("Point works offline. Press ⌃⌥F to find text on your Mac.").font(.system(size: 11)).foregroundStyle(Flavor.mint.color)
            }
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading).background(.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 18))
        .padding(.horizontal, 14).padding(.bottom, 16)
    }
}

private struct PaperStack: View {
    let flavor: Flavor
    let mood: OriMood
    var body: some View {
        ZStack {
            Ori(flavor: .peach, mood: .still, size: 43).rotationEffect(.degrees(-19)).offset(x: -7, y: -2)
            Ori(flavor: flavor == .mint ? .lavender : .mint, mood: .still, size: 44).rotationEffect(.degrees(-4)).offset(y: -3)
            Ori(flavor: flavor, mood: mood, size: 45).rotationEffect(.degrees(10)).offset(x: 6, y: 3)
        }.frame(width: 61, height: 56).accessibilityHidden(true)
    }
}

private struct Desk: ViewModifier {
    let color: Color
    func body(content: Content) -> some View {
        content.padding(.horizontal, 16).frame(height: 88)
            .background(RoundedRectangle(cornerRadius: 18).fill(color.opacity(0.13)))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(color.opacity(0.20)))
    }
}

private struct PointView: View {
    @ObservedObject var model: NotchModel
    let search: WindowSearch
    let actions: NotchActions
    @FocusState private var focused: Bool
    private let tint = Flavor.mint.color

    var body: some View {
        let matches = search.matches
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 15) {
                PaperStack(flavor: .mint, mood: search.loading ? .reading : .idle)
                VStack(alignment: .leading, spacing: 6) {
                    TextField("Find text on screen", text: Binding(get: { model.point?.query ?? "" }, set: { model.point?.query = $0 }))
                        .textFieldStyle(.plain).font(.system(size: 20)).focused($focused)
                        .onSubmit { if let first = matches.first { actions.find(first) } }
                    Label(search.loading ? "Reading visible windows…" : "Only on this Mac  ·  \(search.windows.count) windows", systemImage: "lock")
                        .font(.system(size: 12)).foregroundStyle(tint)
                }
                Button(action: actions.refreshPoint) {
                    Image(systemName: "arrow.clockwise").frame(width: 34, height: 34)
                        .background(Circle().fill(tint.opacity(0.15))).foregroundStyle(tint)
                }.buttonStyle(PressStyle()).disabled(search.loading).help("Read windows again")
            }.modifier(Desk(color: tint))
            if let problem = search.problem {
                Text(problem).fixedSize(horizontal: false, vertical: true)
            } else if search.loading {
                ProgressView().controlSize(.small)
            } else if search.windows.isEmpty {
                Text("No readable windows. Open a document and refresh.")
            } else if search.query.trimmingCharacters(in: .whitespacesAndNewlines).count < 2 {
                Text("Search " + search.windows.map(\.app).joined(separator: ", ") + "  ·  Type at least two characters").lineLimit(2)
            } else if matches.isEmpty {
                Text("No match. Try a shorter phrase or refresh after switching windows.")
            }
            ForEach(matches) { match in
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
                        Image(systemName: match.id == matches.first?.id ? "return" : "arrow.up.right").foregroundStyle(tint)
                    }.padding(.horizontal, 13).frame(height: 50)
                        .background(.white.opacity(match.id == matches.first?.id ? 0.10 : 0.045), in: RoundedRectangle(cornerRadius: 12))
                }.buttonStyle(PressStyle()).help("Bring forward and highlight")
            }
        }
        .font(.system(size: 12)).padding(.horizontal, 16).padding(.bottom, 18)
        .onAppear { focused = true }
    }
}

// MARK: Asking

private struct AskView: View {
    @ObservedObject var model: NotchModel
    let selectOnScreen: () -> Void
    @FocusState private var focused: Bool
    private let tint = Flavor.lavender.color

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if model.adding {
                HStack(spacing: 10) {
                    Ori(flavor: model.ideaTitle.map(Flavor.of), mood: model.changing ? .reading : .still, size: 30)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(model.ideaTitle ?? "Current app").font(.system(size: 15)).lineLimit(1)
                        Text(model.changing ? model.stage ?? "Adding…" : "Add new items and keep your settings")
                            .font(.system(size: 11)).foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button("Cancel", action: model.cancelAdding).disabled(model.changing)
                    Button("Add \(model.included.count)", action: model.make)
                        .buttonStyle(.borderedProminent).tint(.white).foregroundStyle(.black)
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
                HStack(spacing: 14) {
                    PaperStack(flavor: .lavender, mood: model.readingScreen ? .reading : .idle)
                    VStack(alignment: .leading, spacing: 6) {
                        TextField(model.question == nil ? "What should I make?" : "Your answer", text: $model.goal)
                            .textFieldStyle(.plain).font(.system(size: 20)).focused($focused).onSubmit(model.make)
                        HStack(spacing: 6) {
                            if model.talk == .listening { LevelMeter(level: model.level) }
                            else { Image(systemName: "waveform") }
                            Text(model.talk == .idle ? "Hold \(Config.talkLabel) to speak" : model.talk == .listening ? "Listening…" : "Transcribing…")
                            if model.goal.isEmpty && model.question == nil && model.canMake {
                                Text(model.fragment == nil ? "·  ↵  Choose for me" : "·  ↵  Add context")
                            }
                        }.font(.system(size: 12)).foregroundStyle(tint)
                    }
                    Button(action: model.make) {
                        Image(systemName: "arrow.up").font(.system(size: 19)).frame(width: 38, height: 38)
                            .background(Circle().fill(model.canMake ? tint : tint.opacity(0.18)))
                            .foregroundStyle(model.canMake ? Color.black : tint)
                    }.buttonStyle(PressStyle()).disabled(!model.canMake || model.talk != .idle)
                        .help(model.included.isEmpty ? "Choose a source first" : "Continue (Return)")
                }.modifier(Desk(color: tint))
                if !model.choices.isEmpty {
                    Flow {
                        ForEach(model.choices, id: \.self) { choice in
                            Button { model.goal = choice; model.make() } label: { Text(choice).lineLimit(1).frame(maxWidth: 440) }
                                .buttonStyle(.bordered).disabled(!model.canMake)
                        }
                    }
                } else if model.question == nil && model.talk == .idle {
                    HStack(spacing: 8) {
                        hint("Compare", "slider.horizontal.3", .blueberry, "Compare options by the differences that matter. Let me adjust priorities.")
                        hint("Plan", "calendar", .peach, "Make a schedule with adjustable times and a checklist.")
                        hint("Track", "checklist", .mint, "Track status, notes and next steps for each item.")
                        hint("Study", "rectangle.stack", .strawberry, "Quiz me with flashcards. Let me retry missed questions.")
                    }
                }
            }
            if model.readingScreen {
                HStack(spacing: 6) {
                    Ori(mood: .reading, size: 14)
                    Text("Reading your screen").font(.system(size: 11)).foregroundStyle(.secondary)
                }
            } else {
                Chips(model: model, selectOnScreen: selectOnScreen)
                    .disabled(model.changing).transition(.opacity)
                if !model.included.isEmpty {
                    if model.reviewing {
                        ScrollView {
                            VStack(alignment: .leading, spacing: 10) {
                                ForEach(model.included) { source in
                                    VStack(alignment: .leading, spacing: 4) {
                                        Label(source.app, systemImage: source.symbol).foregroundStyle(.secondary)
                                        switch source.kind {
                                        case .selection(let text): Text(text)
                                        case .tab(let url, _): Text(url)
                                        case .window(_, let lines): Text(lines.joined(separator: "\n"))
                                        case .shot(let shot):
                                            if shot.needsPicture {
                                                Image(nsImage: NSImage(cgImage: shot.image, size: .zero)).resizable().scaledToFit().frame(maxHeight: 112)
                                                Text("Sent as a picture").foregroundStyle(.secondary)
                                            } else {
                                                Text(shot.lines.joined(separator: "\n"))
                                            }
                                        }
                                    }.frame(maxWidth: .infinity, alignment: .leading)
                                }
                            }.font(.system(size: 12)).textSelection(.enabled).padding(10)
                        }.frame(height: 140).background(RoundedRectangle(cornerRadius: 10).fill(.white.opacity(0.06)))
                    }
                    if !model.canMake && !model.changing && model.talk == .idle {
                        Text("Use up to 12 sources and 4 screen regions.").font(.system(size: 11)).foregroundStyle(.secondary)
                    }
                }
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
        .animation(Motion.contentIn, value: model.readingScreen)
        .animation(Motion.contentIn, value: model.talk)
        .onAppear { focused = !model.adding }
        .onChange(of: model.question) { focused = true }
    }

    private func hint(_ name: String, _ icon: String, _ flavor: Flavor, _ request: String) -> some View {
        Button { model.goal = request; focused = true } label: {
            Label(name, systemImage: icon).font(.system(size: 12))
                .frame(maxWidth: .infinity).frame(height: 32)
                .foregroundStyle(flavor.color)
                .background(flavor.color.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
        }.buttonStyle(PressStyle()).help(request)
    }
}

private struct Chips: View {
    @ObservedObject var model: NotchModel
    let selectOnScreen: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 14) {
                Text(model.included.isEmpty ? "Choose sources" : "\(model.included.count) selected")
                    .foregroundStyle(.secondary)
                Spacer()
                if !model.included.isEmpty {
                    Button { model.reviewing.toggle() } label: {
                        Label(model.reviewing ? "Hide preview" : "Review before sending", systemImage: "eye")
                    }.buttonStyle(PressStyle())
                }
                Button(action: selectOnScreen) {
                    Label("Capture  \(Config.selectShortcutLabel)", systemImage: "viewfinder")
                        .foregroundStyle(Flavor.lemon.color)
                }.buttonStyle(PressStyle()).help("Drag around part of the screen")
            }.font(.system(size: 12)).padding(.top, 4)
            if !model.sources.isEmpty {
                let grid = LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 7), count: 3), spacing: 6) {
                    ForEach(model.sources) { s in
                        Chip(source: s, used: s.included) { model.toggle(s.id) }
                    }
                }
                if model.sources.count > 6 { ScrollView { grid }.frame(height: 78) }
                else { grid }
            }
        }
    }
}

private struct Chip: View {
    let source: NotchModel.Source
    let used: Bool
    let toggle: () -> Void

    var body: some View {
        Button(action: toggle) {
            HStack(spacing: 5) {
                if case .shot(let shot) = source.kind {
                    Image(nsImage: NSImage(cgImage: shot.image, size: .zero)).resizable().aspectRatio(contentMode: .fill)
                        .frame(width: 18, height: 14).clipShape(RoundedRectangle(cornerRadius: 3))
                } else if let icon = source.icon {
                    Image(nsImage: icon).resizable().frame(width: 18, height: 18)
                } else {
                    Image(systemName: source.symbol).font(.system(size: 10))
                }
                Text(source.title).lineLimit(1).truncationMode(.middle).frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: used ? "checkmark.circle.fill" : "plus").font(.system(size: 12)).foregroundStyle(used ? Flavor.mint.color : Color.white.opacity(0.48))
            }
            .font(.system(size: 11))
            .padding(.horizontal, 9).frame(height: 34)
            .background(RoundedRectangle(cornerRadius: 10).fill(used ? Flavor.mint.color.opacity(0.14) : .white.opacity(0.075)))
            .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Flavor.mint.color.opacity(used ? 0.4 : 0)))
            .foregroundStyle(.white.opacity(used ? 1 : 0.80))
            .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
        .help(used ? "\(source.app) · \(source.title) · Used. Click to leave it out." : "\(source.app) · \(source.title) · Click to use it too.")
    }
}

// MARK: Working

private struct WorkingView: View {
    @ObservedObject var model: NotchModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                PaperStack(flavor: model.ideaTitle.map(Flavor.of) ?? .lavender, mood: .folding)
                Text(model.ideaTitle ?? "Choosing what to make")
                    .font(.system(size: 15))
                    .contentTransition(.opacity)
            }
            HStack(spacing: 6) {
                ProgressView().controlSize(.mini)
                Text(model.stage ?? "Starting").font(.system(size: 11)).foregroundStyle(.secondary)
                    .contentTransition(.opacity)
            }
            VStack(alignment: .leading, spacing: 5) {
                ForEach(model.included) { s in
                    HStack(spacing: 7) {
                        Group {
                            switch s.reading {
                            case .waiting: Image(systemName: "circle").foregroundStyle(.tertiary)
                            case .reading: ProgressView().controlSize(.mini)
                            case .done: Image(systemName: "checkmark").foregroundStyle(.green)
                            case .failed: Image(systemName: "xmark").foregroundStyle(Color(red: 1, green: 0.71, blue: 0.76))
                            }
                        }
                        .transition(.opacity.combined(with: .scale(scale: reduceMotion ? 1 : 0.9)))
                        .id(s.reading)
                        .font(.system(size: 9)).frame(width: 12)
                        Text("\(s.app) · \(s.title)").lineLimit(1).truncationMode(.middle)
                        if let note = s.note { Text(note).foregroundStyle(.tertiary).lineLimit(1) }
                    }
                    .font(.system(size: 11))
                }
            }
            .animation(Motion.spring, value: model.included.map(\.reading))
            .animation(Motion.contentIn, value: model.ideaTitle)
            .animation(Motion.contentIn, value: model.stage)
            if !model.preview.isEmpty {
                VStack(alignment: .leading, spacing: 7) {
                    ForEach(Array(model.preview.enumerated()), id: \.offset) { _, row in
                        Text(row).font(.system(size: 12)).monospacedDigit().lineLimit(1).help(row)
                    }
                }.frame(maxWidth: .infinity, alignment: .leading).padding(12)
                    .background(RoundedRectangle(cornerRadius: 12).fill(.white.opacity(0.08)))
            }
            HStack(spacing: 8) {
                Text("Keep working • reopen with \(Config.shortcutLabel)").font(.system(size: 11)).foregroundStyle(.secondary)
                Spacer()
                if !model.preview.isEmpty {
                    Button("Copy preview") {
                        NSPasteboard.general.clearContents()
                        NSPasteboard.general.setString(model.preview.joined(separator: "\n"), forType: .string)
                    }.buttonStyle(.bordered).controlSize(.small)
                }
                Button("Stop", action: model.stop).buttonStyle(.bordered).controlSize(.small)
            }
        }
        .padding(.horizontal, 14).padding(.bottom, 14)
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

/// Five bars that follow the microphone while you talk. Height only through scale, so it stays
/// on the GPU; each bar answers a little later than the last, like a voice, not a block.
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
                    .animation(.timingCurve(0.23, 1, 0.32, 1, duration: 0.12).delay(Double(i) * 0.015), value: level)
            }
        }
        .frame(width: 22, height: 16)
        .accessibilityLabel("Listening")
    }
}

