import ExpoModulesCore
import AVFoundation

public class GaiaAudioEngineModule: Module {
  private let engine = AVAudioEngine()
  private var isRunning = false
  private let captureQueue = DispatchQueue(label: "ai.darkmoor.gaia.audio-capture")
  private var activeSampleRate: Double = 0

  public func definition() -> ModuleDefinition {
    Name("GaiaAudioEngine")
    Events("onAudioFrame", "onAudioStatus")

    AsyncFunction("getCapabilities") { () -> [String: Any] in
      return [
        "platform": "ios",
        "nativeCapture": true,
        "voiceProcessingApi": true,
        "voiceProcessingRequiresCompatibleRoute": true
      ]
    }

    AsyncFunction("startCapture") { (sampleRate: Int) throws -> [String: Any] in
      if self.isRunning { return ["started": true, "alreadyRunning": true] }
      guard sampleRate >= 8000 && sampleRate <= 48000 else {
        throw NSError(domain: "GaiaAudioEngine", code: 1, userInfo: [NSLocalizedDescriptionKey: "Unsupported sample rate"])
      }
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth, .defaultToSpeaker])
      try session.setActive(true)

      let input = self.engine.inputNode
      do {
        try input.setVoiceProcessingEnabled(true)
      } catch {
        throw NSError(domain: "GaiaAudioEngine", code: 2, userInfo: [NSLocalizedDescriptionKey: "iOS voice processing could not be enabled: \(error.localizedDescription)"])
      }
      let format = input.outputFormat(forBus: 0)
      guard format.channelCount > 0, format.sampleRate > 0 else {
        throw NSError(domain: "GaiaAudioEngine", code: 3, userInfo: [NSLocalizedDescriptionKey: "No usable microphone format"])
      }
      self.activeSampleRate = format.sampleRate
      input.removeTap(onBus: 0)
      input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
        guard let self = self, let channel = buffer.floatChannelData?[0] else { return }
        let count = Int(buffer.frameLength)
        var pcm = [Int16](repeating: 0, count: count)
        for i in 0..<count {
          let value = max(-1.0, min(1.0, channel[i]))
          pcm[i] = Int16(value * Float(Int16.max))
        }
        let data = Data(bytes: pcm, count: count * MemoryLayout<Int16>.size)
        let encoded = data.base64EncodedString()
        self.sendEvent("onAudioFrame", [
          "data": encoded,
          "sampleRate": self.activeSampleRate,
          "encoding": "pcm_s16le"
        ])
      }
      self.engine.prepare()
      try self.engine.start()
      self.isRunning = true
      return ["started": true, "sampleRate": format.sampleRate, "voiceProcessingEnabled": true]
    }

    AsyncFunction("stopCapture") { () -> [String: Bool] in
      if self.isRunning {
        self.engine.inputNode.removeTap(onBus: 0)
        self.engine.stop()
        self.isRunning = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      }
      return ["stopped": true]
    }

    OnDestroy {
      if self.isRunning {
        self.engine.inputNode.removeTap(onBus: 0)
        self.engine.stop()
        self.isRunning = false
      }
    }
  }
}
