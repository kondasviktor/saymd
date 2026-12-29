// saymd-helper: the two things Electron can't do itself.
//   saymd-helper frontmost   → {"pid":123,"bundleId":"com.apple.Terminal","name":"Terminal"}
//   saymd-helper paste <pid> → sends Cmd+V, only if <pid> is still the frontmost app
// It reads no keystrokes, no window contents and no clipboard.
import AppKit
import ApplicationServices

func fail(_ code: Int32, _ message: String) -> Never {
  FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
  exit(code)
}

let args = CommandLine.arguments
let front = NSWorkspace.shared.frontmostApplication

switch args.count > 1 ? args[1] : "" {
case "frontmost":
  let info: [String: Any] = [
    "pid": Int(front?.processIdentifier ?? 0),
    "bundleId": front?.bundleIdentifier ?? "",
    "name": front?.localizedName ?? "",
  ]
  let data = try! JSONSerialization.data(withJSONObject: info)
  print(String(data: data, encoding: .utf8)!)
case "paste":
  guard args.count > 2, let pid = Int32(args[2]) else { fail(64, "usage: saymd-helper paste <pid>") }
  guard AXIsProcessTrusted() else { fail(3, "not trusted for Accessibility") }
  guard front?.processIdentifier == pid else { fail(4, "another app is in front") }
  let source = CGEventSource(stateID: .combinedSessionState)
  let v: CGKeyCode = 9
  guard let down = CGEvent(keyboardEventSource: source, virtualKey: v, keyDown: true),
    let up = CGEvent(keyboardEventSource: source, virtualKey: v, keyDown: false)
  else { fail(5, "could not create the key event") }
  // Set the flags explicitly: the user may still hold the shortcut's Control and Option keys.
  down.flags = .maskCommand
  up.flags = .maskCommand
  down.post(tap: .cghidEventTap)
  up.post(tap: .cghidEventTap)
  usleep(50_000)
default:
  fail(64, "usage: saymd-helper frontmost | paste <pid>")
}
