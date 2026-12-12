import Carbon.HIToolbox

/// A system-wide shortcut through Carbon's hot key API, which needs no Accessibility permission.
final class HotKey {
    enum Failure: Error, CustomStringConvertible {
        case handler(OSStatus)
        case taken
        case register(OSStatus)

        var description: String {
            switch self {
            case .handler(let s): return "Couldn't listen for the shortcut (error \(s))."
            case .taken: return "Another app already uses \(Config.shortcutLabel)."
            case .register(let s): return "Couldn't register \(Config.shortcutLabel) (error \(s))."
            }
        }
    }

    private var hotKey: EventHotKeyRef?
    private var handler: EventHandlerRef?
    private let action: () -> Void

    init(keyCode: UInt32 = UInt32(kVK_Space), modifiers: UInt32 = UInt32(controlKey | optionKey), action: @escaping () -> Void) throws {
        self.action = action
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let me = Unmanaged.passUnretained(self).toOpaque()
        var status = InstallEventHandler(GetApplicationEventTarget(), { _, _, user in
            guard let user else { return OSStatus(eventNotHandledErr) }
            Unmanaged<HotKey>.fromOpaque(user).takeUnretainedValue().action()
            return noErr
        }, 1, &spec, me, &handler)
        guard status == noErr else { throw Failure.handler(status) }
        let id = EventHotKeyID(signature: OSType(0x4F52_4947), id: 1) // "ORIG"
        status = RegisterEventHotKey(keyCode, modifiers, id, GetApplicationEventTarget(), 0, &hotKey)
        if status == OSStatus(eventHotKeyExistsErr) { throw Failure.taken }
        guard status == noErr else { throw Failure.register(status) }
    }

    deinit {
        if let hotKey { UnregisterEventHotKey(hotKey) }
        if let handler { RemoveEventHandler(handler) }
    }
}
