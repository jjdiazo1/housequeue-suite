import AudioToolbox
import CoreAudio
import Foundation

struct AudioFailure: LocalizedError {
    let operation: String
    let status: OSStatus
    var errorDescription: String? { "\(operation) (\(status))" }
}

private func check(_ status: OSStatus, _ operation: String) throws {
    if status != noErr { throw AudioFailure(operation: operation, status: status) }
}

struct Device {
    let id: AudioDeviceID
    let name: String
    let uid: String
    let transport: UInt32

    private static func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
        .init(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    }

    private static func string(_ id: AudioDeviceID, _ selector: AudioObjectPropertySelector) -> String? {
        var property = address(selector)
        var value: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout.size(ofValue: value))
        guard AudioObjectGetPropertyData(id, &property, 0, nil, &size, &value) == noErr else { return nil }
        return value?.takeRetainedValue() as String?
    }

    static func all() -> [Device] {
        var property = address(kAudioHardwarePropertyDevices)
        let system = AudioObjectID(kAudioObjectSystemObject)
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(system, &property, 0, nil, &size) == noErr else { return [] }
        var ids = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
        let status = ids.withUnsafeMutableBytes {
            AudioObjectGetPropertyData(system, &property, 0, nil, &size, $0.baseAddress!)
        }
        guard status == noErr else { return [] }
        return ids.compactMap { id in
            guard let name = string(id, kAudioObjectPropertyName),
                  let uid = string(id, kAudioDevicePropertyDeviceUID) else { return nil }
            var property = address(kAudioDevicePropertyTransportType)
            var transport: UInt32 = 0
            var size = UInt32(MemoryLayout.size(ofValue: transport))
            AudioObjectGetPropertyData(id, &property, 0, nil, &size, &transport)

            var streams = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyStreams,
                mScope: kAudioObjectPropertyScopeOutput, mElement: kAudioObjectPropertyElementMain)
            size = 0
            guard AudioObjectGetPropertyDataSize(id, &streams, 0, nil, &size) == noErr, size > 0 else { return nil }
            return Device(id: id, name: name, uid: uid, transport: transport)
        }
    }

    static var defaultOutput: AudioDeviceID? {
        var property = address(kAudioHardwarePropertyDefaultOutputDevice)
        var id: AudioDeviceID = 0
        var size = UInt32(MemoryLayout.size(ofValue: id))
        return AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &property, 0, nil, &size, &id) == noErr ? id : nil
    }

    static func useOutput(_ id: AudioDeviceID) throws {
        var property = address(kAudioHardwarePropertyDefaultOutputDevice)
        var id = id
        try check(AudioObjectSetPropertyData(AudioObjectID(kAudioObjectSystemObject), &property, 0, nil,
                                             UInt32(MemoryLayout.size(ofValue: id)), &id), "Cambiar la salida del Mac")
    }
}

private let rate = 48_000
private let framesPerBuffer = 480
private let bytesPerFrame = 2 * MemoryLayout<Float>.size

// Two cascaded Butterworth sections give a steep 24 dB/octave low-pass.
struct BassFilter {
    struct Section {
        var z1: Float = 0
        var z2: Float = 0

        mutating func process(_ sample: Float, _ c: Coefficients) -> Float {
            let output = sample * c.b0 + z1
            z1 = sample * c.b1 - output * c.a1 + z2
            z2 = sample * c.b0 - output * c.a2
            return output
        }
    }

    struct Coefficients {
        let b0: Float, b1: Float, a1: Float, a2: Float

        init(_ frequency: Double) {
            let angle = 2 * Double.pi * frequency / Double(rate)
            let cosine = cos(angle)
            let alpha = sin(angle) / sqrt(2)
            b0 = Float((1 - cosine) / (2 * (1 + alpha)))
            b1 = 2 * b0
            a1 = Float(-2 * cosine / (1 + alpha))
            a2 = Float((1 - alpha) / (1 + alpha))
        }
    }

    private var first = [Section(), Section()]
    private var second = [Section(), Section()]

    mutating func process(_ sample: Float, channel: Int, coefficients: Coefficients) -> Float {
        let intermediate = first[channel].process(sample, coefficients)
        return second[channel].process(intermediate, coefficients)
    }
}

// Shared source history. Each output follows the input at its own hardware clock rate.
final class AudioHistory {
    struct Reader {
        var position: Double?
        var delayFrames = 0.0
        var bass = BassFilter()
        var bassMix: Float = 0
    }

