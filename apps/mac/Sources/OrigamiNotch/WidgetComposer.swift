import SwiftUI

extension NotchModel {
    /// SwiftUI may read an outgoing editor during its last layout pass or commit
    /// a field after dismissal. Only the current draft may receive those writes.
    func editorBinding(for draft: WidgetDraft) -> Binding<WidgetDraft> {
        Binding(get: {
            guard let current = self.widgetDraft, current.id == draft.id else { return draft }
            return current
        }, set: { value in
            guard self.widgetDraft?.id == draft.id, value.id == draft.id else { return }
            self.widgetDraft = value
        })
    }
}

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
                PaperIcon(.widget, size: 21)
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
                TextEditor(text: $draft.editorText)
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
                    Menu("More") {
                        Button("Open floating window") { add(draft) }
                        Button("Review and export…") { review(card) }
                        if card.kind == .plan, card.initiallyDone.count < card.rows.count {
                            Button("Copy unfinished tasks for Origami Checklist") {
                                exportNotice = WidgetExport.copy(card.remaining(card.initiallyDone)) ? WidgetExport.instructions : "Couldn’t copy the list."
                            }
                        }
                    }.fixedSize().disabled(draft.loading)
                    Button("Desktop widget…") {
                        var widget = card
                        widget.openWidget = true
                        review(widget)
                    }
                        .help("Preview a desktop widget and choose its slot")
                        .buttonStyle(.borderedProminent).keyboardShortcut(.return, modifiers: .command)
                        .disabled(draft.loading)
                case .failure(let error):
                    if !draft.loading {
                        Text(draft.text.isEmpty ? "Type or paste your items" : error.localizedDescription)
                            .foregroundStyle(.secondary).lineLimit(2)
                    }
                    Spacer()
                    Button("Cancel", action: cancel).buttonStyle(.borderless)
                }
            }.font(.callout)
            if let exportNotice { Text(exportNotice).font(.callout).foregroundStyle(.secondary) }
        }
        .padding(.horizontal, 18).padding(.bottom, 18)
        .onAppear { editing = !draft.loading }
        .onChange(of: draft.loading) { editing = !draft.loading }
    }
}
