import AppKit
import SwiftUI

/// Keep the notch's reviewed labels and icons, never copies of the source content.
struct WorkspaceSource: Identifiable {
    let id: String
    let label: String
    let app: String
    let icon: NSImage?
    let symbol: String

    init(_ source: NotchModel.Source) {
        id = source.id
        label = source.sendLabel
        app = source.app
        icon = source.icon
        symbol = source.symbol
    }
}

/// The same source identity at both ends of the handoff. Only the app icon
/// and reviewed label travel here, even for screenshots or selected text.
struct ReviewedSourceLabel: View {
    let source: WorkspaceSource
    let compact: Bool

    var body: some View {
        HStack(spacing: compact ? 5 : 9) {
            Group {
                if let icon = source.icon {
                    Image(nsImage: icon).resizable().scaledToFit()
                } else {
                    Image(systemName: source.symbol).foregroundStyle(.tint)
                }
            }
            .frame(width: compact ? 15 : 23, height: compact ? 15 : 23)
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: source.label).lineLimit(compact ? 1 : 2).truncationMode(.middle)
                if !compact && !source.label.hasPrefix(source.app) {
                    Text(verbatim: source.app).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

// A redeemed selection is only the start of work. Preserve the clock when
// the workspace reports a new title or stage, and stop it on user input.
enum WorkspaceActivity: Equatable {
    case local, building(Date), paused, opening

    func updated(busy: Bool, now: Date = .now) -> Self {
        guard busy else { return .paused }
        if case .building = self { return self }
        return .building(now)
    }
}

struct WorkspaceSidebar: View {
    let sources: [WorkspaceSource]
    var activity: WorkspaceActivity = .local

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var settled = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Selected sources").font(.title3)
                Spacer()
                Text("\(sources.count)").monospacedDigit().foregroundStyle(.secondary)
            }.padding(.horizontal, 16)
            ScrollView {
                VStack(spacing: 6) {
                    ForEach(sources) { source in
                        ReviewedSourceLabel(source: source, compact: false)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 10).padding(.vertical, 9)
                            .background(.quaternary.opacity(0.45), in: RoundedRectangle(cornerRadius: 12))
                            .help(source.label)
                    }
                }.padding(.horizontal, 9)
            }
            // Move the viewport with its contents so the top edge never clips a source.
            .offset(y: settled || reduceMotion ? 0 : -6)
            .opacity(settled || reduceMotion ? 1 : 0.75)
            .onAppear {
                guard !settled else { return }
                withAnimation(reduceMotion ? nil : Motion.contentIn) { settled = true }
            }
            Group {
                switch activity {
                case .local:
                    Label("On this Mac", systemImage: "lock")
                case .building(let start):
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small).accessibilityHidden(true)
                        Text("Building").fixedSize()
                        Text(start, style: .timer).monospacedDigit().foregroundStyle(.secondary)
                    }.accessibilityElement(children: .combine)
                case .paused:
                    Label("Waiting for you", systemImage: "pause.circle")
                case .opening:
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Text("Opening app")
                    }
                }
            }.font(.callout).padding(.horizontal, 20)
        }
        .padding(.vertical, 18)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct WorkspaceOpening: View {
    let selection: Bool
    let needsSelection: Bool
    var error: String?
    var retry: () -> Void

    private var heading: String {
        if error != nil { return "Couldn’t open the workspace" }
        return selection ? "Opening your selection" : "Opening workspace"
    }

    var body: some View {
        VStack(spacing: 14) {
            if error != nil {
                Image(systemName: "rectangle.badge.exclamationmark")
                    .font(.system(size: 40)).foregroundStyle(.secondary).accessibilityHidden(true)
            } else {
                Ori(mood: .folding, size: 72).accessibilityHidden(true)
            }
            Text(heading).font(.system(size: 23)).accessibilityAddTraits(.isHeader)
            if let error {
                Text(error).foregroundStyle(.secondary).textSelection(.enabled)
                if selection {
                    Label("Your selection is still on this Mac.", systemImage: "lock")
                        .font(.callout).foregroundStyle(.secondary)
                }
                Button(needsSelection ? "Choose Sources Again" : "Try Again", action: retry)
                    .controlSize(.large).buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction).padding(.top, 4)
            } else {
                ProgressView().controlSize(.small)
            }
        }
        .multilineTextAlignment(.center)
        .padding(22)
        .frame(maxWidth: 440)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .windowBackgroundColor))
    }
}
