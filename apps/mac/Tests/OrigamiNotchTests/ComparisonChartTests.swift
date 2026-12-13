import Testing
@testable import OrigamiNotch

struct ComparisonChartTests {
    private func rows(_ inputs: [String], label: String = "Rent") -> DesktopCard {
        DesktopCard(title: "Flats", kind: .decide, rows: inputs.enumerated().map { i, text in
            .init(name: "Flat \(i)", details: [.init(label: label, value: text)])
        })
    }

    @Test func preservesIndianFormattingMissingGapsAndZeros() {
        let card = rows(["₹1,05,000", "", "₹35,000.50", "₹0"])
        #expect(ComparisonSeries.make(card) == [.init(label: "Rent", points: [
            .init(id: 0, name: "Flat 0", display: "₹1,05,000", value: 105000),
            .init(id: 2, name: "Flat 2", display: "₹35,000.50", value: 35000.50),
            .init(id: 3, name: "Flat 3", display: "₹0", value: 0)
        ], maximum: 105000)])
    }

    @Test func fixedScalesAndIncompatibleValues() {
        #expect(ComparisonSeries.make(rows(["2/5", "3/5"])).first?.maximum == 5)
        #expect(ComparisonSeries.make(rows(["34%", "6%"])).first?.maximum == 100)
        for input in [["0", "0"], ["6/5","4/5"], ["₹10","$9"], ["8 min","2 hr"], ["₹12", "₹8 / ₹11"],
                      ["2",""], ["12,00", "1500"], ["-20","34"], ["3/5","3/10"]] {
            #expect(ComparisonSeries.make(rows(input)).isEmpty)
        }
        for label in ["Serial", "Source", "Phone", "ID", "Quote"] {
            #expect(ComparisonSeries.make(rows(["1", "2"], label: label)).isEmpty)
        }
    }

    @Test func artworkUsesSubjectBeforePrice() {
        #expect(PaperArt.asset("iPhone 16 · Price") == "technology")
        #expect(PaperArt.asset("Indiranagar · Monthly rent") == "bengaluru")
        #expect(PaperArt.asset("Interview prep") == "study")
        #expect(PaperArt.asset("IPL fixtures in Bengaluru") == "cricket")
        #expect(PaperArt.asset("Pune 2BHK rent") == "housing")
        #expect(PaperArt.asset("Astronomy quiz") == "astronomy")
        #expect(PaperArt.asset("Planning") == "work")
    }
}
