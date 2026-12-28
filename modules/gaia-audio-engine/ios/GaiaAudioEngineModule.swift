import ExpoModulesCore
import AVFoundation

public class GaiaAudioEngineModule: Module {
  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private var isRunning = false
  private var isCaptureRunning = false
  private var isPlaybackRunning = false
  private var requestedAecMode = "auto"
  private let captureQueue = DispatchQueue(label: "ai.darkmoor.gaia.audio-capture")
  private var activeSampleRate: Double = 0
  private var playbackFormat: AVAudioFormat?
  private let timelineLock = NSLock()
  private var captureSequence: Int64 = 0
  private var captureSampleCursor: Int64 = 0
  private var playbackSampleCursor: Int64 = 0
  private var latestCaptureSampleTime: Int64 = -1
  private var latestCaptureHostTime: UInt64 = 0
  private var latestCaptureHostTimeValid = false

  public func definition() -> ModuleDefinition {
    Name("GaiaAudioEngine")
    Events("onAudioFrame", "onRenderReferenceFrame", "onAudioStatus")

    AsyncFunction("getCaptureSourceCapabilities") { () -> [String: Any] in
      ["platform": "ios", "voiceCommunicationAvailable": true,
       "unprocessedApiAvailable": false, "unprocessedAdvertisedByDevice": false,
       "independentConcurrentRawCapture": false,
       "note": "Independent unprocessed capture profile is not implemented on iOS."]
    }

    AsyncFunction("getCapabilities") { () -> [String: Any] in
      ["platform": "ios", "nativeCapture": true, "nativePcmPlayback": true,
       "voiceProcessingApi": true, "voiceProcessingRequiresCompatibleRoute": true,
       "aecMode": self.requestedAecMode,
       "aecModesSupported": ["auto", "platform", "off"],
       "nativePartitionedAecAvailable": false]
    }

    AsyncFunction("getAudioProcessingStatus") { () -> [String: Any] in
      let input = self.engine.inputNode
      return [
        "platform": "ios",
        "captureActive": self.isCaptureRunning,
        "playbackActive": self.isPlaybackRunning,
        "voiceProcessingEnabled": input.isVoiceProcessingEnabled,
        "aecRuntimeMode": self.requestedAecMode,
        "aecEffectivePath": input.isVoiceProcessingEnabled ? "ios_voice_processing" : "none",
        "audioSessionCategory": AVAudioSession.sharedInstance().category.rawValue,
        "audioSessionMode": AVAudioSession.sharedInstance().mode.rawValue,
        "inputSampleRate": input.outputFormat(forBus: 0).sampleRate
      ]
    }

    AsyncFunction("setAecMode") { (requestedMode: String) throws -> [String: Any] in
      let mode = requestedMode.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
      guard ["auto", "platform", "native", "off"].contains(mode) else {
        throw self.error(7, "AEC mode must be one of: auto, platform, native, off")
      }
      guard mode != "native" else {
        throw self.error(8, "Partitioned native AEC is Android-only; iOS uses AVAudioEngine voice processing")
      }
      self.requestedAecMode = mode
      let enabled = mode != "off"
      if self.isCaptureRunning {
        try self.engine.inputNode.setVoiceProcessingEnabled(enabled)
      }
      return [
        "requestedMode": mode,
        "effectivePath": enabled ? "ios_voice_processing" : "none",
        "platformAecEnabled": enabled && self.engine.inputNode.isVoiceProcessingEnabled,
        "nativeAecAvailable": false
      ]
    }

    AsyncFunction("setRawCaptureDiagnostics") { (_: Bool) -> [String: Any] in
      ["enabled": false, "supported": false, "reason": "Android diagnostic capture API is not available on iOS"]
    }

    AsyncFunction("createCalibrationStimulus") { (_: Int, _: Int, _: Double, _: Double) throws -> [String: Any] in
      throw self.error(10, "The logarithmic calibration stimulus generator is currently Android-only")
    }

    AsyncFunction("runAecBenchmark") { (_: Int) throws -> [String: Any] in
      throw self.error(9, "The partitioned native AEC benchmark is available on Android only")
    }

    AsyncFunction("getClockSnapshot") { () -> [String: Any] in
      self.timelineLock.lock()
      let captureSampleTime = self.latestCaptureSampleTime
      let captureHostTime = self.latestCaptureHostTime
      let captureValid = self.latestCaptureHostTimeValid
      let captureRate = self.activeSampleRate
      let renderRate = self.playbackFormat?.sampleRate ?? 0
      self.timelineLock.unlock()
      var result: [String: Any] = [
        "platform": "ios",
        "captureSampleRate": captureRate,
        "renderSampleRate": renderRate,
        "captureValid": captureValid,
        "captureFramePosition": captureSampleTime,
        "captureHostTimeTicks": captureHostTime,
        "captureHostTimeSeconds": captureValid ? AVAudioTime.seconds(forHostTime: captureHostTime) : -1,
        "captureTimestampSource": "AVAudioTime_from_input_tap",
        "renderTimestampSource": "AVAudioPlayerNode_lastRenderTime"
      ]
      if let renderTime = self.player.lastRenderTime,
         let playerTime = self.player.playerTime(forNodeTime: renderTime) {
        result["renderValid"] = true
        result["renderFramePosition"] = playerTime.sampleTime
        result["renderHostTimeTicks"] = renderTime.hostTime
        result["renderHostTimeSeconds"] = AVAudioTime.seconds(forHostTime: renderTime.hostTime)
      } else {
        result["renderValid"] = false
      }
      return result
    }

    AsyncFunction("startCapture") { (sampleRate: Int, captureProfile: String) throws -> [String: Any] in
      guard captureProfile == "voice_communication" else { throw self.error(11, "Unprocessed independent capture profile is Android-only and unavailable on iOS") }
      if self.isCaptureRunning { return ["started": true, "alreadyRunning": true] }
      guard (8000...48000).contains(sampleRate) else { throw self.error(1, "Unsupported sample rate") }
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth, .defaultToSpeaker])
      try session.setActive(true)
      let input = self.engine.inputNode
      do { try input.setVoiceProcessingEnabled(self.requestedAecMode != "off") }
      catch { throw self.error(2, "iOS voice processing could not be enabled: \(error.localizedDescription)") }
      let format = input.outputFormat(forBus: 0)
      guard format.channelCount > 0, format.sampleRate > 0 else { throw self.error(3, "No usable microphone format") }
      self.activeSampleRate = format.sampleRate
      self.timelineLock.lock()
      self.captureSequence = 0
      self.captureSampleCursor = 0
      self.latestCaptureSampleTime = -1
      self.latestCaptureHostTime = 0
      self.latestCaptureHostTimeValid = false
      self.timelineLock.unlock()
      input.removeTap(onBus: 0)
      input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, when in
        guard let self = self, let channel = buffer.floatChannelData?[0] else { return }
        let count = Int(buffer.frameLength)
        var pcm = [Int16](repeating: 0, count: count)
        for i in 0..<count { pcm[i] = Int16(max(-1.0, min(1.0, channel[i])) * Float(Int16.max)) }
        let encoded = Data(bytes: pcm, count: count * MemoryLayout<Int16>.size).base64EncodedString()
        self.timelineLock.lock()
        let sequence = self.captureSequence
        let sampleStart = self.captureSampleCursor
        self.captureSequence += 1
        self.captureSampleCursor += Int64(count)
        self.latestCaptureSampleTime = when.sampleTime
        self.latestCaptureHostTime = when.hostTime
        self.latestCaptureHostTimeValid = when.isHostTimeValid && when.isSampleTimeValid
        self.timelineLock.unlock()
        self.sendEvent("onAudioFrame", [
          "data": encoded, "sampleRate": self.activeSampleRate, "encoding": "pcm_s16le",
          "sequence": sequence, "sampleStart": sampleStart, "frameCount": count,
          "monotonicNs": Int64(DispatchTime.now().uptimeNanoseconds),
          "captureSampleTime": when.sampleTime,
          "captureHostTimeTicks": when.hostTime,
          "captureHostTimeSeconds": when.isHostTimeValid ? AVAudioTime.seconds(forHostTime: when.hostTime) : -1
        ])
      }
      // Attach the render node before the shared engine starts. This avoids
      // mutating the running AVAudioEngine graph when playback begins mid-capture.
      if !self.engine.attachedNodes.contains(self.player) {
        self.engine.attach(self.player)
        // Leave the player-to-mixer connection format unspecified. The mixer
        // performs format conversion from the scheduled TTS PCM rate (normally
        // 24 kHz) to the active hardware route; hard-coding 16 kHz here causes
        // a capture/playback format mismatch during duplex sessions.
        self.engine.connect(self.player, to: self.engine.mainMixerNode, format: nil)
      }
      if !self.engine.isRunning {
        self.engine.prepare()
        try self.engine.start()
        self.isRunning = true
      }
      self.isCaptureRunning = true
      return ["started": true, "sampleRate": format.sampleRate, "voiceProcessingEnabled": input.isVoiceProcessingEnabled, "aecMode": self.requestedAecMode]
    }

    AsyncFunction("startPlayback") { (sampleRate: Int) throws -> [String: Any] in
      guard (8000...48000).contains(sampleRate) else { throw self.error(4, "Unsupported playback sample rate") }
      if self.isPlaybackRunning { return ["started": true, "alreadyRunning": true] }
      let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: Double(sampleRate), channels: 1, interleaved: false)!
      if !self.engine.attachedNodes.contains(self.player) {
        self.engine.attach(self.player)
        self.engine.connect(self.player, to: self.engine.mainMixerNode, format: nil)
      }
      self.playbackFormat = format
      self.timelineLock.lock()
      self.playbackSampleCursor = 0
      self.timelineLock.unlock()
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
      self.timelineLock.lock()
      let sampleStart = self.playbackSampleCursor
      self.playbackSampleCursor += Int64(count)
      self.timelineLock.unlock()
      self.player.scheduleBuffer(buffer)
      self.sendEvent("onRenderReferenceFrame", [
        "data": base64, "sampleRate": Int(format.sampleRate), "encoding": "pcm_s16le",
        "sequence": sampleStart, "sampleStart": sampleStart, "frameCount": count,
        "monotonicNs": Int64(DispatchTime.now().uptimeNanoseconds)
      ])
      return ["writtenFrames": count, "playbackSampleStart": sampleStart,
        "playbackSampleEnd": sampleStart + Int64(count),
        "monotonicNs": Int64(DispatchTime.now().uptimeNanoseconds)]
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
