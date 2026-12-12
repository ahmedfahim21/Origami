import AppKit
import AVFoundation

/// Hold Control and Option (and nothing else) to talk to Origami; let go to make the app.
///
/// The decision is a small state machine with no clock or system calls in it, so it can be
/// tested: the keys held, any other key pressed, and time passing go in; start, stop or
/// cancel come out. Holding only begins listening after a short pause, so ⌃⌥Space and ⌃⌥X,
/// which start with the same two keys, never trigger it.
struct TalkTrigger {
    enum Action: Equatable { case none, start, stop, cancel }

    /// How long both keys must be held, alone, before listening starts.
    static let holdDelay: TimeInterval = 0.3

    private(set) var downSince: TimeInterval?
    private(set) var listening = false
    /// A key was pressed during this hold: it's a shortcut, not talking.
    private var spoiled = false

    /// The modifier keys changed. `only` is true when exactly Control and Option are down.
    mutating func modifiers(only: Bool, at t: TimeInterval) -> Action {
        if only {
            if downSince == nil { downSince = t; spoiled = false }
            return .none
        }
        downSince = nil
        spoiled = false
        if listening {
            listening = false
            return .stop
        }
        return .none
    }

    /// Any ordinary key went down.
    mutating func keyPressed() -> Action {
        spoiled = true
        if listening {
            listening = false
            return .cancel
        }
        return .none
    }

    /// Time passed while nothing else happened.
    mutating func tick(at t: TimeInterval) -> Action {
        guard let since = downSince, !listening, !spoiled, t - since >= Self.holdDelay else { return .none }
        listening = true
        return .start
    }
}

/// Watches the keyboard system-wide for the hold. Needs the Accessibility permission Origami
/// already asks for; without it, the global monitors simply see nothing.
@MainActor
final class TalkKeys {
    private var trigger = TalkTrigger()
    private var monitors: [Any] = []
    private var timer: Timer?
    private let onAction: (TalkTrigger.Action) -> Void

    init(onAction: @escaping (TalkTrigger.Action) -> Void) {
        self.onAction = onAction
        let flags: (NSEvent) -> Void = { [weak self] e in
            MainActor.assumeIsolated { self?.flags(e.modifierFlags) }
        }
        let key: (NSEvent) -> Void = { [weak self] _ in
            MainActor.assumeIsolated { self?.send(self?.trigger.keyPressed() ?? .none) }
        }
        if let m = NSEvent.addGlobalMonitorForEvents(matching: .flagsChanged, handler: flags) { monitors.append(m) }
        if let m = NSEvent.addGlobalMonitorForEvents(matching: .keyDown, handler: key) { monitors.append(m) }
        if let m = NSEvent.addLocalMonitorForEvents(matching: .flagsChanged, handler: { e in flags(e); return e }) { monitors.append(m) }
        if let m = NSEvent.addLocalMonitorForEvents(matching: .keyDown, handler: { e in key(e); return e }) { monitors.append(m) }
    }

    /// A registered shortcut fired: whatever this hold was, it wasn't talking.
    func shortcutFired() { send(trigger.keyPressed()) }

    private func flags(_ f: NSEvent.ModifierFlags) {
        let held = f.intersection(.deviceIndependentFlagsMask).subtracting([.capsLock, .numericPad, .function])
        let only = held == [.control, .option]
        send(trigger.modifiers(only: only, at: ProcessInfo.processInfo.systemUptime))
        timer?.invalidate()
        guard only else { return }
        timer = Timer.scheduledTimer(withTimeInterval: TalkTrigger.holdDelay, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                self.send(self.trigger.tick(at: ProcessInfo.processInfo.systemUptime))
            }
        }
    }

    private func send(_ action: TalkTrigger.Action) {
        if action != .none { onAction(action) }
    }
}

/// Records what's said while ⌃⌥ is held, as 16 kHz mono WAV: what Sarvam's speech-to-text
/// takes, small enough to send (32 KB a second). Reports loudness for the meter as it goes.
/// Nothing is recorded before the keys are held, and the clip is only kept until it's sent.
@MainActor
final class Recorder {
    enum Failure: Error, CustomStringConvertible {
        case micDenied, noInput, converter
        var description: String {
            switch self {
            case .micDenied: return "Origami isn't allowed to use the microphone. Allow it in System Settings ▸ Privacy & Security ▸ Microphone."
            case .noInput: return "There's no microphone to listen with."
            case .converter: return "Couldn't prepare the microphone's sound for sending."
            }
        }
    }

