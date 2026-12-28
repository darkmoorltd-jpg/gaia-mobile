package expo.modules.gaiaaudioengine

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.AudioTimestamp
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.media.audiofx.AutomaticGainControl
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference
import kotlin.concurrent.thread

private fun ShortArray.toPcm16LeBytes(): ByteArray {
  val output = ByteArray(size * 2)
  for (i in indices) {
    output[i * 2] = (this[i].toInt() and 0xff).toByte()
    output[i * 2 + 1] = ((this[i].toInt() shr 8) and 0xff).toByte()
  }
  return output
}


private class HardwareClockRateProbe {
  private var previousFrame = -1L
  private var previousTimeNs = -1L
  private var smoothedPpm: Double? = null

  @Synchronized
  fun update(frame: Long, timeNs: Long, nominalRate: Int): Double? {
    if (frame < 0L || timeNs <= 0L || nominalRate <= 0) return null
    if (previousFrame >= 0L && previousTimeNs > 0L) {
      val deltaFrames = frame - previousFrame
      val deltaNs = timeNs - previousTimeNs
      if (deltaFrames > 0L && deltaNs > 0L) {
        val measuredRate = deltaFrames.toDouble() * 1_000_000_000.0 / deltaNs.toDouble()
        val ppm = ((measuredRate / nominalRate.toDouble()) - 1.0) * 1_000_000.0
        if (ppm.isFinite() && kotlin.math.abs(ppm) <= 5_000.0) {
          smoothedPpm = smoothedPpm?.let { it * 0.8 + ppm * 0.2 } ?: ppm
        }
      }
    }
    previousFrame = frame
    previousTimeNs = timeNs
    return smoothedPpm
  }

  @Synchronized
  fun reset() {
    previousFrame = -1L
    previousTimeNs = -1L
    smoothedPpm = null
  }
}

class GaiaAudioEngineModule : Module() {
  private val running = AtomicBoolean(false)
  private val playbackRunning = AtomicBoolean(false)
  private val captureSequence = AtomicLong(0)
  private val captureSamples = AtomicLong(0)
  private val playbackSamples = AtomicLong(0)
  private val captureClockProbe = HardwareClockRateProbe()
  private val renderClockProbe = HardwareClockRateProbe()
  private val referenceDriftController = ReferenceDriftController()
  private val referenceResampler = AdaptivePcm16Resampler()
  private val nativeReferenceRing = Pcm16SpscRing(96_000)
  private val captureRenderMapper = CaptureRenderPositionMapper()
  @Volatile private var renderSourceToHardwareOffset = 0L
  @Volatile private var estimatedAcousticDelaySamples = 0
  private val delayEstimatorCadence = AtomicLong(0)
  private val duplexMetrics = DuplexSignalMetrics()
  private val nativePartitionedAec = NativePartitionedAec(blockSize = 128, partitionCount = 32)
  private val nativeAecMode = AtomicReference("auto")
  private val rawCaptureDiagnostics = AtomicBoolean(false)
  @Volatile private var nativeAecLastMetrics: NativePartitionedAec.Metrics? = null
  @Volatile private var captureSampleRate = 0
  @Volatile private var playbackSampleRate = 0
  @Volatile private var activeCaptureSource = "VOICE_COMMUNICATION"
  private var recorder: AudioRecord? = null
  private var worker: Thread? = null
  private var playback: AudioTrack? = null
  private var aec: AcousticEchoCanceler? = null
  private var ns: NoiseSuppressor? = null
  private var agc: AutomaticGainControl? = null

  private fun effectiveAecPath(): String = when (nativeAecMode.get()) {
    "off" -> "none"
    "native" -> if (running.get()) "native_partitioned" else "native_partitioned_selected"
    "platform" -> if (aec?.enabled == true) "android_platform" else "platform_unavailable"
    else -> if (aec?.enabled == true) "android_platform" else "native_partitioned_fallback"
  }

