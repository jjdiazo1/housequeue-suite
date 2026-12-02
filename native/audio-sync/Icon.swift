import AppKit

let side = 1024
let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side,
                              bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                              colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)

let tile = NSBezierPath(roundedRect: NSRect(x: 96, y: 96, width: 832, height: 832), xRadius: 185, yRadius: 185)
NSGradient(starting: NSColor(srgbRed: 0.13, green: 0.24, blue: 0.28, alpha: 1),
           ending: NSColor(srgbRed: 0.04, green: 0.11, blue: 0.14, alpha: 1))!.draw(in: tile, angle: -55)

func speaker(x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat, color: NSColor) {
    color.setFill()
    NSBezierPath(roundedRect: NSRect(x: x, y: y, width: width, height: height),
                 xRadius: 54, yRadius: 54).fill()

    let center = x + width / 2
    for (offset, radius) in [(height * 0.74, width * 0.115), (height * 0.34, width * 0.30)] {
        NSColor(srgbRed: 0.06, green: 0.14, blue: 0.16, alpha: 1).setFill()
        NSBezierPath(ovalIn: NSRect(x: center - radius, y: y + offset - radius,
                                  width: 2 * radius, height: 2 * radius)).fill()
        color.withAlphaComponent(0.7).setFill()
        let core = radius * 0.42
        NSBezierPath(ovalIn: NSRect(x: center - core, y: y + offset - core,
                                  width: 2 * core, height: 2 * core)).fill()
    }
}

speaker(x: 246, y: 270, width: 258, height: 470,
        color: NSColor(srgbRed: 0.99, green: 0.72, blue: 0.43, alpha: 1))
speaker(x: 550, y: 270, width: 228, height: 392,
        color: NSColor(srgbRed: 0.64, green: 0.87, blue: 0.79, alpha: 1))

NSGraphicsContext.restoreGraphicsState()
try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
