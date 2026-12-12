import AppKit

// A menu bar app with no Dock icon: it lives in the notch and the menu bar.
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
