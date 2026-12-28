import ExpoModulesCore
import AVFoundation

public class GaiaAudioEngineModule: Module {
  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private var isRunning = false
  private var isCaptureRunning = false
  private var isPlaybackRunning = false
  private let captureQueue = DispatchQueue(label: "ai.darkmoor.gaia.audio-capture")
  private var activeSampleRate: Double = 0
  private var playbackFormat: AVAudioFormat?

  public func definition() -> ModuleDefinition {
    Name("GaiaAudioEngine")
    Events("onAudioFrame", "onAudioStatus")

    AsyncFunction("getCapabilities") { () -> [String: Any] in
      ["platform": "ios", "nativeCapture": true, "nativePcmPlayback": true, "voiceProcessingApi": true, "voiceProcessingRequiresCompatibleRoute": true]
    }

    AsyncFunction("startCapture") { (sampleRate: Int) throws -> [String: Any] in
      if self.isCaptureRunning { return ["started": true, "alreadyRunning": true] }
      guard (8000...48000).contains(sampleRate) else { throw self.error(1, "Unsupported sample rate") }
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth, .defaultToSpeaker])
      try session.setActive(true)
      let input = self.engine.inputNode
      do { try input.setVoiceProcessingEnabled(true) }
      catch { throw self.error(2, "iOS voice processing could not be enabled: \(error.localizedDescription)") }
      let format = input.outputFormat(forBus: 0)
      guard format.channelCount > 0, format.sampleRate > 0 else { throw self.error(3, "No usable microphone format") }
      self.activeSampleRate = format.sampleRate
      input.removeTap(onBus: 0)
      input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
        guard let self = self, let channel = buffer.floatChannelData?[0] else { return }
        let count = Int(buffer.frameLength)
        var pcm = [Int16](repeating: 0, count: count)
        for i in 0..<count { pcm[i] = Int16(max(-1.0, min(1.0, channel[i])) * Float(Int16.max)) }
        let encoded = Data(bytes: pcm, count: count * MemoryLayout<Int16>.size).base64EncodedString()
        self.sendEvent("onAudioFrame", ["data": encoded, "sampleRate": self.activeSampleRate, "encoding": "pcm_s16le"])
      }
      if !self.engine.isRunning {
        self.engine.prepare()
        try self.engine.start()
        self.isRunning = true
      }
      self.isCaptureRunning = true
      return ["started": true, "sampleRate": format.sampleRate, "voiceProcessingEnabled": true]
    }

    AsyncFunction("startPlayback") { (sampleRate: Int) throws -> [String: Any] in
      guard (8000...48000).contains(sampleRate) else { throw self.error(4, "Unsupported playback sample rate") }
      if self.isPlaybackRunning { return ["started": true, "alreadyRunning": true] }
      let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: Double(sampleRate), channels: 1, interleaved: false)!
      if !self.engine.attachedNodes.contains(self.player) {
        self.engine.attach(self.player)
        self.engine.connect(self.player, to: self.engine.mainMixerNode, format: format)
      }
      self.playbackFormat = format
      if !self.engine.isRunning {
        self.engine.prepare()
        try self.engine.start()
        self.isRunning = true
      }
      self.player.play()
      self.isPlaybackRunning = true
      return ["started": true, "sampleRate": sampleRate, "sharedVoiceProcessingEngine": true]
    }

    AsyncFunction("writePlaybackFrame") { (base64: String) throws -> [String: Any] in
      guard self.isPlaybackRunning, let format = self.playbackFormat, let data = Data(base64Encoded: base64), data.count >= 2, data.count % 2 == 0 else {
        throw self.error(5, "Playback requires an active PCM16LE stream")
      }
      let count = data.count / 2
      let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count))!
      buffer.frameLength = AVAudioFrameCount(count)
      let samples = data.withUnsafeBytes { raw -> [Int16] in
        let ptr = raw.bindMemory(to: Int16.self)
        return Array(ptr)
      }
      if let channel = buffer.floatChannelData?[0] {
        for i in 0..<count { channel[i] = Float(samples[i]) / Float(Int16.max) }
      }
      self.player.scheduleBuffer(buffer)
      return ["writtenFrames": count]
    }

    AsyncFunction("stopPlayback") { () -> [String: Bool] in
      self.player.stop()
      self.isPlaybackRunning = false
      self.playbackFormat = nil
      if !self.isCaptureRunning && self.engine.isRunning {
        self.engine.stop()
        self.isRunning = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      }
      return ["stopped": true]
    }

    AsyncFunction("stopCapture") { () -> [String: Bool] in
      if self.isCaptureRunning {
        self.engine.inputNode.removeTap(onBus: 0)
        self.isCaptureRunning = false
        if !self.isPlaybackRunning {
          self.engine.stop()
          self.isRunning = false
          try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
      }
      return ["stopped": true]
    }

    OnDestroy {
      self.player.stop()
      if self.isCaptureRunning { self.engine.inputNode.removeTap(onBus: 0) }
      if self.engine.isRunning { self.engine.stop() }
      self.isRunning = false
      self.isCaptureRunning = false
      self.isPlaybackRunning = false
    }
  }

  private func error(_ code: Int, _ message: String) -> NSError {
    NSError(domain: "GaiaAudioEngine", code: code, userInfo: [NSLocalizedDescriptionKey: message])
  }
}
