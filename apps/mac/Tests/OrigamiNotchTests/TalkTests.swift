import CoreGraphics
import Foundation
import Testing
@testable import OrigamiNotch

@Suite struct TalkTriggerTests {
    @Test func holdingControlOptionAloneStartsAfterThePauseAndLettingGoStops() {
        var t = TalkTrigger()
        #expect(t.modifiers(only: true, at: 10) == .none)
        #expect(t.tick(at: 10.1) == .none) // too soon
        #expect(t.tick(at: 10.3) == .start)
        #expect(t.tick(at: 10.6) == .none) // only once
        #expect(t.modifiers(only: false, at: 12) == .stop)
        #expect(t.listening == false)
    }

    @Test func aShortcutDuringTheHoldIsNotTalk() {
        var t = TalkTrigger()
        _ = t.modifiers(only: true, at: 0)
        #expect(t.keyPressed() == .none) // ⌃⌥Space within the pause
        #expect(t.tick(at: 1) == .none)
        #expect(t.modifiers(only: false, at: 1.2) == .none)
    }

    @Test func aKeyWhileListeningCancelsAndLettingGoThenDoesNothing() {
        var t = TalkTrigger()
        _ = t.modifiers(only: true, at: 0)
        #expect(t.tick(at: 0.4) == .start)
        #expect(t.keyPressed() == .cancel)
        #expect(t.modifiers(only: false, at: 1) == .none)
    }

    @Test func addingAnotherModifierEndsTheHold() {
        var t = TalkTrigger()
        _ = t.modifiers(only: true, at: 0)
        #expect(t.modifiers(only: false, at: 0.1) == .none) // ⌃⌥⌘: not ours
        #expect(t.tick(at: 0.5) == .none)
        // A fresh hold starts its own pause.
        _ = t.modifiers(only: true, at: 1)
        #expect(t.tick(at: 1.29) == .none)
        #expect(t.tick(at: 1.3) == .start)
    }
}

@Suite struct TextMatchTests {
    @Test func findsTheValueBeforeTheQuote() {
        let text = "Zen 13 · Price ₹89,990 · Battery 18 h"
        let r = TextMatch.range(in: text, needles: ["₹89,990", "Price ₹89,990"])
        #expect(r.map { String(text[$0]) } == "₹89,990")
    }

    @Test func fallsBackToTheQuoteAndForgivesCaseAndWrappedSpaces() {
        let text = "Battery life:\n  up to   EIGHTEEN hours"
        let r = TextMatch.range(in: text, needles: ["18 h", "up to eighteen hours"])
        #expect(r.map { String(text[$0]) } == "up to   EIGHTEEN hours")
    }

    @Test func ignoresNeedlesTooShortToMeanAnything() {
        #expect(TextMatch.range(in: "a b c 1", needles: ["1", " "]) == nil)
    }

    @Test func turnsAccessibilityRectsIntoAppKitOnes() {
        let r = TextMatch.cocoaRect(fromAX: CGRect(x: 100, y: 50, width: 80, height: 20), mainScreenHeight: 900)
        #expect(r == CGRect(x: 100, y: 830, width: 80, height: 20))
    }
}

@Suite struct RecorderTests {
    @Test func wrapsSamplesInAValidWavHeader() {
        let pcm = Data([1, 0, 2, 0, 3, 0])
        let wav = Recorder.wav(pcm)
        #expect(wav.count == 44 + 6)
        #expect(String(data: wav.prefix(4), encoding: .ascii) == "RIFF")
        #expect(String(data: wav[8..<16], encoding: .ascii) == "WAVEfmt ")
        func u32(_ at: Int) -> UInt32 { wav[at..<at + 4].enumerated().reduce(0) { $0 | UInt32($1.element) << (8 * $1.offset) } }
        func u16(_ at: Int) -> UInt16 { UInt16(wav[at]) | UInt16(wav[at + 1]) << 8 }
        #expect(u32(4) == 36 + 6)
        #expect(u16(20) == 1)      // PCM
        #expect(u16(22) == 1)      // mono
        #expect(u32(24) == 16_000) // sample rate
        #expect(u32(28) == 32_000) // bytes a second
        #expect(u16(34) == 16)     // bits
        #expect(String(data: wav[36..<40], encoding: .ascii) == "data")
        #expect(u32(40) == 6)
        #expect(wav.suffix(6) == pcm)
    }

    @Test func meterIsEmptyInSilenceAndFullForLoudSpeech() {
        #expect(Recorder.meter(rms: 0) == 0)
        #expect(Recorder.meter(rms: 0.001) == 0)        // -60 dB
        #expect(abs(Recorder.meter(rms: 0.01) - 0.25) < 0.001) // -40 dB
        #expect(Recorder.meter(rms: 0.5) == 1)
    }

    @MainActor @Test func clipLimitIsWhatTheRouteAccepts() {
        // 30 s of 16 kHz 16-bit mono plus the header must fit under the route's 1.2 MB cap.
        #expect(Int(Recorder.maxSeconds * Recorder.sampleRate) * 2 + 44 < 1_200_000)
    }
}
