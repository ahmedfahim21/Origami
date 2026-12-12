import SwiftUI

/// Sizes the controller and the views agree on.
enum NotchLayout {
    static let compactWidth: CGFloat = 560
    static let header: CGFloat = 40
    static let changeBar: CGFloat = 60
}

struct NotchActions {
    var close: () -> Void
    /// Esc: closes at once, like the shortcut.
    var closeByKey: () -> Void
    var selectOnScreen: () -> Void
    var signIn: () -> Void
    var reload: () -> Void
}

/// Everything in the panel except the app itself, which the controller shows in a web view
/// in the space `showing` leaves clear.
struct NotchRoot: View {
    @ObservedObject var model: NotchModel
    let notchHeight: CGFloat
    let openSize: CGSize
    let actions: NotchActions

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear.frame(height: notchHeight)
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
        .frame(width: model.phase == .showing ? openSize.width : NotchLayout.compactWidth, height: model.phase == .showing ? openSize.height : nil, alignment: .top)
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
        .onExitCommand(perform: actions.closeByKey)
    }

    private var header: some View {
        HStack(spacing: 6) {
            Ori(flavor: flavor, mood: oriMood, size: 15)
            Text(model.phase == .showing ? (model.ideaTitle ?? "Origami") : "Origami")
                .font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(1)
            Spacer()
            if model.phase == .showing || isFailed {
                HeaderButton(symbol: "plus", label: "New", action: model.startOver)
            }
            if model.appId != nil {
                HeaderButton(symbol: "arrow.up.right.square", label: "Open in Origami", action: model.openInOrigami)
            }
            HeaderButton(symbol: "xmark", label: nil, action: actions.close).help("Close (Esc)")
        }
        .padding(.horizontal, 14)
        .frame(height: NotchLayout.header)
    }

    /// Which screen is showing; a change fades the new one in.
    private var contentKey: String {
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
        .foregroundStyle(.secondary)
        .background(RoundedRectangle(cornerRadius: 6).fill(.white.opacity(0.06)))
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
        VStack(alignment: .leading, spacing: 12) {
            Text(text).font(.system(size: 13)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            HStack {
                Button(button.0, action: button.1).buttonStyle(.borderedProminent).tint(.white.opacity(0.9)).foregroundStyle(.black)
                if let secondary { Button(secondary.0, action: secondary.1).buttonStyle(.bordered) }
            }
            .controlSize(.regular)
        }
        .padding(.horizontal, 14).padding(.bottom, 16)
    }
}

// MARK: Asking

private struct AskView: View {
    @ObservedObject var model: NotchModel
    let selectOnScreen: () -> Void
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                if model.talk == .listening { LevelMeter(level: model.level).transition(.opacity) }
                if model.talk == .hearing { Ori(mood: .reading, size: 16).transition(.opacity) }
                TextField(model.talk == .listening ? "Listening…" : model.talk == .hearing ? "Hearing you…" : "What should I make from this?  Or hold \(Config.talkLabel) and say it", text: $model.goal)
                    .textFieldStyle(.plain)
                    .font(.system(size: 15))
                    .focused($focused)
                    .onSubmit(model.make)
                Button(action: model.make) {
                    Image(systemName: "arrow.up").font(.system(size: 12)).frame(width: 26, height: 26)
                        .background(Circle().fill(model.canMake ? .white : .white.opacity(0.15)))
                        .foregroundStyle(model.canMake ? .black : .secondary)
                }
                .buttonStyle(PressStyle())
                .disabled(!model.canMake)
                .help(model.included.isEmpty ? "Choose something to use first" : "Make it (Return)")
            }
            .padding(.horizontal, 12).padding(.vertical, 9)
            .background(RoundedRectangle(cornerRadius: 12).fill(.white.opacity(0.07)))

            if model.readingScreen {
                HStack(spacing: 6) {
                    Ori(mood: .reading, size: 14)
                    Text("Reading your screen").font(.system(size: 11)).foregroundStyle(.secondary)
                }
            } else {
                Chips(model: model, selectOnScreen: selectOnScreen)
                    .transition(.opacity)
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
        .onAppear { focused = true }
    }
}

private struct Chips: View {
    @ObservedObject var model: NotchModel
    let selectOnScreen: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// Moves a chip between "used" and "also on screen", sliding it there unless motion is reduced.
    private func move(_ id: String) {
        withAnimation(reduceMotion ? nil : Motion.spring) { model.toggle(id) }
    }

    var body: some View {
        let used = model.sources.filter(\.included)
        let offered = model.sources.filter { !$0.included }
        VStack(alignment: .leading, spacing: 8) {
            Flow(spacing: 6) {
                ForEach(used) { s in Chip(source: s, used: true) { move(s.id) } }
                Button(action: selectOnScreen) {
                    Label("Select on screen", systemImage: "viewfinder").font(.system(size: 11))
                        .padding(.horizontal, 9).padding(.vertical, 5)
                        .overlay(Capsule().strokeBorder(.white.opacity(0.18), style: StrokeStyle(lineWidth: 1, dash: [3, 3])))
                        .contentShape(Capsule())
                }
                .buttonStyle(PressStyle())
                .foregroundStyle(.secondary)
                .help("Drag over anything on screen to use it (\(Config.selectShortcutLabel))")
            }
            if !offered.isEmpty {
                Text("Also on screen").font(.system(size: 11)).foregroundStyle(.tertiary)
                Flow(spacing: 6) {
                    ForEach(offered) { s in Chip(source: s, used: false) { move(s.id) } }
                }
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
                    Image(nsImage: icon).resizable().frame(width: 14, height: 14)
                } else {
                    Image(systemName: source.symbol).font(.system(size: 10))
                }
                Text(source.title).lineLimit(1).truncationMode(.middle).frame(maxWidth: 220, alignment: .leading)
                Image(systemName: used ? "xmark" : "plus").font(.system(size: 8)).foregroundStyle(.tertiary)
            }
            .font(.system(size: 11))
            .padding(.horizontal, 8).padding(.vertical, 4)
            .background(Capsule().fill(.white.opacity(used ? 0.12 : 0.04)))
            .foregroundStyle(used ? .primary : .secondary)
            .contentShape(Capsule())
        }
        .buttonStyle(PressStyle())
        .help(used ? "\(source.app) · Used. Click to leave it out." : "\(source.app) · Click to use it too.")
    }
}

// MARK: Working

private struct WorkingView: View {
    @ObservedObject var model: NotchModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Ori(flavor: model.ideaTitle.map(Flavor.of), mood: .folding, size: 30)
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
            HStack {
                Spacer()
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
                HStack(spacing: 8) {
                    TextField(placeholder, text: $model.change)
                        .textFieldStyle(.plain).font(.system(size: 13))
                        .onSubmit(model.sendChange)
                        .disabled(model.changing || model.appId == nil)
                    if model.changing { ProgressView().controlSize(.mini) }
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
        if model.changing { return "Changing the app" }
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

