import AppKit

let output = CommandLine.arguments[1]
let image = NSImage(size: NSSize(width: 1024, height: 1024))
image.lockFocus()
NSColor(calibratedRed: 245/255, green: 248/255, blue: 250/255, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 64, y: 64, width: 896, height: 896), xRadius: 196, yRadius: 196).fill()
let logo = NSBezierPath()
let points: [(CGFloat, CGFloat)] = [(4,18),(4,8),(10,8),(10,24),(16,24),(16,4),(22,4),(22,24),(28,24),(28,14)]
for (index, point) in points.enumerated() {
    let p = NSPoint(x: 176 + point.0 * 21, y: 848 - point.1 * 21)
    if index == 0 { logo.move(to: p) } else { logo.line(to: p) }
}
logo.lineWidth = 63
logo.lineJoinStyle = .round
NSColor(calibratedRed: 23/255, green: 75/255, blue: 198/255, alpha: 1).setStroke()
logo.stroke()
image.unlockFocus()
let bitmap = NSBitmapImageRep(data: image.tiffRepresentation!)!
try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: output))
