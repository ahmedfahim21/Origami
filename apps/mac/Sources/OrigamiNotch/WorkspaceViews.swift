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

struct WorkspaceSidebar: View {
    let sources: [WorkspaceSource]
    let handedOff: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 9) {
                Image(nsImage: NSApp.applicationIconImage)
                    .resizable().frame(width: 34, height: 34).accessibilityHidden(true)
                Text("Origami").font(.system(size: 20))
            }.padding(.horizontal, 16)
            Text("Sources · \(sources.count)").font(.callout).foregroundStyle(.secondary).padding(.horizontal, 20)
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    ForEach(sources) { source in
                        HStack(spacing: 10) {
                            Group {
                                if let icon = source.icon {
                                    Image(nsImage: icon).resizable().scaledToFit()
                                } else {
                                    Image(systemName: source.symbol).font(.system(size: 16)).foregroundStyle(.tint)
                                }
                            }.frame(width: 24, height: 24).accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(verbatim: source.label).lineLimit(2).help(source.label)
                                if !source.label.hasPrefix(source.app) {
                                    Text(verbatim: source.app).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                                }
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityElement(children: .combine)
                    }
                }.padding(.horizontal, 18)
            }
            Label(handedOff ? "Opened in workspace" : "On this Mac", systemImage: handedOff ? "checkmark.circle" : "lock")
                .font(.callout).foregroundStyle(.secondary).padding(.horizontal, 20)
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