    private let lock = NSLock()
    private let capacity = rate * 2
    private var samples = [Float](repeating: 0, count: rate * 4)
    private var written = 0
    private var delay = 0.0
    private var gain: Float = 0.5
    private var bassEnabled = false
    private var bassCoefficients = BassFilter.Coefficients(100)
    private let lead = Double(framesPerBuffer * 4)

    func configure(milliseconds: Double, volume: Double, bassOnly: Bool = false, cutoff: Double = 100) {
        let coefficients = BassFilter.Coefficients(cutoff)
        lock.lock()
        delay = milliseconds * Double(rate) / 1000
        gain = Float(volume)
        bassEnabled = bassOnly
        bassCoefficients = coefficients
        lock.unlock()
    }

    func append(_ source: UnsafePointer<Float>, frames: Int) {
        lock.lock()
        defer { lock.unlock() }
        for frame in 0..<frames {
            let index = ((written + frame) % capacity) * 2
            samples[index] = source[frame * 2]
            samples[index + 1] = source[frame * 2 + 1]
        }
        written += frames
    }

    func render(_ target: UnsafeMutablePointer<Float>, reader: inout Reader, delayed: Bool) {
        lock.lock()
        defer { lock.unlock() }
        var position = reader.position ?? (Double(written) - lead)
        let backlog = Double(written) - position
        if abs(backlog - lead) > Double(rate / 5) { position = Double(written) - lead }
        let correction = (Double(written) - position - lead) * 0.000002
        let step = 1 + min(0.005, max(-0.005, correction))
        let requestedDelay = delayed ? delay : 0
        if reader.position == nil { reader.delayFrames = requestedDelay }
        let oldest = max(0, written - capacity)
        for frame in 0..<framesPerBuffer {
            // Slew delay changes to avoid hard jumps in the waveform while dragging.
            reader.delayFrames += min(0.25, max(-0.25, requestedDelay - reader.delayFrames))
            let sample = position - reader.delayFrames
            let index = Int(sample.rounded(.down))
            let destination = frame * 2
            let targetMix: Float = !delayed && bassEnabled ? 1 : 0
            reader.bassMix += min(0.002, max(-0.002, targetMix - reader.bassMix))
            if index >= oldest && index + 1 < written {
                let first = (index % capacity) * 2
                let second = ((index + 1) % capacity) * 2
                let fraction = Float(sample - Double(index))
                for channel in 0..<2 {
                    let a = samples[first + channel]
                    let b = samples[second + channel]
                    let sample = a + (b - a) * fraction
                    let low = delayed ? sample : reader.bass.process(sample, channel: channel,
                                                                      coefficients: bassCoefficients)
                    target[destination + channel] = (sample + (low - sample) * reader.bassMix) * gain
                }
            } else {
                target[destination] = 0
                target[destination + 1] = 0
            }
            position += step
        }
        reader.position = position
    }
}

private final class Stream {
    let history: AudioHistory
    let input: Bool
    let delayed: Bool
    var reader = AudioHistory.Reader()
    private var queue: AudioQueueRef?

