import Foundation

/// Local matches are hints, never consent to send more sources. Match the selected text first,
/// then the titles of related documents, messages, events and tabs.
enum Suggestions {
    struct Idea: Equatable {
        let label: String
        let request: String

        init(_ label: String, _ request: String? = nil) {
            self.label = label
            self.request = request ?? label
        }
    }

    struct Match: Equatable {
        let actions: [Idea]
        let related: [String]
    }

    private struct Topic {
        let terms: Regex<Substring>
        let actions: [Idea]
    }

    private static let topics: [Topic] = [
        Topic(terms: #/\b(?:invoices?|receipts?|expenses?|reimbursement|payments?|spending|bills?|paid by)\b/#,
              actions: [Idea("Track expenses", "Keep each expense with its payer, amount, currency and source row. Total by payer and flag possible duplicates."),
                        Idea("Split costs", "Split the stated amounts between the people listed, with editable shares and a running balance for each person.")]),
        Topic(terms: #/\b(?:workouts?|gym|running|strength training|reps|cycling)\b/#,
              actions: [Idea("Log a workout", "Build an editable training log from the exercises shown, with sets, reps and rest timers where specified."), Idea("Track sessions")]),
        Topic(terms: #/\b(?:playlist|albums?|songs?|setlist|guitar)\b/#,
              actions: [Idea("Order a setlist", "Reorder the tracks and total known durations. Let me fill in missing times."), Idea("Make a practice plan")]),
        Topic(terms: #/\b(?:iphone|galaxy s\d+|oneplus|pixel \d+|smartphones?|mobile phones?)\b/#,
              actions: [Idea("Compare phones", "Compare the phone models by storage, size, price and trade-offs. Let me enter missing offers and discounts in rupees."),
                        Idea("Compare deals", "Compare net prices for equivalent variants. Let me change discounts and exchange values.")]),
        Topic(terms: #/\b(?:iit|nit|bits pilani|josaa|colleges?|admissions?|b\.?tech|counselling)\b/#,
              actions: [Idea("Compare colleges", "Compare my college and branch options. Let me set priorities, filter by budget and shortlist. Flag missing or incomparable fees."),
                        Idea("Track deadlines", "Build a checklist of application requirements, deadlines and missing documents.")]),
        Topic(terms: #/\b(?:jaipur|hampi|goa|flights?|trips?|hotels?|itinerary|boarding pass|train tickets?|irctc|itineraries)\b/#,
              actions: [Idea("Plan each day", "Make a day-by-day itinerary with adjustable start times and checkable stops. Keep booked times fixed."),
                        Idea("Track expenses"), Idea("Make a packing list")]),
        Topic(terms: #/\b(?:rent|[1-5] ?bhk|flats?|apartments?|lease)\b/#,
              actions: [Idea("Compare flats", "Compare monthly rent, deposit, commute and move-in costs within my budget."),
                        Idea("Plan a move")]),
        Topic(terms: #/\b(?:kannada|phrases|vocabulary|flashcards|glossary)\b/#,
              actions: [Idea("Quiz me"), Idea("Make flashcards"), Idea("Practise phrases")]),
        Topic(terms: #/\b(?:study|interviews?|graphs?|coding|exams?|neet|jee|syllabus|leetcode|revision|lecture|coursework)\b/#,
              actions: [Idea("Make a study plan", "Make an adjustable study schedule from the topics in these materials. Include review days and progress by topic."),
                        Idea("Quiz me"), Idea("Make flashcards")]),
        Topic(terms: #/\b(?:meeting|agenda|standup|sync|follow[- ]?ups?|minutes|action items?|sprint|kickoff|retro|handover)\b/#,
              actions: [Idea("Track follow-ups", "Turn commitments into checkable actions. Include owners and due dates only where stated."),
                        Idea("Plan my week"), Idea("List decisions")]),
        Topic(terms: #/\b(?:recipe|cooking|meal|dinner|ingredients|breakfast|lunch|groceries)\b/#,
              actions: [Idea("Shopping list"), Idea("Plan cooking times"), Idea("Scale portions")]),
        Topic(terms: #/\b(?:bug|error|exception|crash|stack trace|issue|regression|pull request)\b/#,
              actions: [Idea("Triage issues"), Idea("Test checklist"), Idea("Track fixes")]),
    ]

    private static func topic(in text: String) -> Int? {
        let normalized = text.prefix(1800).lowercased()
        return topics.firstIndex { normalized.contains($0.terms) }
    }

    struct Title: Hashable {
        let app: String
        let name: String
    }

