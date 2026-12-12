import Foundation
import Testing
@testable import OrigamiNotch

@Suite struct WidgetShelfTests {
    private func temporaryShelf(_ body: (URL) throws -> Void) throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer {
            do { try FileManager.default.removeItem(at: folder) }
            catch { Issue.record("Could not remove temporary widget directory: \(error)") }
        }
        try body(folder.appending(path: "widgets.json"))
    }

    @Test func localAndAccountWidgetsRestoreIndependently() throws {
        try temporaryShelf { path in
            var shelf = try WidgetShelf(file: path)
            let local = SavedWidget(card: try .checklist("- [x] First\nSecond", title: "Local"), owner: nil)
            let saved = SavedWidget(card: try .checklist("Third\nFourth", title: "Private"), owner: "me")
            try shelf.save(local)
            try shelf.save(saved)
            #expect(shelf.widgets == [local, saved])
            #expect(local.done == [0])
            var changed = saved
            changed.done = [1]
            changed.frame = CGRect(x: 120, y: 70, width: 356, height: 300)
            changed.pinned = false
            try shelf.save(changed)
            let restored = try WidgetShelf(file: path)
            #expect(restored.widgets.count == 2)
            #expect(restored.widgets[0].id == local.id)
            #expect(restored.widgets[0].card.rows == local.card.rows)
            #expect(restored.widgets[0].done == [0])
            #expect(restored.widgets[1] == changed)
            #expect(restored.widgets.filter { $0.isVisible(to: nil) }.map(\.id) == [local.id])
            #expect(restored.widgets.filter { $0.isVisible(to: "another") }.map(\.id) == [local.id])
            #expect(restored.widgets.filter { $0.isVisible(to: "me") }.map(\.id) == [local.id, saved.id])
            try shelf.remove(local.id)
            #expect(try WidgetShelf(file: path).widgets == [changed])
        }
    }

    @Test func corruptStorageIsReportedWithoutOverwritingIt() throws {
        try temporaryShelf { path in
            let invalid = Data("broken".utf8)
            try invalid.write(to: path)
            #expect(throws: DecodingError.self) { try WidgetShelf(file: path) }
            #expect(try Data(contentsOf: path) == invalid)
        }
    }
}
