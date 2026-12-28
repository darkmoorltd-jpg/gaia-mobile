package expo.modules.gaiaaudioengine

import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Offline evaluator for a single far-end-only recording.
 * It estimates the reference-correlated component before and after the native
 * canceller at the same microphone-time offset. It refuses to produce ERLE
 * unless timing, route, clipping, drop and test-condition gates are satisfied.
 */
internal object AecTrialEvaluator {
  data class Result(
    val validForErle: Boolean,
    val reason: String,
    val sampleRate: Int,
    val alignedSamples: Int,
    val delaySamples: Int,
    val delayMs: Double,
    val correlationPeak: Double,
    val peakToSidelobeDb: Double,
    val rawEchoGain: Double?,
    val residualEchoGain: Double?,
    val erleDb: Double?,
    val correlatedEchoAttenuationDb: Double?,
    val rawRms: Double,
    val residualRms: Double,
    val rawEchoExplainedPower: Double?,
    val residualEchoExplainedPower: Double?
  )

  fun evaluate(
    reference: ShortArray,
    microphoneBeforeAec: ShortArray,
    microphoneAfterAec: ShortArray,
    sampleRate: Int,
    maxDelayMs: Int,
    farEndOnly: Boolean,
    captureTimestampValid: Boolean,
    renderTimestampValid: Boolean,
    routeStable: Boolean,
    clipped: Boolean,
    droppedFrames: Long
  ): Result {
    fun invalid(reason: String) = Result(false, reason, sampleRate, 0, 0, 0.0, 0.0, 0.0,
      null, null, null, null, 0.0, 0.0, null, null)

    if (sampleRate !in 8_000..48_000) return invalid("unsupported_sample_rate")
    if (maxDelayMs !in 1..250) return invalid("invalid_max_delay")
    if (reference.size < 512 || microphoneBeforeAec.size < 512 ||
      microphoneAfterAec.size != microphoneBeforeAec.size) return invalid("insufficient_or_mismatched_pcm")
    if (!farEndOnly) return invalid("near_end_speech_or_double_talk_present")
    if (!captureTimestampValid || !renderTimestampValid) return invalid("hardware_timestamp_missing")
    if (!routeStable) return invalid("audio_route_changed")
    if (clipped) return invalid("clipping_detected")
    if (droppedFrames > 0L) return invalid("audio_frames_dropped")

    // Bound CPU and memory on long recordings while retaining a useful lag search.
    val n = minOf(reference.size, microphoneBeforeAec.size, 8_192)
    val maxLag = minOf(sampleRate * maxDelayMs / 1_000, n - 256, 4_000)
    if (maxLag < 1) return invalid("insufficient_alignment_window")

    var bestLag = 0
    var bestScore = 0.0
    var secondScore = 0.0
    for (lag in 0..maxLag) {
      val count = n - lag
      var dot = 0.0
      var refEnergy = 0.0
      var micEnergy = 0.0
      var i = 0
      while (i < count) {
        val r = reference[i].toDouble()
        val m = microphoneBeforeAec[i + lag].toDouble()
        dot += r * m
        refEnergy += r * r
        micEnergy += m * m
        i++
      }
      val score = abs(dot) / (sqrt(refEnergy * micEnergy) + 1.0)
      if (score > bestScore) {
        secondScore = bestScore
        bestScore = score
        bestLag = lag
      } else if (kotlin.math.abs(lag - bestLag) > 2 && score > secondScore) {
        secondScore = score
      }
    }
    val peakToSidelobeDb = if (secondScore > 1e-9) 20.0 * kotlin.math.log10(bestScore / secondScore) else 99.0
    if (bestScore < 0.55) return invalid("reference_alignment_confidence_too_low")
    if (peakToSidelobeDb < 3.0) return invalid("reference_alignment_peak_is_ambiguous")

    val count = n - bestLag
    var refEnergy = 0.0
    var rawDot = 0.0
    var residualDot = 0.0
    var rawEnergy = 0.0
    var residualEnergy = 0.0
    for (i in 0 until count) {
      val r = reference[i].toDouble()
      val raw = microphoneBeforeAec[i + bestLag].toDouble()
      val residual = microphoneAfterAec[i + bestLag].toDouble()
      refEnergy += r * r
      rawDot += r * raw
      residualDot += r * residual
      rawEnergy += raw * raw
      residualEnergy += residual * residual
    }
    if (refEnergy < 1_000_000.0 || rawEnergy < 1_000_000.0) return invalid("signal_energy_below_measurement_floor")

    val rawGain = rawDot / refEnergy
    val residualGain = residualDot / refEnergy
    if (abs(rawGain) < 1e-4) return invalid("no_measurable_reference_correlated_echo")
    val rawExplained = (rawDot * rawDot / refEnergy) / rawEnergy
    val residualExplained = (residualDot * residualDot / refEnergy) / residualEnergy.coerceAtLeast(1.0)
    // ERLE uses paired pre/post microphone energy under the far-end-only gate.
    // Scalar reference coupling is reported separately as a diagnostic; it is not ERLE.
    val erle = if (residualEnergy > 1.0) 10.0 * kotlin.math.log10(rawEnergy / residualEnergy) else null
    val correlatedAttenuation = if (abs(residualGain) >= 1e-5)
      20.0 * kotlin.math.log10(abs(rawGain) / abs(residualGain)) else null
    return Result(
      validForErle = erle != null && bestScore >= 0.55,
      reason = if (erle != null) "valid_far_end_only_energy_ratio_with_reference_alignment" else "residual_below_numeric_floor",
      sampleRate = sampleRate,
      alignedSamples = count,
      delaySamples = bestLag,
      delayMs = bestLag * 1_000.0 / sampleRate,
      correlationPeak = bestScore,
      peakToSidelobeDb = peakToSidelobeDb,
      rawEchoGain = rawGain,
      residualEchoGain = residualGain,
      erleDb = erle,
      correlatedEchoAttenuationDb = correlatedAttenuation,
      rawRms = sqrt(rawEnergy / count),
      residualRms = sqrt(residualEnergy / count),
      rawEchoExplainedPower = rawExplained,
      residualEchoExplainedPower = residualExplained
    )
  }
}