    init(device: Device, history: AudioHistory, input: Bool = false, delayed: Bool = false) throws {
        self.history = history
        self.input = input
        self.delayed = delayed
        var format = AudioStreamBasicDescription(
            mSampleRate: Double(rate), mFormatID: kAudioFormatLinearPCM,
            mFormatFlags: kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked,
            mBytesPerPacket: UInt32(bytesPerFrame), mFramesPerPacket: 1,
            mBytesPerFrame: UInt32(bytesPerFrame), mChannelsPerFrame: 2, mBitsPerChannel: 32, mReserved: 0
        )
        let context = Unmanaged.passUnretained(self).toOpaque()
        let status: OSStatus
        if input {
            status = AudioQueueNewInput(&format, { context, queue, buffer, _, _, _ in
                let stream = Unmanaged<Stream>.fromOpaque(context!).takeUnretainedValue()
                let source = buffer.pointee.mAudioData.assumingMemoryBound(to: Float.self)
                stream.history.append(source, frames: Int(buffer.pointee.mAudioDataByteSize) / bytesPerFrame)
                AudioQueueEnqueueBuffer(queue, buffer, 0, nil)
            }, context, nil, nil, 0, &queue)
        } else {
            status = AudioQueueNewOutput(&format, { context, queue, buffer in
                let stream = Unmanaged<Stream>.fromOpaque(context!).takeUnretainedValue()
                let output = buffer.pointee.mAudioData.assumingMemoryBound(to: Float.self)
                stream.history.render(output, reader: &stream.reader, delayed: stream.delayed)
                buffer.pointee.mAudioDataByteSize = UInt32(framesPerBuffer * bytesPerFrame)
                AudioQueueEnqueueBuffer(queue, buffer, 0, nil)
            }, context, nil, nil, 0, &queue)
        }
        try check(status, "Crear conexión con \(device.name)")
        guard let queue else { throw AudioFailure(operation: "Abrir \(device.name)", status: -1) }
        do {
            var uid = device.uid as CFString
            try withUnsafePointer(to: &uid) {
                try check(AudioQueueSetProperty(queue, kAudioQueueProperty_CurrentDevice, $0,
                                                UInt32(MemoryLayout<CFString>.size)), "Seleccionar \(device.name)")
            }
            let byteCount = UInt32(framesPerBuffer * bytesPerFrame)
            for _ in 0..<3 {
                var buffer: AudioQueueBufferRef?
                try check(AudioQueueAllocateBuffer(queue, byteCount, &buffer), "Preparar audio")
                guard let buffer else { throw AudioFailure(operation: "Preparar audio", status: -1) }
                if !input {
                    memset(buffer.pointee.mAudioData, 0, Int(byteCount))
                    buffer.pointee.mAudioDataByteSize = byteCount
                }
                try check(AudioQueueEnqueueBuffer(queue, buffer, 0, nil), "Preparar la cola de audio")
            }
        } catch {
            stop()
            throw error
        }
    }

    func start() throws {
        if let queue { try check(AudioQueueStart(queue, nil), "Iniciar audio") }
    }

    func stop() {
        guard let queue else { return }
        self.queue = nil
        AudioQueueStop(queue, true)
        AudioQueueDispose(queue, true)
    }

    deinit { stop() }
}

final class AudioSession {
    let history = AudioHistory()
    private var streams: [Stream] = []
    private var timer: DispatchSourceTimer?
    private var routing: (previous: AudioDeviceID, blackHole: AudioDeviceID)?

    init(bluetooth: Device, cable: Device, source: Device?, delay: Double, volume: Double) throws {
        history.configure(milliseconds: delay, volume: volume)
        do {
            if let source {
                guard let previous = Device.defaultOutput else {
                    throw AudioFailure(operation: "Leer la salida actual del Mac", status: -1)
                }
                streams.append(try Stream(device: source, history: history, input: true))
                try Device.useOutput(source.id)
                routing = (previous, source.id)
            } else {
                startClicks()
            }
            streams.append(try Stream(device: bluetooth, history: history))
            streams.append(try Stream(device: cable, history: history, delayed: true))
            for stream in streams { try stream.start() }
        } catch {
            stop()
            throw error
        }
    }

    private func startClicks() {
        let history = history
        let timer = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "housequeue.clicks", qos: .userInteractive))
        let start = DispatchTime.now()
        let click = (0..<360).map { frame in
            Float(sin(Double(frame) * 2 * .pi * 1400 / Double(rate)) * exp(-Double(frame) / 85) * 0.22)
        }
        var position = 0
        var buffer = [Float](repeating: 0, count: framesPerBuffer * 2)
        timer.schedule(deadline: start, repeating: .milliseconds(10), leeway: .milliseconds(1))
        timer.setEventHandler {
            let elapsed = DispatchTime.now().uptimeNanoseconds - start.uptimeNanoseconds
            let target = Int(elapsed / 10_000_000 + 1) * framesPerBuffer
            position = max(position, target - rate / 5)
            while position < target {
                for frame in 0..<framesPerBuffer {
                    let phase = (position + frame) % rate
                    let sample = phase < click.count ? click[phase] : 0
                    buffer[frame * 2] = sample
                    buffer[frame * 2 + 1] = sample
                }
                buffer.withUnsafeBufferPointer { history.append($0.baseAddress!, frames: framesPerBuffer) }
                position += framesPerBuffer
            }
        }
        self.timer = timer
        timer.resume()
    }

    func stop() {
        timer?.cancel()
        timer = nil
        for stream in streams.reversed() { stream.stop() }
        streams.removeAll()
        if let routing, Device.defaultOutput == routing.blackHole {
            try? Device.useOutput(routing.previous)
        }
        routing = nil
    }

    deinit { stop() }
}