    struct Hint: Equatable {
        let action: Idea
        let titles: [Title]
    }

    /// Require two distinct, related titles, including the foreground context.
    static func ambient(_ titles: [Title]) -> Hint? {
        guard let front = titles.first, let focus = topic(in: front.name) else { return nil }
        var seen = Set<String>()
        let matches = titles.filter { title in
            let key = title.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            return topic(in: key) == focus && seen.insert(key).inserted
        }
        guard matches.count >= 2, let action = topics[focus].actions.first else { return nil }
        return Hint(action: action, titles: Array(matches.prefix(12)))
    }

    /// Keep ambient hints grounded in window titles. Only inspect body text on included sources.
    static func match(_ sources: [NotchModel.Source], excluding skipped: Set<String>, vague: Bool) -> Match {
        let picked = sources.filter(\.included)
        let apps = Set(picked.map(\.app))
        let hasExplicitInput = picked.contains {
            switch $0.kind { case .selection, .shot, .file: true; default: false }
        }
        let details = picked.map { item -> String in
            switch item.kind {
            case .selection(let text): return String(text.prefix(1500))
            case .file(let file): return file.name + " " + file.lines.prefix(10).joined(separator: " ")
            case .window(_, let lines): return lines.prefix(10).joined(separator: " ")
            case .shot(let shot): return shot.lines.prefix(10).joined(separator: " ")
            case .tab: return ""
            }
        }
        let selected = zip(picked, details).compactMap { item, text -> Int? in
            switch item.kind { case .selection, .shot, .file: return topic(in: text); default: return nil }
        }.first
        let focus = selected ?? picked.compactMap { topic(in: $0.title) }.first ?? details.compactMap { topic(in: $0) }.first
        let candidates = sources.filter { item in
            guard !item.included, !skipped.contains(item.id) else { return false }
            switch item.kind {
            case .window: return !hasExplicitInput || !apps.contains(item.app)
            case .tab: return true
            default: return false
            }
        }
        let groups = Dictionary(grouping: candidates.compactMap { item in topic(in: item.title).map { ($0, item.id) } }, by: { $0.0 })
        if let focus {
            let ids = groups[focus, default: []].map { $0.1 }
            return Match(actions: topics[focus].actions, related: Array(ids.prefix(max(0, 12 - picked.count))))
        }
        if vague { return Match(actions: [], related: []) }

        // Apps give useful context even when a window is untitled.
        let actions: [Idea]
        if !apps.isDisjoint(with: ["Mail", "Messages", "Slack", "Microsoft Teams"]) {
            actions = [Idea("Track follow-ups"), Idea("List decisions"), Idea("Find deadlines")]
        } else if !apps.isDisjoint(with: ["Calendar", "Reminders"]) {
            actions = [Idea("Plan my day"), Idea("Find conflicts"), Idea("Prioritise tasks")]
        } else if !apps.isDisjoint(with: ["Numbers", "Microsoft Excel"]) {
            actions = [Idea("Chart trends"), Idea("Compare totals"), Idea("Find outliers")]
        } else if !apps.isDisjoint(with: ["Xcode", "Code", "Terminal"]) {
            actions = [Idea("Triage errors"), Idea("Make a test plan")]
        } else if apps.contains("Maps") {
            actions = [Idea("Organise stops"), Idea("Compare routes", "Compare listed routes using only visible distances and journey times.")]
        } else if apps.contains("Music") {
            actions = [Idea("Build a setlist"), Idea("Group by artist")]
        } else if !apps.isDisjoint(with: ["Keynote", "Pages", "Freeform"]) {
            actions = [Idea("Turn ideas into tasks"), Idea("Make speaker notes"), Idea("Quiz me")]
        } else if apps.contains("Finder") {
            actions = [Idea("Group files", "Group the selected filenames by project and type. Let me review the groups without assuming file contents."),
                       Idea("Plan renames", "Suggest a set of consistent filenames. Show old and new names side by side, without modifying files.")]
        } else if apps.contains("Preview") {
            actions = [Idea("Extract key details"), Idea("Make a checklist"), Idea("Quiz me")]
        } else if apps.contains("Notes") {
            actions = [Idea("Plan next steps"), Idea("Make flashcards"), Idea("Group by topic")]
        } else {
            actions = picked.count > 1 ? [Idea("Compare options"), Idea("Plan next steps")] : [Idea("Make a checklist"), Idea("Make a timeline"), Idea("Quiz me")]
        }
        return Match(actions: actions, related: [])
    }
}
