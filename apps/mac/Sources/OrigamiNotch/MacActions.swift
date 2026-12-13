import AppKit
import Carbon.OpenScripting
import EventKit
import SwiftUI

extension CardDocument {
    var reviewedText: String {
        let checked = selected
        return ([card.title] + reviewedIndices.map { index in
            let row = card.rows[index]
            let prefix = card.kind == .plan ? (checked.contains(index) ? "☑ " : "☐ ") : ""
            return ([prefix + row.name] + row.details.map { "    " + $0.label + "  " + $0.value }).joined(separator: "\n")
        }).joined(separator: "\n\n")
    }

    var reminderTitles: [String] {
        let done = selected
        return reviewedIndices.filter { card.kind != .plan || !done.contains($0) }.map { card.rows[$0].name }
    }
}

enum MacActions {
    static func noteBody(_ text: String) -> String {
        text.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\n", with: "<br>")
    }

    /// Only a fixed script runs. All reviewed content travels as data in an Apple event.
    @MainActor static func createNote(_ text: String) throws {
        let source = """
        on createnote(contentText)
          tell application "Notes"
            set newNote to make new note at default account with properties {body:contentText}
            show newNote
            activate
          end tell
        end createnote
        """
        guard let script = NSAppleScript(source: source) else { throw CocoaError(.coderInvalidValue) }
        let event = NSAppleEventDescriptor(eventClass: UInt32(kASAppleScriptSuite), eventID: UInt32(kASSubroutineEvent),
            targetDescriptor: nil, returnID: AEReturnID(kAutoGenerateReturnID), transactionID: AETransactionID(kAnyTransactionID))
        event.setParam(NSAppleEventDescriptor(string: "createnote"), forKeyword: UInt32(keyASSubroutineName))
        let args = NSAppleEventDescriptor.list()
        args.insert(NSAppleEventDescriptor(string: noteBody(text)), at: 1)
        event.setParam(args, forKeyword: keyDirectObject)
        var error: NSDictionary?
        script.executeAppleEvent(event, error: &error)
        if let error { throw CardDocument.DocumentError(message: error[NSAppleScript.errorMessage] as? String ?? "Couldn’t create a note.") }
    }

    @MainActor static func reminders(_ titles: [String], due: Date? = nil) async throws {
        guard !titles.isEmpty else { throw CardDocument.DocumentError(message: "No remaining items.") }
        let store = EKEventStore()
        guard try await store.requestFullAccessToReminders(), let list = store.defaultCalendarForNewReminders() else {
            throw CardDocument.DocumentError(message: "Allow Reminders in Privacy & Security and choose a default list in Reminders.")
        }
        for title in titles {
            let reminder = EKReminder(eventStore: store)
            reminder.title = title
            reminder.calendar = list
            if let due {
                reminder.dueDateComponents = Calendar.current.dateComponents([.year,.month,.day,.hour,.minute], from: due)
                reminder.addAlarm(EKAlarm(absoluteDate: due))
            }
            try store.save(reminder, commit: false)
        }
        try store.commit()
    }
}

struct AppleActions: View {
    let document: CardDocument
    @State private var completed = Set<String>()
    @State private var busy = false
    @State private var failure: String?
    @State private var confirm = false
    @State private var saved: URL?

    var body: some View {
        let titles = document.reminderTitles
        VStack(alignment: .leading, spacing: 12) {
            Text("Send to Mac apps").font(.title2)
            Text("Notes receives the text below. Reminders receives one title per unfinished or shortlisted item.").foregroundStyle(.secondary)
            ScrollView {
                Text(document.reviewedText).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).padding()
            }.background(.quaternary.opacity(0.35), in: RoundedRectangle(cornerRadius: 10))
            if let failure { Text(failure).foregroundStyle(.red).textSelection(.enabled) }
            HStack {
                Button(completed.contains("note") ? "Note created" : "Create note") {
                    do {
                        try MacActions.createNote(document.reviewedText)
                        completed.insert("note")
                        failure = nil
                    } catch { failure = error.localizedDescription }
                }.disabled(completed.contains("note"))
                if !titles.isEmpty {
                    Button(completed.contains("tasks") ? "Reminders added" : "Add \(titles.count) to Reminders…") {
                        confirm = true
                    }.disabled(busy || completed.contains("tasks"))
                    if busy { ProgressView().controlSize(.small) }
                }
                Spacer()
                if let saved {
                    Button("Show in Finder") { NSWorkspace.shared.activateFileViewerSelecting([saved]) }
                } else {
                    Button("Save text…") {
                        do {
                            try save(.plainText, document.suggestedName + ".txt") {
                                try document.reviewedText.write(to: $0, atomically: true, encoding: .utf8)
                                saved = $0
                            }
                        } catch { failure = error.localizedDescription }
                    }
                }
            }
        }
        .confirmationDialog("Add \(titles.count) items to your default Reminders list?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Add reminders") {
                busy = true
                Task {
                    defer { busy = false }
                    do {
                        try await MacActions.reminders(titles)
                        completed.insert("tasks")
                        failure = nil
                    } catch { failure = error.localizedDescription }
                }
            }
        } message: {
            Text(titles.prefix(5).joined(separator: "\n") + (titles.count > 5 ? "\n…and \(titles.count - 5) more" : ""))
        }
    }
}
