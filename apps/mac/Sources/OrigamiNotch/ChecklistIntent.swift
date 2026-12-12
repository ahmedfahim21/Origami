import AppIntents

struct MakeChecklistIntent: AppIntent {
    static var title: LocalizedStringResource = "Make Desktop Checklist"
    static var description = IntentDescription("Turn one line per item into a floating checklist on this Mac.")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "Text") var text: String
    @Parameter(title: "Title", default: "Checklist") var titleText: String

    @MainActor func perform() async throws -> some IntentResult {
        try CardWindows.shared.makeList(text, title: titleText)
        return .result()
    }
}

struct OrigamiShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: MakeChecklistIntent(), phrases: ["Make a checklist in \(.applicationName)"],
                    shortTitle: "Make Checklist", systemImageName: "checklist")
    }
}

struct ExportOrigamiPDFIntent: AppIntent {
    static var title: LocalizedStringResource = "Make Origami PDF"
    static var description = IntentDescription("Return a checklist PDF from lines, a study guide from question :: answer pairs, or a comparison from a table with headers.")

    @Parameter(title: "Text") var text: String
    @Parameter(title: "Title", default: "") var titleText: String

    @MainActor func perform() async throws -> some IntentResult & ReturnsValue<IntentFile> {
        let card = try WidgetDraft(text: text, title: titleText).card()
        let pdf = try CardDocument(card, done: card.initiallyDone).answerPDF()
        return .result(value: pdf.intentFile)
    }
}
