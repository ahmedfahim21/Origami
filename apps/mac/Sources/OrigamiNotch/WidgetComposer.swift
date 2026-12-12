import SwiftUI

struct WidgetComposer: View {
    @Binding var draft: WidgetDraft
    let add: (WidgetDraft) -> Void
    let review: (DesktopCard) -> Void
    let cancel: () -> Void
    @FocusState private var editing: Bool
    @State private var exportNotice: String?

    var body: some View {
        let result = Result { try draft.card() }
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Image(systemName: "square.grid.2x2").foregroundStyle(.secondary)
                TextField("Name your widget", text: $draft.title)
                    .textFieldStyle(.plain).font(.title2)
                Label("On this Mac", systemImage: "lock").foregroundStyle(.secondary).font(.callout)
            }
            Picker("Widget format", selection: $draft.format) {
                ForEach(WidgetDraft.Format.allCases) { format in
                    Text(format.rawValue).tag(format)
                }
            }
            .labelsHidden().pickerStyle(.segmented)
            Text(draft.format.hint).font(.callout).foregroundStyle(.secondary)
            ZStack {
                TextEditor(text: $draft.text)
                    .focused($editing)
                    .scrollContentBackground(.hidden)
                    .font(.body).lineSpacing(4)
                    .padding(10).disabled(draft.loading)
                    .accessibilityLabel("Widget contents")
                if draft.loading { ProgressView().controlSize(.small) }
            }
            .frame(height: 148)
            .background(.white.opacity(0.09), in: RoundedRectangle(cornerRadius: 12))
            HStack(spacing: 12) {
                switch result {
                case .success(let card):
                    Text("\(card.rows.count) \(card.rows.count == 1 ? "item" : "items")").monospacedDigit()
                        .foregroundStyle(.secondary)
                    Spacer()
                    Button("Cancel", action: cancel).buttonStyle(.borderless)
                    Button("Open floating card") { add(draft) }.disabled(draft.loading)
                    Button("Use in apps…") { review(card) }
                        .help("Review, share or create a desktop snapshot")
                        .buttonStyle(.borderedProminent).keyboardShortcut(.return, modifiers: .command)
                        .disabled(draft.loading)
                case .failure(let error):
                    if !draft.loading {
                        Text(draft.text.isEmpty ? "Type or paste your items" : error.localizedDescription)
                            .foregroundStyle(.secondary).lineLimit(2)
                    }
                    Spacer()
                    Button("Cancel", action: cancel).buttonStyle(.borderless)
                    Button("Open floating card") { add(draft) }.disabled(true)
                }
            }.font(.callout)
            if draft.format == .checklist, case .success(let card) = result, card.initiallyDone.count < card.rows.count {
                Divider()
                HStack {
                    Image(systemName: "square.grid.2x2").foregroundStyle(.mint)
                    Text(exportNotice ?? "Use with Origami Checklist in Edit Widgets.").font(.callout)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer()
                    Button("Copy for Widget") {
                        exportNotice = WidgetExport.copy(card.remaining(card.initiallyDone)) ? WidgetExport.instructions : "Couldn’t copy the list."
                    }
                }
            }
        }
        .padding(.horizontal, 18).padding(.bottom, 18)
        .onAppear { editing = !draft.loading }
        .onChange(of: draft.loading) { editing = !draft.loading }
    }
}
