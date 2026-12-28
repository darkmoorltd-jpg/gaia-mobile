package expo.modules.gaiaaudioengine

import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Bounded clock-drift controller. The target is clamped and slew-limited so a
 * single bad timestamp cannot cause an audible pitch/rate jump.
 */
internal class ReferenceDriftController(
  private val maxAbsPpm: Double = 1_000.0,
  private val maxStepPpm: Double = 5.0
) {
  private var appliedPpm = 0.0
  private var validSamples = 0

  @Synchronized
  fun update(measuredPpm: Double?): Double {
    if (measuredPpm == null || !measuredPpm.isFinite() || abs(measuredPpm) > 5_000.0) {
      validSamples = 0
      return appliedPpm
    }
    validSamples++
    if (validSamples < 3) return appliedPpm
    val target = measuredPpm.coerceIn(-maxAbsPpm, maxAbsPpm)
    val delta = (target - appliedPpm).coerceIn(-maxStepPpm, maxStepPpm)
    appliedPpm += delta
    return appliedPpm
  }

  @Synchronized fun currentPpm(): Double = appliedPpm
  @Synchronized fun isLocked(): Boolean = validSamples >= 3
  @Synchronized fun reset() { appliedPpm = 0.0; validSamples = 0 }
}

/**
 * Stateful linear-interpolation PCM16 mono resampler. ppm > 0 produces a
 * slightly higher output sample count. Call only on a worker thread; never
 * allocate or run this from an audio callback.
 */
internal class AdaptivePcm16Resampler {
  private var phase = 0.0
  private var previous: Short? = null
  private var lastPpm = 0.0

  @Synchronized
  fun process(input: ShortArray, requestedPpm: Double): ShortArray {
    if (input.isEmpty()) return ShortArray(0)
    val safePpm = if (requestedPpm.isFinite()) requestedPpm.coerceIn(-1_000.0, 1_000.0) else lastPpm
    // Additional local slew guard protects callers that bypass the controller.
    lastPpm += (safePpm - lastPpm).coerceIn(-5.0, 5.0)
    val ratio = 1.0 + lastPpm / 1_000_000.0
    val source = ShortArray(input.size + if (previous == null) 0 else 1)
    val offset = if (previous != null) 1 else 0
    if (offset == 1) source[0] = previous!!
    input.copyInto(source, offset)
    val step = 1.0 / ratio
    val out = ArrayList<Short>((input.size * ratio).toInt() + 4)
    var cursor = phase
    while (cursor + 1.0 < source.size) {
      val i = cursor.toInt()
      val fraction = cursor - i
      val value = source[i].toDouble() * (1.0 - fraction) +
        source[i + 1].toDouble() * fraction
      out.add(value.toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
      cursor += step
    }
    // Retain one sample for interpolation across the next chunk.
    val consumed = (source.size - 1).coerceAtLeast(0)
    phase = (cursor - consumed).coerceIn(0.0, 1.0)
    previous = source.last()
    return ShortArray(out.size) { out[it] }
  }

  @Synchronized fun reset() { phase = 0.0; previous = null; lastPpm = 0.0 }
}

/**
 * Bounded normalized cross-correlation delay estimator for offline/worker
 * diagnostics. It is deliberately not invoked from capture/playback callbacks.
 * A low correlation peak is reported as invalid rather than guessed.
 */
internal object AcousticDelayEstimator {
  data class Estimate(val valid: Boolean, val delaySamples: Int, val delayMs: Double, val peak: Double)

  fun estimate(reference: ShortArray, captured: ShortArray, sampleRate: Int,
               maxDelayMs: Int = 250, minPeak: Double = 0.20): Estimate {
    if (sampleRate <= 0 || reference.size < 128 || captured.size < 128) {
      return Estimate(false, 0, 0.0, 0.0)
    }
    val n = minOf(reference.size, captured.size, 2_048)
    val maxLag = (sampleRate.toLong() * maxDelayMs / 1_000L).toInt().coerceAtMost(2_048)
    val ref = reference.takeLast(n).map { it.toDouble() }
    val cap = captured.takeLast(n).map { it.toDouble() }
    val refEnergy = sqrt(ref.sumOf { it * it }).coerceAtLeast(1.0)
    var bestLag = 0
    var best = 0.0
    for (lag in 0..minOf(maxLag, n - 64)) {
      var dot = 0.0
      var capEnergy = 0.0
      var localRefEnergy = 0.0
      val count = n - lag
      for (i in 0 until count) {
        val a = ref[i]
        val b = cap[i + lag]
        dot += a * b
        localRefEnergy += a * a
        capEnergy += b * b
      }
      val score = abs(dot) / (sqrt(localRefEnergy * capEnergy) + 1.0)
      if (score > best) { best = score; bestLag = lag }
    }
    val valid = best >= minPeak && refEnergy > 1_000.0
    return Estimate(valid, if (valid) bestLag else 0,
      if (valid) bestLag * 1_000.0 / sampleRate else 0.0, best)
  }
}
