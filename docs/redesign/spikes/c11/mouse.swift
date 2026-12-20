// Mouse driver for spikes C11 and C12: posts synthetic mouse events to one
// Herdr window (the scratch window), so the probe sees real moves, presses and
// drags. Coordinates are window points (top-left origin, logical, as in a
// screenshot divided by its scale).
//
//   mouse <pid> frame                       print the window's frame (screen points)
//   mouse <pid> front                       print the frontmost app; exit 3 when the screen is locked
//   mouse <pid> [--global] move x y
//   mouse <pid> [--global] click x y
//   mouse <pid> [--global] drag x1 y1 x2 y2 [steps] [ms]
//
// Default: CGEvent.postToPid (the real pointer stays where it is). --global
// posts to the HID stream, which moves the real pointer: the window must be
// frontmost (the script activates it first).
import AppKit
import CoreGraphics

let args = Array(CommandLine.arguments.dropFirst())
guard args.count >= 2, let pid = pid_t(args[0]) else { print("usage: mouse <pid> frame|move|click|drag …"); exit(2) }
var rest = Array(args.dropFirst())
var isGlobal = false
if rest.first == "--global" { isGlobal = true; rest.removeFirst() }

func windowFrame() -> CGRect? {
  let list = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
  var best: CGRect? = nil
  for w in list where (w[kCGWindowOwnerPID as String] as? pid_t) == pid && (w[kCGWindowLayer as String] as? Int) == 0 {
    guard let b = w[kCGWindowBounds as String] as? [String: CGFloat] else { continue }
    let r = CGRect(x: b["X"]!, y: b["Y"]!, width: b["Width"]!, height: b["Height"]!)
    if best == nil || r.width * r.height > best!.width * best!.height { best = r }
  }
  return best
}

if rest.first == "front" {
  let app = NSWorkspace.shared.frontmostApplication
  print(app?.bundleIdentifier ?? app?.localizedName ?? "none")
  exit(app?.bundleIdentifier == "com.apple.loginwindow" ? 3 : 0)
}

guard let frame = windowFrame() else { print("no window for pid \(pid)"); exit(1) }
if rest.first == "frame" { print("\(frame.origin.x) \(frame.origin.y) \(frame.width) \(frame.height)"); exit(0) }

// --global takes the pointer and the focus for a moment: remember both and
// give them back when done, so the person's window is as it was.
let previousApp = NSWorkspace.shared.frontmostApplication
let previousPointer = CGEvent(source: nil)?.location
if isGlobal {
  NSRunningApplication(processIdentifier: pid)?.activate(options: [])
  usleep(300_000)
}
func restore() {
  guard isGlobal else { return }
  usleep(100_000)
  if let p = previousPointer { CGWarpMouseCursorPosition(p) }
  if let app = previousApp, app.processIdentifier != pid { app.activate(options: []) }
}

func at(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: frame.origin.x + x, y: frame.origin.y + y) }
func post(_ type: CGEventType, _ p: CGPoint, clicks: Int64 = 1) {
  let e = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: p, mouseButton: .left)!
  e.setIntegerValueField(.mouseEventClickState, value: clicks)
  if isGlobal { e.post(tap: .cghidEventTap) } else { e.postToPid(pid) }
}
func nums(_ from: Int) -> [Double] { rest.dropFirst(from).compactMap { Double($0) } }

switch rest.first {
case "move":
  let n = nums(1); post(.mouseMoved, at(n[0], n[1]))
case "click":
  let n = nums(1); let p = at(n[0], n[1])
  post(.mouseMoved, p); usleep(30_000); post(.leftMouseDown, p); usleep(60_000); post(.leftMouseUp, p)
case "drag":
  let n = nums(1)
  let steps = n.count > 4 ? Int(n[4]) : 20
  let ms = n.count > 5 ? n[5] : 400
  let a = at(n[0], n[1]), b = at(n[2], n[3])
  post(.mouseMoved, a); usleep(50_000)
  post(.leftMouseDown, a); usleep(80_000)
  for i in 1...steps {
    let t = Double(i) / Double(steps)
    post(.leftMouseDragged, CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t))
    usleep(useconds_t(ms / Double(steps) * 1000))
  }
  usleep(80_000); post(.leftMouseUp, b)
default:
  print("unknown action"); exit(2)
}
restore()
