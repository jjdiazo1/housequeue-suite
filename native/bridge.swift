import AppKit
import ApplicationServices

func emit(_ object: [String:Any]) {
 if let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]), let text = String(data:data,encoding:.utf8) { print(text) }
}
func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
 var value: CFTypeRef?
 guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
 return value
}
func string(_ element: AXUIElement, _ name: String) -> String { attribute(element,name) as? String ?? "" }
func children(_ element: AXUIElement) -> [AXUIElement] { attribute(element,kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func find(_ root:AXUIElement, depth:Int = 0, _ match:(AXUIElement)->Bool) -> AXUIElement? {
 if match(root) { return root }
 if depth > 18 { return nil }
 for child in children(root) { if let result = find(child,depth:depth+1,match) { return result } }
 return nil
}
func byID(_ root:AXUIElement,_ id:String) -> AXUIElement? { find(root) { string($0,kAXIdentifierAttribute) == id } }
func press(_ element:AXUIElement) -> Bool { AXUIElementPerformAction(element,kAXPressAction as CFString) == .success }
let previousFront = NSWorkspace.shared.frontmostApplication
func restoreFocus() {
 if NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "com.apple.Music",
    let previousFront, previousFront.bundleIdentifier != "com.apple.Music" {
  previousFront.activate(options: [])
 }
}
func fail(_ message:String) -> Never { restoreFocus(); emit(["ok":false,"error":message]); exit(1) }
let args = Array(CommandLine.arguments.dropFirst())
let action = args.first ?? "permissions"
if action == "permissions" {
 let trusted = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String:true] as CFDictionary)
 emit(["ok":trusted,"accessibility":trusted]); exit(0)
}
guard AXIsProcessTrusted() else { fail("Allow Housequeue Bridge in System Settings → Privacy & Security → Accessibility, then retry.") }
guard let music = NSRunningApplication.runningApplications(withBundleIdentifier:"com.apple.Music").first else { fail("Open the Music app and sign in to Apple Music.") }
let app = AXUIElementCreateApplication(music.processIdentifier)
AXUIElementSetMessagingTimeout(app, 3)
func status() -> [String:Any] {
 let toolbar = byID(app,"playerToolbarContainer") ?? app
 let play = byID(toolbar,"play")
 let description = play.map { string($0,kAXDescriptionAttribute) } ?? ""
 let slider = byID(toolbar,"scrubberView")
 let subtitleElement = byID(toolbar,"subtitle")
 let subtitle = subtitleElement.map { string($0,kAXValueAttribute) } ?? ""
 let title = byID(toolbar,"title").map { string($0,kAXValueAttribute) } ?? ""
 var output:[String:Any] = ["ok":true,"playing":description.lowercased().contains("pause"),"subtitle":subtitle,"title":title]
 if let slider {
  output["position"] = (attribute(slider,kAXValueAttribute) as? NSNumber)?.doubleValue ?? 0
  output["duration"] = (attribute(slider,kAXMaxValueAttribute) as? NSNumber)?.doubleValue ?? 0
 }
 return output
}
if action == "inspect" {
 func dump(_ e:AXUIElement,_ depth:Int) -> [[String:Any]] {
  if depth>7{return []}
  var rows:[[String:Any]]=[["depth":depth,"id":string(e,kAXIdentifierAttribute),"role":string(e,kAXRoleAttribute),"title":string(e,kAXTitleAttribute),"description":string(e,kAXDescriptionAttribute),"value":string(e,kAXValueAttribute)]]
  for child in children(e){ rows += dump(child,depth+1) }
  return rows
 }
 emit(["nodes":dump(byID(app,"playerToolbarContainer") ?? app,0)]);exit(0)
}
if action == "status" { emit(status()); exit(0) }
if action == "pause" || action == "resume" {
 let state = status()
 let playing = state["playing"] as? Bool ?? false
 if (action == "pause" && playing) || (action == "resume" && !playing) {
  guard let button = byID(app,"play"), press(button) else { fail("Music's playback button is unavailable.") }
 }
 emit(["ok":true]); exit(0)
}
if action == "enqueue" || action == "enqueue-next" {
 guard args.count == 4, args[2].allSatisfy({$0.isNumber}), let url = URL(string:args[1]), url.scheme == "itmss", url.host == "music.apple.com" else { fail("Invalid Apple Music track.") }
 let configuration = NSWorkspace.OpenConfiguration()
 configuration.activates = false
 NSWorkspace.shared.open(url, configuration: configuration) { _, _ in }
 // Allow the asynchronous workspace request to complete.
 RunLoop.current.run(until: Date().addingTimeInterval(0.5))
 let id = args[2]
 let deadline = Date().addingTimeInterval(18)
 var row:AXUIElement?
 while Date() < deadline {
  row = find(app) {
   let key = string($0,kAXIdentifierAttribute)
   return key.contains("AlbumTrackLockup[") && key.contains("-" + id + ",")
  }
  if row != nil { break }
  Thread.sleep(forTimeInterval:0.4)
 }
 guard let row else { fail("The selected song did not appear in Music. Check its availability and retry.") }
 AXUIElementPerformAction(row,"AXScrollToVisible" as CFString)
 Thread.sleep(forTimeInterval:0.15)
 func queueMenuItem(timeout: TimeInterval) -> AXUIElement? {
  var appendItem:AXUIElement?
  let menuDeadline = Date().addingTimeInterval(timeout)
  while Date() < menuDeadline {
   appendItem = find(app) {
    guard string($0,kAXRoleAttribute) == "AXMenuItem" else { return false }
    let title = string($0,kAXTitleAttribute).lowercased()
    let labels = action == "enqueue-next"
     ? ["play next", "reproducir a continuación", "reproducir después", "écouter ensuite"]
     : ["play last", "play later", "reproducir al final", "reproducir más tarde", "écouter en dernier", "écouter plus tard"]
    return labels.contains(title)
   }
   if appendItem != nil { break }
   Thread.sleep(forTimeInterval:0.1)
  }
  return appendItem
 }
 func dismissQueueMenu() {
  if let menu = find(row, { string($0,kAXRoleAttribute) == "AXMenu" }) {
   AXUIElementPerformAction(menu,kAXCancelAction as CFString)
  }
 }
 var appendItem: AXUIElement?
 if AXUIElementPerformAction(row,kAXShowMenuAction as CFString) == .success {
  appendItem = queueMenuItem(timeout: 0.8)
 }
 if appendItem == nil {
  if let more = find(row, { element in
   let id = string(element,kAXIdentifierAttribute).lowercased()
   let label = string(element,kAXDescriptionAttribute).lowercased()
   return string(element,kAXRoleAttribute) == "AXButton" &&
    (id.contains("more") || ["more","más","plus","more options","más opciones","plus d’options"].contains(label))
  }), press(more) {
   appendItem = queueMenuItem(timeout: 0.8)
  }
 }
 var usedForeground = false
 if appendItem == nil && ProcessInfo.processInfo.environment["HOUSEQUEUE_ALLOW_MUSIC_FOCUS"] == "1" {
  let clickElement = find(row) { string($0,kAXRoleAttribute) == "AXStaticText" && string($0,kAXValueAttribute).contains(args[3]) } ?? row
  guard let rawPoint = attribute(clickElement,kAXPositionAttribute), let rawSize = attribute(clickElement,kAXSizeAttribute) else { fail("Cannot locate the selected song in Music.") }
  var point=CGPoint.zero; var size=CGSize.zero
  AXValueGetValue(rawPoint as! AXValue,.cgPoint,&point); AXValueGetValue(rawSize as! AXValue,.cgSize,&size)
  let target=CGPoint(x:point.x+min(40,size.width/2),y:point.y+size.height/2)
  usedForeground = true
  music.activate(options: [.activateAllWindows])
  Thread.sleep(forTimeInterval:0.3)
  let move = CGEvent(mouseEventSource:nil,mouseType:.mouseMoved,mouseCursorPosition:target,mouseButton:.left)
  move?.post(tap:.cghidEventTap)
  Thread.sleep(forTimeInterval:0.15)
  for kind in [CGEventType.rightMouseDown, .rightMouseUp] {
   guard let event = CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:target,mouseButton:.right) else { fail("Cannot open the song menu.") }
   event.post(tap:.cghidEventTap)
   Thread.sleep(forTimeInterval:0.05)
  }
  appendItem = queueMenuItem(timeout: 3)
 }
 guard let appendItem, press(appendItem) else {
  dismissQueueMenu()
  if usedForeground && NSWorkspace.shared.frontmostApplication?.processIdentifier == music.processIdentifier {
   for kind in [CGEventType.keyDown, .keyUp] {
    let event = CGEvent(keyboardEventSource:nil,virtualKey:53,keyDown:kind == .keyDown)
    event?.post(tap:.cghidEventTap)
   }
  }
  fail("Music's \(action == "enqueue-next" ? "Play Next" : "Play Last") could not be reached. Open Music and retry, or enable HOUSEQUEUE_ALLOW_MUSIC_FOCUS=1 to allow foreground fallback.")
 }
 Thread.sleep(forTimeInterval:0.2)
 restoreFocus()
 emit(status().merging(["trackId":id,"queued":true]) { _,new in new }); exit(0)
}
if action == "skip" {
 guard let button = byID(app,"next"), press(button) else { fail("Music's Next button is unavailable.") }
 emit(["ok":true]); exit(0)
}
fail("Unknown bridge command.")
