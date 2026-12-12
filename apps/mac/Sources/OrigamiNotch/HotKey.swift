import Carbon.HIToolbox

/// System-wide shortcuts through Carbon's hot key API, which needs no Accessibility permission.
/// One event handler serves every shortcut, telling them apart by id.
final class HotKey {
    enum Failure: Error, CustomStringConvertible {
        case handler(OSStatus)
        case taken(String)
        case register(String, OSStatus)

        var description: String {
            switch self {
            case .handler(let s): return "Couldn't listen for shortcuts (error \(s))."
            case .taken(let label): return "Another app already uses \(label)."
            case .register(let label, let s): return "Couldn't register \(label) (error \(s))."
            }
        }
    }

    private static var actions: [UInt32: () -> Void] = [:]
    private static var handler: EventHandlerRef?
    private static var lastId: UInt32 = 0

    private var ref: EventHotKeyRef?
    private let id: UInt32

    init(keyCode: Int, modifiers: Int, label: String, action: @escaping () -> Void) throws {
        try Self.listen()
        Self.lastId += 1
        id = Self.lastId
        let status = RegisterEventHotKey(UInt32(keyCode), UInt32(modifiers), EventHotKeyID(signature: OSType(0x4F52_4947), id: id), GetApplicationEventTarget(), 0, &ref) // "ORIG"
        if status == OSStatus(eventHotKeyExistsErr) { throw Failure.taken(label) }
        guard status == noErr else { throw Failure.register(label, status) }
        Self.actions[id] = action
    }

    private static func listen() throws {
        guard handler == nil else { return }
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let status = InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
            var pressed = EventHotKeyID()
            let got = GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &pressed)
            guard got == noErr, let action = HotKey.actions[pressed.id] else { return OSStatus(eventNotHandledErr) }
            action()
            return noErr
        }, 1, &spec, nil, &handler)
        guard status == noErr else { throw Failure.handler(status) }
    }

    deinit {
        Self.actions[id] = nil
        if let ref { UnregisterEventHotKey(ref) }
    }
}