    /// Sarvam takes up to 30 seconds per clip; recording stops there.
    static let maxSeconds: Double = 30
    static let sampleRate: Double = 16_000

    private let engine = AVAudioEngine()
    private var samples = Data()
    var onLevel: (Float) -> Void = { _ in }
    /// Called once if the clip reaches its limit while the keys are still held.
    var onFull: () -> Void = {}

    static func permitted() async -> Failure? {
        await AVCaptureDevice.requestAccess(for: .audio) ? nil : .micDenied
    }

    func start() throws {
        stopAudio()
        samples = Data()
        let input = engine.inputNode
        let from = input.outputFormat(forBus: 0)
        guard from.sampleRate > 0, from.channelCount > 0 else { throw Failure.noInput }
        guard let to = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: Self.sampleRate, channels: 1, interleaved: true),
              let converter = AVAudioConverter(from: from, to: to) else { throw Failure.converter }
        let limit = Int(Self.maxSeconds * Self.sampleRate) * 2
        input.installTap(onBus: 0, bufferSize: 2048, format: from) { [weak self] buffer, _ in
            let level = Self.level(buffer)
            let capacity = AVAudioFrameCount(Double(buffer.frameLength) * Self.sampleRate / from.sampleRate) + 32
            guard let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: capacity) else { return }
            var fed = false
            var error: NSError?
            converter.convert(to: out, error: &error) { _, status in
                if fed { status.pointee = .noDataNow; return nil }
                fed = true
                status.pointee = .haveData
                return buffer
            }
            if let error { log("Origami: converting the microphone's sound failed: \(error.localizedDescription)"); return }
            let chunk = out.int16ChannelData.map { Data(bytes: $0[0], count: Int(out.frameLength) * 2) } ?? Data()
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    guard let self else { return }
                    self.onLevel(level)
                    guard self.samples.count < limit else { return }
                    self.samples.append(chunk.prefix(limit - self.samples.count))
                    if self.samples.count >= limit { self.onFull() }
                }
            }
        }
        engine.prepare()
        try engine.start()
    }

    /// Stops and gives back the clip as a WAV file, or nil when almost nothing was said.
    func finish() -> Data? {
        stopAudio()
        onLevel(0)
        defer { samples = Data() }
        // Under a third of a second is a tap of the keys, not something said.
        guard samples.count > Int(Self.sampleRate * 2 / 3) else { return nil }
        return Self.wav(samples)
    }

    func cancel() {
        stopAudio()
        samples = Data()
        onLevel(0)
    }

    private func stopAudio() {
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
    }

    /// A WAV file around 16-bit mono PCM samples.
    nonisolated static func wav(_ pcm: Data, sampleRate: Int = 16_000) -> Data {
        var d = Data()
        func put(_ s: String) { d.append(contentsOf: Array(s.utf8)) }
        func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
        func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
        put("RIFF"); u32(UInt32(36 + pcm.count)); put("WAVE")
        put("fmt "); u32(16); u16(1); u16(1); u32(UInt32(sampleRate)); u32(UInt32(sampleRate * 2)); u16(2); u16(16)
        put("data"); u32(UInt32(pcm.count))
        d.append(pcm)
        return d
    }

    /// 0 to 1, from the buffer's loudness, on a scale that makes ordinary speech fill the meter.
    nonisolated static func level(_ buffer: AVAudioPCMBuffer) -> Float {
        guard let data = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return 0 }
        var sum: Float = 0
        for i in 0..<Int(buffer.frameLength) { sum += data[i] * data[i] }
        return meter(rms: (sum / Float(buffer.frameLength)).squareRoot())
    }

    /// Maps loudness to the meter: silence (-50 dB and below) is empty, -10 dB is full.
    nonisolated static func meter(rms: Float) -> Float {
        guard rms > 0 else { return 0 }
        let db = 20 * log10(rms)
        return min(1, max(0, (db + 50) / 40))
    }
}