  override fun definition() = ModuleDefinition {
    Name("GaiaAudioEngine")
    Events("onAudioFrame", "onRenderReferenceFrame", "onAudioStatus")

    AsyncFunction("getCaptureSourceCapabilities") {
      val manager = appContext.reactContext?.getSystemService(android.content.Context.AUDIO_SERVICE) as? AudioManager
      val unprocessedProperty = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) manager?.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED) else null
      val supported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && unprocessedProperty.equals("true", ignoreCase = true)
      mapOf("platform" to "android", "voiceCommunicationAvailable" to true,
        "unprocessedApiAvailable" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N),
        "unprocessedAdvertisedByDevice" to supported,
        "unprocessedProperty" to unprocessedProperty,
        "independentConcurrentRawCapture" to false,
        "note" to "UNPROCESSED is an opt-in sequential capture profile; device advertisement is not proof of a flat hardware path.")
    }

    AsyncFunction("getCapabilities") {
      mapOf(
        "platform" to "android", "nativeCapture" to true, "nativePcmPlayback" to true,
        "voiceCommunicationSource" to true,
        "aecApiAvailable" to AcousticEchoCanceler.isAvailable(),
        "noiseSuppressorAvailable" to NoiseSuppressor.isAvailable(),
        "automaticGainControlAvailable" to AutomaticGainControl.isAvailable(),
        "clockTimestampApiAvailable" to true,
        "aecMode" to nativeAecMode.get(),
        "aecModesSupported" to listOf("auto", "platform", "native", "off"),
        "nativePartitionedAecEngineAvailable" to true,
        "nativePartitionedAecMode" to "runtime_selectable"
      )
    }

    AsyncFunction("getAudioProcessingStatus") {
      fun effectStatus(effect: android.media.audiofx.AudioEffect?): Map<String, Any?> = mapOf(
        "available" to (effect != null),
        "enabled" to (effect?.enabled == true),
        "hasControl" to (effect?.hasControl() == true)
      )
      mapOf(
        "platform" to "android",
        "captureActive" to running.get(),
        "audioSessionId" to (recorder?.audioSessionId ?: -1),
        "aecRuntimeMode" to nativeAecMode.get(),
        "aecEffectivePath" to effectiveAecPath(),
        "aec" to effectStatus(aec),
        "noiseSuppressor" to effectStatus(ns),
        "automaticGainControl" to effectStatus(agc),
        "aecApiAvailable" to AcousticEchoCanceler.isAvailable(),
        "noiseSuppressorApiAvailable" to NoiseSuppressor.isAvailable(),
        "agcApiAvailable" to AutomaticGainControl.isAvailable(),
        "nativePartitionedAec" to mapOf(
          "available" to true,
          "enabled" to (nativeAecLastMetrics?.active == true),
          "adapting" to (nativeAecLastMetrics?.adapting == true),
          "erleDb" to nativeAecLastMetrics?.erleDb,
          "coherence" to nativeAecLastMetrics?.coherence,
          "filterTaps" to 4096,
          "policy" to "runtime_selectable",
          "effectivePath" to effectiveAecPath()
        )
      )
    }

    AsyncFunction("setAecMode") { requestedMode: String ->
      val mode = requestedMode.trim().lowercase()
      require(mode in setOf("auto", "platform", "native", "off")) {
        "AEC mode must be one of: auto, platform, native, off"
      }
      nativeAecMode.set(mode)
      val platformEffect = aec
      when (mode) {
        "platform", "auto" -> {
          if (platformEffect != null) platformEffect.enabled = true
          nativePartitionedAec.reset()
          nativeAecLastMetrics = null
        }
        "native", "off" -> {
          if (platformEffect != null) platformEffect.enabled = false
          nativePartitionedAec.reset()
          nativeAecLastMetrics = null
        }
      }
      mapOf(
        "requestedMode" to mode,
        "effectivePath" to effectiveAecPath(),
        "platformAecAvailable" to AcousticEchoCanceler.isAvailable(),
        "platformAecEnabled" to (platformEffect?.enabled == true),
        "nativeAecAvailable" to true
      )
    }

    AsyncFunction("setRawCaptureDiagnostics") { enabled: Boolean ->
      rawCaptureDiagnostics.set(enabled)
      mapOf("enabled" to rawCaptureDiagnostics.get(), "captureSource" to activeCaptureSource,
        "rawGuarantee" to false, "warning" to "OEM DSP or platform AEC may process AudioRecord PCM before GAIA receives it.")
    }

    AsyncFunction("createCalibrationStimulus") { durationMs: Int, sampleRate: Int, startHz: Double, endHz: Double ->
      val samples = AcousticCalibration.createLogSweep(durationMs, sampleRate, startHz, endHz)
      mapOf("data" to Base64.encodeToString(samples.toPcm16LeBytes(), Base64.NO_WRAP),
        "sampleRate" to sampleRate, "durationMs" to (samples.size * 1000.0 / sampleRate),
        "frames" to samples.size, "encoding" to "pcm_s16le", "stimulus" to "logarithmic_sine_sweep",
        "startHz" to startHz, "endHz" to endHz, "peakAmplitude" to 0.25,
        "splCalibrated" to false,
        "warning" to "Digital sweep only; acoustic SPL calibration requires an external calibrated microphone or meter.")
    }

    AsyncFunction("runAecBenchmark") { durationMs: Int ->
      require(durationMs in 500..10000) { "Benchmark duration must be between 500 and 10000 ms" }
      val sampleRate = 16000
      val totalSamples = ((sampleRate.toLong() * durationMs / 1000L) / 128L * 128L).toInt()
      val benchmarkAec = NativePartitionedAec(blockSize = 128, partitionCount = 32)
      var rng = 0x13579BDF
      fun nextNoise(): Double {
        rng = rng * 1664525 + 1013904223
        return (((rng ushr 8) and 0xFFFF) - 32768).toDouble() * 0.12
      }
      val reference = ShortArray(totalSamples) {
        rng = rng * 1664525 + 1013904223
        ((((rng ushr 8) and 0xFFFF) - 32768) * 0.45).toInt().toShort()
      }
      val microphone = ShortArray(totalSamples) { i ->
        fun tap(delay: Int): Double = if (i >= delay) reference[i - delay].toDouble() else 0.0
        val echo = 0.62 * tap(96) + 0.21 * tap(137) - 0.11 * tap(211)
        (echo + nextNoise()).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
      }
      var inputEnergy = 0.0
      var outputEnergy = 0.0
      val startedNs = System.nanoTime()
      var offset = 0
      while (offset < totalSamples) {
        val count = minOf(1024, totalSamples - offset)
        val refBlock = reference.copyOfRange(offset, offset + count)
        val micBlock = microphone.copyOfRange(offset, offset + count)
        val outBlock = ShortArray(count)
        benchmarkAec.processInto(refBlock, micBlock, outBlock, count)
        for (i in 0 until count) {
          val input = micBlock[i].toDouble()
          val output = outBlock[i].toDouble()
          inputEnergy += input * input
          outputEnergy += output * output
        }
        offset += count
      }
      val elapsedNs = System.nanoTime() - startedNs
      val inputRms = kotlin.math.sqrt(inputEnergy / totalSamples)
      val residualRms = kotlin.math.sqrt(outputEnergy / totalSamples)
      val erleDb = if (outputEnergy > 1.0 && inputEnergy > 1.0) 10.0 * kotlin.math.log10(inputEnergy / outputEnergy) else null
      mapOf(
        "benchmark" to "deterministic_synthetic_echo_path",
        "sampleRate" to sampleRate,
        "requestedDurationMs" to durationMs,
        "actualDurationMs" to (totalSamples * 1000.0 / sampleRate),
        "samplesProcessed" to totalSamples,
        "echoPath" to listOf(mapOf("delaySamples" to 96, "gain" to 0.62), mapOf("delaySamples" to 137, "gain" to 0.21), mapOf("delaySamples" to 211, "gain" to -0.11)),
        "filterTaps" to 4096,
        "inputRms" to inputRms,
        "residualRms" to residualRms,
        "measuredErleDb" to erleDb,
        "processingTimeMs" to elapsedNs / 1_000_000.0,
        "processingRealtimeRatio" to (elapsedNs.toDouble() / (durationMs * 1_000_000.0)),
        "engineMetrics" to benchmarkAec.metrics().let { mapOf("adapting" to it.adapting, "coherence" to it.coherence, "divergenceDetected" to it.divergenceDetected) },
        "deviceAcousticValidation" to false
      )
    }

    AsyncFunction("getClockSnapshot") {
      val capture = recorder
      val render = playback
      val captureTs = AudioTimestamp()
      val renderTs = AudioTimestamp()
      val captureValid = capture != null && capture.getTimestamp(captureTs, AudioTimestamp.TIMEBASE_MONOTONIC) == AudioRecord.SUCCESS
      val renderValid = render != null && render.getTimestamp(renderTs)
      val captureRatePpm = if (captureValid) captureClockProbe.update(
        captureTs.framePosition, captureTs.nanoTime, captureSampleRate
      ) else null
      val renderRatePpm = if (renderValid) renderClockProbe.update(
        renderTs.framePosition, renderTs.nanoTime, playbackSampleRate
      ) else null
      val relativeDriftPpm = if (captureRatePpm != null && renderRatePpm != null) renderRatePpm - captureRatePpm else null
      // Positive render-minus-capture drift means reference samples must be
      // consumed slightly faster (fewer output frames), hence the sign inversion.
      val appliedReferencePpm = referenceDriftController.update(relativeDriftPpm?.let { -it })
      mapOf(
        "platform" to "android",
        "captureClockRatePpm" to captureRatePpm,
        "renderClockRatePpm" to renderRatePpm,
        "relativeClockDriftPpm" to relativeDriftPpm,
        "clockRateEstimateValid" to (captureRatePpm != null && renderRatePpm != null),
        "referenceResamplerAppliedPpm" to appliedReferencePpm,
        "referenceDriftControllerLocked" to referenceDriftController.isLocked(),
        "captureValid" to captureValid,
        "captureFramePosition" to if (captureValid) captureTs.framePosition else -1L,
        "captureTimeNs" to if (captureValid) captureTs.nanoTime else -1L,
        "captureSampleRate" to captureSampleRate,
        "renderValid" to renderValid,
        "renderFramePosition" to if (renderValid) renderTs.framePosition else -1L,
        "renderTimeNs" to if (renderValid) renderTs.nanoTime else -1L,
        "renderSampleRate" to playbackSampleRate,
        "captureTimestampSource" to "AudioRecord.getTimestamp_MONOTONIC",
        "renderTimestampSource" to "AudioTrack.getTimestamp"
      )
    }

    AsyncFunction("getReferenceAlignmentStatus") {
      val ring = nativeReferenceRing.snapshot()
      mapOf(
        "ringCapacityFrames" to 96_000,
        "ringWriteSequence" to ring.writeSequence,
        "ringRetainedFrames" to ring.retainedFrames,
        "ringOverruns" to ring.overruns,
        "ringUnderruns" to ring.underruns,
        "droppedReferenceFrames" to duplexMetrics.droppedFrames(),
        "erleAvailable" to (nativeAecLastMetrics?.erleDb != null),
        "erleStatus" to if (nativeAecLastMetrics?.erleDb != null) "measured_from_native_partitioned_aec_residual" else "unavailable_without_valid_reference_or_active_far_end",
        "nativeAec" to mapOf(
          "engine" to "partitioned_frequency_domain_MDF",
          "active" to (nativeAecLastMetrics?.active == true),
          "adapting" to (nativeAecLastMetrics?.adapting == true),
          "erleDb" to nativeAecLastMetrics?.erleDb,
          "referenceRms" to nativeAecLastMetrics?.referenceRms,
          "microphoneRms" to nativeAecLastMetrics?.microphoneRms,
          "residualRms" to nativeAecLastMetrics?.residualRms,
          "coherence" to nativeAecLastMetrics?.coherence,
          "divergenceDetected" to (nativeAecLastMetrics?.divergenceDetected == true),
          "filterTaps" to 4096,
          "policy" to "runtime_selectable"
        ),
        "estimatedAcousticDelaySamples" to estimatedAcousticDelaySamples,
        "estimatedAcousticDelayMs" to if (playbackSampleRate > 0) estimatedAcousticDelaySamples * 1000.0 / playbackSampleRate else 0.0,
        "controllerLocked" to referenceDriftController.isLocked(),
        "appliedDriftPpm" to referenceDriftController.currentPpm(),
        "resampler" to "linear_pcm16_mono_worker_thread",
        "nativeAecAlgorithm" to "uniform_partitioned_frequency_domain_MDF",
        "nativeAecBlockSize" to 128,
        "nativeAecPartitions" to 32,
        "nativeAecFilterLengthSamples" to 4096,
        "nativeAecFilterLengthMsAt16k" to 256.0,
        "delayEstimator" to "normalized_cross_correlation_diagnostic_only",
        "maxResamplerCorrectionPpm" to 1000.0,
        "maxSlewPpmPerCall" to 5.0
      )
    }

    AsyncFunction("resampleReferencePcm") { data: String ->
      val bytes = Base64.decode(data, Base64.DEFAULT)
      require(bytes.isNotEmpty() && bytes.size % 2 == 0) { "Expected PCM16LE mono data" }
      val samples = ShortArray(bytes.size / 2) { i ->
        (((bytes[i * 2 + 1].toInt() shl 8) or (bytes[i * 2].toInt() and 0xff))).toShort()
      }
      val output = referenceResampler.process(samples, referenceDriftController.currentPpm())
      val outputBytes = ByteArray(output.size * 2)
      for (i in output.indices) {
        outputBytes[i * 2] = (output[i].toInt() and 0xff).toByte()
        outputBytes[i * 2 + 1] = ((output[i].toInt() shr 8) and 0xff).toByte()
      }
      mapOf(
        "data" to Base64.encodeToString(outputBytes, Base64.NO_WRAP),
        "inputFrames" to samples.size,
        "outputFrames" to output.size,
        "appliedDriftPpm" to referenceDriftController.currentPpm()
      )
    }

    AsyncFunction("evaluateAecTrial") { options: Map<String, Any?> ->
      fun stringArg(key: String): String = options[key] as? String
        ?: throw IllegalArgumentException("Missing string argument: $key")
      fun intArg(key: String): Int = (options[key] as? Number)?.toInt()
        ?: throw IllegalArgumentException("Missing numeric argument: $key")
      fun longArg(key: String): Long = (options[key] as? Number)?.toLong()
        ?: throw IllegalArgumentException("Missing numeric argument: $key")
      fun booleanArg(key: String): Boolean = options[key] as? Boolean
        ?: throw IllegalArgumentException("Missing boolean argument: $key")
      val referenceData = stringArg("referenceData")
      val microphoneBeforeAecData = stringArg("microphoneBeforeAecData")
      val microphoneAfterAecData = stringArg("microphoneAfterAecData")
      val sampleRate = intArg("sampleRate")
      val maxDelayMs = intArg("maxDelayMs")
      val farEndOnly = booleanArg("farEndOnly")
      val captureTimestampValid = booleanArg("captureTimestampValid")
      val renderTimestampValid = booleanArg("renderTimestampValid")
      val routeStable = booleanArg("routeStable")
      val clipped = booleanArg("clipped")
      val droppedFrames = longArg("droppedFrames")
      fun decodeTrialPcm(value: String): ShortArray {
        val bytes = Base64.decode(value, Base64.DEFAULT)
        require(bytes.size >= 1024 && bytes.size % 2 == 0) { "Expected at least 512 PCM16LE mono samples" }
        return ShortArray(bytes.size / 2) { i ->
          (((bytes[i * 2 + 1].toInt() shl 8) or (bytes[i * 2].toInt() and 0xff))).toShort()
        }
      }
      val result = AecTrialEvaluator.evaluate(
        decodeTrialPcm(referenceData),
        decodeTrialPcm(microphoneBeforeAecData),
        decodeTrialPcm(microphoneAfterAecData),
        sampleRate, maxDelayMs, farEndOnly,
        captureTimestampValid, renderTimestampValid, routeStable, clipped, droppedFrames
      )
      mapOf(
        "validForErle" to result.validForErle, "reason" to result.reason,
        "sampleRate" to result.sampleRate, "alignedSamples" to result.alignedSamples,
        "delaySamples" to result.delaySamples, "delayMs" to result.delayMs,
        "correlationPeak" to result.correlationPeak,
        "peakToSidelobeDb" to result.peakToSidelobeDb,
        "rawEchoGain" to result.rawEchoGain, "residualEchoGain" to result.residualEchoGain,
        "erleDb" to result.erleDb, "correlatedEchoAttenuationDb" to result.correlatedEchoAttenuationDb,
        "rawRms" to result.rawRms,
        "residualRms" to result.residualRms,
        "rawEchoExplainedPower" to result.rawEchoExplainedPower,
        "residualEchoExplainedPower" to result.residualEchoExplainedPower,
        "measurement" to "reference_correlated_far_end_only_estimate",
        "winnerDeclared" to false
      )
    }

    AsyncFunction("estimateReferenceDelay") { referenceData: String, capturedData: String, sampleRate: Int ->
      require(sampleRate in 8000..48000) { "Unsupported sample rate" }
      fun decodePcm(value: String): ShortArray {
        val bytes = Base64.decode(value, Base64.DEFAULT)
        require(bytes.size >= 256 && bytes.size % 2 == 0) { "Expected at least 128 PCM16LE samples" }
        return ShortArray(bytes.size / 2) { i ->
          (((bytes[i * 2 + 1].toInt() shl 8) or (bytes[i * 2].toInt() and 0xff))).toShort()
        }
      }
      val estimate = AcousticDelayEstimator.estimate(
        decodePcm(referenceData), decodePcm(capturedData), sampleRate
      )
      mapOf(
        "valid" to estimate.valid,
        "delaySamples" to estimate.delaySamples,
        "delayMs" to estimate.delayMs,
        "correlationPeak" to estimate.peak,
        "diagnosticOnly" to true
      )
    }

    AsyncFunction("startCapture") { sampleRate: Int, captureProfile: String ->
      if (running.get()) return@AsyncFunction mapOf("started" to true, "alreadyRunning" to true)
      require(sampleRate in 8000..48000) { "Unsupported sample rate" }
      val min = AudioRecord.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      require(min > 0) { "AudioRecord configuration unsupported" }
      val profile = captureProfile.trim().lowercase()
      require(profile == "voice_communication" || profile == "unprocessed") { "Capture profile must be voice_communication or unprocessed" }
      val manager = appContext.reactContext?.getSystemService(android.content.Context.AUDIO_SERVICE) as? AudioManager
      val unprocessedSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N &&
        manager?.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED).equals("true", ignoreCase = true)
      require(profile != "unprocessed" || unprocessedSupported) { "UNPROCESSED capture is not advertised by this Android device; refusing to label a processed stream as raw." }
      val source = if (profile == "unprocessed") MediaRecorder.AudioSource.UNPROCESSED else MediaRecorder.AudioSource.VOICE_COMMUNICATION
      activeCaptureSource = if (profile == "unprocessed") "UNPROCESSED" else "VOICE_COMMUNICATION"
      val bufferSize = maxOf(min * 2, sampleRate / 5 * 2)
      val audioRecord = AudioRecord(source, sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, bufferSize)
      check(audioRecord.state == AudioRecord.STATE_INITIALIZED) { "AudioRecord initialization failed" }
      recorder = audioRecord
      captureSampleRate = sampleRate
      captureClockProbe.reset()
      nativeReferenceRing.reset(); captureRenderMapper.reset(); renderSourceToHardwareOffset = 0L; estimatedAcousticDelaySamples = 0
      nativePartitionedAec.reset()
      nativeAecLastMetrics = null
      aec = if (profile == "voice_communication" && AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(audioRecord.audioSessionId)?.also {
        it.enabled = nativeAecMode.get() == "auto" || nativeAecMode.get() == "platform"
      } else null
      ns = if (profile == "voice_communication" && NoiseSuppressor.isAvailable()) NoiseSuppressor.create(audioRecord.audioSessionId)?.also { it.enabled = true } else null
      agc = if (profile == "voice_communication" && AutomaticGainControl.isAvailable()) AutomaticGainControl.create(audioRecord.audioSessionId)?.also { it.enabled = true } else null
      audioRecord.startRecording()
      running.set(true)
      captureSequence.set(0)
      captureSamples.set(0)
      worker = thread(name = "GaiaAudioCapture") {
        val bytes = ByteArray(2048)
        var filledBytes = 0
        while (running.get()) {
          val count = try { audioRecord.read(bytes, filledBytes, bytes.size - filledBytes) } catch (_: Exception) { -1 }
          if (count > 0 && running.get()) {
            filledBytes += count
            if (filledBytes < bytes.size) continue
            val evenCount = filledBytes - (filledBytes % 2)
            filledBytes = 0
            val sequence = captureSequence.getAndIncrement()
            val frameCount = evenCount / 2
            val sampleStart = captureSamples.getAndAdd(frameCount.toLong())
            // Hardware timestamp is a separate clock observation; it is not
            // assumed to be the exact start time of this read() buffer.
            val captureTimestamp = AudioTimestamp()
            val captureTimestampValid = audioRecord.getTimestamp(
              captureTimestamp, AudioTimestamp.TIMEBASE_MONOTONIC
            ) == AudioRecord.SUCCESS
            val capturedPcm = ShortArray(frameCount) { i ->
              (((bytes[i * 2 + 1].toInt() shl 8) or (bytes[i * 2].toInt() and 0xff))).toShort()
            }
            var alignedReference: ShortArray? = null
            var referenceStart = -1L
            var referenceValid = false
            var appliedReferencePpm = 0.0
            var processedPcm = capturedPcm
            var nativeAecMetrics: NativePartitionedAec.Metrics? = null
            if (captureTimestampValid && playbackRunning.get() && playbackSampleRate == sampleRate) {
              val mapping = captureRenderMapper.mapCaptureTime(captureTimestamp.nanoTime, estimatedAcousticDelaySamples)
              if (mapping.valid) {
                referenceStart = mapping.renderFrame + renderSourceToHardwareOffset - frameCount
                if (referenceStart >= 0) {
                  val rawReference = ShortArray(frameCount)
                  referenceValid = nativeReferenceRing.copyAt(referenceStart, rawReference)
                  if (referenceValid) {
                    appliedReferencePpm = referenceDriftController.currentPpm()
                    alignedReference = FixedWindowPcm16Resampler.process(rawReference, frameCount, appliedReferencePpm)
                    // Runtime policy selects exactly one AEC path. Auto prefers the
                    // platform effect and falls back to native when unavailable.
                    val mode = nativeAecMode.get()
                    val runNativeAec = mode == "native" ||
                      (mode == "auto" && aec?.enabled != true)
                    if (runNativeAec) {
                      val residual = ShortArray(frameCount)
                      nativeAecMetrics = nativePartitionedAec.processInto(alignedReference!!, capturedPcm, residual, frameCount)
                      nativeAecLastMetrics = nativeAecMetrics
                      processedPcm = residual
                    }
                    if (delayEstimatorCadence.incrementAndGet() % 20L == 0L && frameCount >= 128) {
                      val estimate = AcousticDelayEstimator.estimate(alignedReference, capturedPcm, sampleRate, maxDelayMs = 40, minPeak = 0.30)
                      if (estimate.valid) {
                        val target = estimate.delaySamples.coerceIn(0, sampleRate * 40 / 1000)
                        estimatedAcousticDelaySamples += (target - estimatedAcousticDelaySamples).coerceIn(-32, 32)
                      }
                    }
                  } else { duplexMetrics.recordDrop(frameCount) }
                }
              }
            }
            if (!referenceValid || nativeAecMode.get() == "off" || (nativeAecMode.get() == "platform" && aec?.enabled != true)) nativeAecLastMetrics = null
            val alignedReferenceBase64 = alignedReference?.let { samples ->
              val referenceBytes = ByteArray(samples.size * 2)
              for (i in samples.indices) {
                referenceBytes[i * 2] = (samples[i].toInt() and 0xff).toByte()
                referenceBytes[i * 2 + 1] = ((samples[i].toInt() shr 8) and 0xff).toByte()
              }
              Base64.encodeToString(referenceBytes, Base64.NO_WRAP)
            }
            sendEvent("onAudioFrame", mapOf(
              "nativeReferenceAvailable" to referenceValid,
              "nativeReferenceStart" to referenceStart,
              "nativeReferenceData" to alignedReferenceBase64,
              "nativeReferenceAppliedPpm" to appliedReferencePpm,
              "data" to Base64.encodeToString(processedPcm.toPcm16LeBytes(), Base64.NO_WRAP),
              "rawCapturePreserved" to rawCaptureDiagnostics.get(),
              "rawCaptureData" to if (rawCaptureDiagnostics.get()) Base64.encodeToString(capturedPcm.toPcm16LeBytes(), Base64.NO_WRAP) else null,
              "rawCaptureStage" to if (aec?.enabled == true) "after_platform_effect_before_gaia_native_aec" else "before_gaia_native_aec_platform_effect_disabled",
              "platformAecMayHaveProcessedCapture" to (aec?.enabled == true),
              "rawCaptureIsHardwareUnprocessed" to false,
              "captureSource" to "VOICE_COMMUNICATION",
              "nativeAecApplied" to (nativeAecMetrics != null),
              "aecRuntimeMode" to nativeAecMode.get(),
              "aecEffectivePath" to if (nativeAecMetrics != null) "native_partitioned" else effectiveAecPath(),
              "nativeAecActive" to (nativeAecMetrics?.active == true),
              "nativeAecAdapting" to (nativeAecMetrics?.adapting == true),
              "nativeAecErleDb" to nativeAecMetrics?.erleDb,
              "nativeAecCoherence" to nativeAecMetrics?.coherence,
              "nativeAecDivergenceDetected" to (nativeAecMetrics?.divergenceDetected == true),
              "nativeAecFilterTaps" to (nativeAecMetrics?.filterTaps ?: 4096),
              "nativeAecProcessedBlocks" to (nativeAecMetrics?.processedBlocks ?: 0),
              "sampleRate" to sampleRate, "encoding" to "pcm_s16le",
              "sequence" to sequence, "sampleStart" to sampleStart,
              "frameCount" to frameCount,
              "monotonicNs" to System.nanoTime(),
              "captureHardwareTimestampValid" to captureTimestampValid,
              "captureHardwareFramePosition" to if (captureTimestampValid) captureTimestamp.framePosition else -1L,
              "captureHardwareTimeNs" to if (captureTimestampValid) captureTimestamp.nanoTime else -1L
            ))
          }
          else if (count < 0) { sendEvent("onAudioStatus", mapOf("state" to "capture_error", "code" to count)); break }
        }
      }
      mapOf("started" to true, "sampleRate" to sampleRate, "captureProfile" to profile,
        "captureSource" to if (profile == "unprocessed") "UNPROCESSED" else "VOICE_COMMUNICATION",
        "unprocessedAdvertisedByDevice" to unprocessedSupported,
        "rawCaptureGuarantee" to false,
        "aecMode" to nativeAecMode.get(), "aecEffectivePath" to effectiveAecPath(),
        "aecEnabled" to (aec?.enabled == true), "noiseSuppressorEnabled" to (ns?.enabled == true), "agcEnabled" to (agc?.enabled == true))
    }

    AsyncFunction("startPlayback") { sampleRate: Int ->
      require(sampleRate in 8000..48000) { "Unsupported playback sample rate" }
      if (playbackRunning.get()) return@AsyncFunction mapOf("started" to true, "alreadyRunning" to true)
      val min = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
      require(min > 0) { "AudioTrack configuration unsupported" }
      val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
      val format = AudioFormat.Builder().setSampleRate(sampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build()
      val track = AudioTrack.Builder().setAudioAttributes(attributes).setAudioFormat(format).setTransferMode(AudioTrack.MODE_STREAM).setBufferSizeInBytes(maxOf(min * 2, sampleRate / 5 * 2)).build()
      check(track.state == AudioTrack.STATE_INITIALIZED) { "AudioTrack initialization failed" }
      playback = track
      playbackSampleRate = sampleRate
      renderClockProbe.reset()
      playbackSamples.set(0)
      track.play()
      playbackRunning.set(true)
      mapOf("started" to true, "sampleRate" to sampleRate, "usage" to "voice_communication")
    }

    AsyncFunction("writePlaybackFrame") { data: String ->
      val track = playback
      check(playbackRunning.get() && track != null) { "Native playback is not running" }
      val bytes = Base64.decode(data, Base64.DEFAULT)
      require(bytes.isNotEmpty() && bytes.size % 2 == 0) { "Expected non-empty PCM16LE frame" }
      var offset = 0
      while (offset < bytes.size) {
        val written = track.write(bytes, offset, bytes.size - offset, AudioTrack.WRITE_BLOCKING)
        check(written > 0) { "AudioTrack write failed: $written" }
        offset += written
      }
      val sampleStart = playbackSamples.getAndAdd((bytes.size / 2).toLong())
      val referenceSamples = ShortArray(bytes.size / 2) { i ->
        (((bytes[i * 2 + 1].toInt() shl 8) or (bytes[i * 2].toInt() and 0xff))).toShort()
      }
      nativeReferenceRing.offer(referenceSamples)
      // This reports the AudioTrack hardware playback head clock alongside
      // the submitted source-frame range. The clocks must be correlated before
      // a reference buffer is treated as sample-aligned with microphone PCM.
      val renderTimestamp = AudioTimestamp()
      val renderTimestampValid = track.getTimestamp(renderTimestamp)
      if (renderTimestampValid) {
        captureRenderMapper.observeRender(renderTimestamp.framePosition, renderTimestamp.nanoTime, playbackSampleRate)
        renderSourceToHardwareOffset = sampleStart - renderTimestamp.framePosition
      }
      sendEvent("onRenderReferenceFrame", mapOf(
        "data" to Base64.encodeToString(bytes, Base64.NO_WRAP),
        "sampleRate" to playbackSampleRate, "encoding" to "pcm_s16le",
        "sequence" to sampleStart, "sampleStart" to sampleStart,
        "frameCount" to (bytes.size / 2), "monotonicNs" to System.nanoTime(),
        "renderHardwareTimestampValid" to renderTimestampValid,
        "renderHardwareFramePosition" to if (renderTimestampValid) renderTimestamp.framePosition else -1L,
        "renderHardwareTimeNs" to if (renderTimestampValid) renderTimestamp.nanoTime else -1L
      ))
      mapOf("writtenBytes" to bytes.size, "playbackSampleStart" to sampleStart,
        "playbackSampleEnd" to sampleStart + (bytes.size / 2).toLong(),
        "monotonicNs" to System.nanoTime())
    }

    AsyncFunction("stopPlayback") {
      playbackRunning.set(false)
      try { playback?.pause(); playback?.flush(); playback?.stop() } catch (_: Exception) {}
      playback?.release()
      playback = null
      playbackSampleRate = 0
      renderClockProbe.reset(); nativeReferenceRing.reset(); captureRenderMapper.reset(); estimatedAcousticDelaySamples = 0
      mapOf("stopped" to true)
    }

    AsyncFunction("stopCapture") {
      running.set(false)
      try { recorder?.stop() } catch (_: Exception) {}
      try { worker?.join(500) } catch (_: Exception) {}
      recorder?.release(); recorder = null
      captureSampleRate = 0
      captureClockProbe.reset()
      nativePartitionedAec.reset(); nativeAecLastMetrics = null
      aec?.release(); aec = null
      ns?.release(); ns = null
      agc?.release(); agc = null
      worker = null
      mapOf("stopped" to true)
    }

    OnDestroy {
      running.set(false); playbackRunning.set(false)
      try { recorder?.stop(); recorder?.release() } catch (_: Exception) {}
      try { playback?.stop(); playback?.release() } catch (_: Exception) {}
      recorder = null; playback = null
      captureSampleRate = 0; playbackSampleRate = 0
      aec?.release(); ns?.release(); agc?.release()
      aec = null; ns = null; agc = null
    }
  }
}
