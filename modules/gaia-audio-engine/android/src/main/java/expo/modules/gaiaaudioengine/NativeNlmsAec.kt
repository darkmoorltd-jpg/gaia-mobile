package expo.modules.gaiaaudioengine

import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Single-channel time-domain NLMS acoustic echo canceller.
 *
 * Inputs MUST be sample-aligned render-reference and microphone PCM16 windows
 * at the same sample rate. This class does not estimate delay or repair clock
 * drift. Those are responsibilities of the duplex reference pipeline.
 *
 * The implementation is worker-thread only. It owns fixed-size state and
 * writes into caller-owned output memory; processInto() performs no allocation.
 */
internal class NativeNlmsAec(
  private val filterTaps: Int = 256,
  private val adaptationStep: Double = 0.12,
  private val leakage: Double = 0.99999,
  private val minimumReferenceRms: Double = 80.0,
  private val doubleTalkCoherenceThreshold: Double = 0.10
) {
  data class Metrics(
    val active: Boolean,
    val adapting: Boolean,
    val referenceRms: Double,
    val microphoneRms: Double,
    val residualRms: Double,
    val erleDb: Double?,
    val coherence: Double,
    val filterTaps: Int,
    val divergenceDetected: Boolean
  )

  private val coefficients = DoubleArray(filterTaps)
  private val history = DoubleArray(filterTaps)
  private var historyIndex = 0
  private var consecutiveDivergence = 0
  private var lastMetrics = Metrics(false, false, 0.0, 0.0, 0.0, null, 0.0, filterTaps, false)

  init {
    require(filterTaps in 32..2048) { "filterTaps must be between 32 and 2048" }
    require(adaptationStep in 0.01..0.5) { "adaptationStep must be between 0.01 and 0.5" }
    require(leakage in 0.99..1.0) { "leakage must be between 0.99 and 1.0" }
    require(doubleTalkCoherenceThreshold in 0.01..0.8)
  }

  /**
   * Cancels the estimated loudspeaker echo from microphonePcm.
   * All arrays must have equal length. The output is clipped PCM16 residual.
   */
  @Synchronized
  fun processInto(
    referencePcm: ShortArray,
    microphonePcm: ShortArray,
    outputResidual: ShortArray,
    length: Int = microphonePcm.size
  ): Metrics {
    require(length >= 0 && length <= referencePcm.size &&
      length <= microphonePcm.size && length <= outputResidual.size)

    if (length == 0) {
      lastMetrics = Metrics(false, false, 0.0, 0.0, 0.0, null, 0.0, filterTaps, false)
      return lastMetrics
    }

    var refEnergy = 0.0
    var micEnergy = 0.0
    var crossEnergy = 0.0
    for (i in 0 until length) {
      val r = referencePcm[i].toDouble()
      val m = microphonePcm[i].toDouble()
      refEnergy += r * r
      micEnergy += m * m
      crossEnergy += r * m
    }

    val referenceRms = sqrt(refEnergy / length)
    val microphoneRms = sqrt(micEnergy / length)
    val coherence = if (refEnergy > 1.0 && micEnergy > 1.0)
      abs(crossEnergy) / sqrt(refEnergy * micEnergy) else 0.0

    val farEndActive = referenceRms >= minimumReferenceRms
    // A conservative block-level double-talk gate: low linear coherence means
    // microphone energy is not sufficiently explained by the render reference.
    // In that case cancellation continues but coefficient adaptation freezes.
    val adapting = farEndActive && coherence >= doubleTalkCoherenceThreshold

    var residualEnergy = 0.0
    var estimateEnergy = 0.0
    for (i in 0 until length) {
      val x = referencePcm[i].toDouble()
      history[historyIndex] = x

      var estimate = 0.0
      var norm = 1.0e-6
      var cursor = historyIndex
      for (tap in 0 until filterTaps) {
        val sample = history[cursor]
        estimate += coefficients[tap] * sample
        norm += sample * sample
        cursor--
        if (cursor < 0) cursor = filterTaps - 1
      }

      val microphone = microphonePcm[i].toDouble()
      val error = microphone - estimate
      val bounded = error.toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
      outputResidual[i] = bounded.toShort()

      residualEnergy += error * error
      estimateEnergy += estimate * estimate

      if (adapting) {
        val gain = adaptationStep * error / norm
        cursor = historyIndex
        for (tap in 0 until filterTaps) {
          coefficients[tap] = coefficients[tap] * leakage + gain * history[cursor]
          cursor--
          if (cursor < 0) cursor = filterTaps - 1
        }
      }

      historyIndex++
      if (historyIndex == filterTaps) historyIndex = 0
    }

    val residualRms = sqrt(residualEnergy / length)
    val erle = if (farEndActive && residualRms > 1.0 && microphoneRms > 1.0)
      10.0 * kotlin.math.log10(micEnergy / residualEnergy) else null

    // Detect sustained numerical divergence and fail safe by resetting the
    // adaptive filter rather than allowing unstable coefficients to persist.
    val divergence = residualEnergy > micEnergy * 25.0 && estimateEnergy > micEnergy * 16.0
    consecutiveDivergence = if (divergence) consecutiveDivergence + 1 else 0
    val resetTriggered = consecutiveDivergence >= 3
    if (resetTriggered) {
      resetFilter()
      consecutiveDivergence = 0
    }

    lastMetrics = Metrics(
      active = farEndActive,
      adapting = adapting,
      referenceRms = referenceRms,
      microphoneRms = microphoneRms,
      residualRms = residualRms,
      erleDb = erle,
      coherence = coherence,
      filterTaps = filterTaps,
      divergenceDetected = resetTriggered
    )
    return lastMetrics
  }

  @Synchronized
  fun metrics(): Metrics = lastMetrics

  @Synchronized
  fun reset() {
    resetFilter()
    lastMetrics = Metrics(false, false, 0.0, 0.0, 0.0, null, 0.0, filterTaps, false)
  }

  private fun resetFilter() {
    coefficients.fill(0.0)
    history.fill(0.0)
    historyIndex = 0
  }
}
