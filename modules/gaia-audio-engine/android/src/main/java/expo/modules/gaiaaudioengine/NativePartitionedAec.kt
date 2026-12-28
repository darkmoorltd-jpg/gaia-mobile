package expo.modules.gaiaaudioengine

import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.sqrt

/**
 * Uniformly partitioned frequency-domain adaptive echo canceller (MDF-style).
 *
 * Block size 128, FFT size 256, 32 partitions => 4096-sample / 256 ms
 * nominal linear echo model at 16 kHz. The render reference and microphone
 * must be sample-rate matched and aligned before entering this class.
 *
 * Work is performed on the capture worker, never an audio callback. Fixed
 * scratch buffers are reused. To bound CPU, eight partitions are adapted per
 * block in a rotating schedule; all partitions still contribute to filtering.
 */
internal class NativePartitionedAec(
  private val blockSize: Int = 128,
  private val partitionCount: Int = 32,
  private val adaptationStep: Double = 0.18,
  private val leakage: Double = 0.999995,
  private val minimumReferenceRms: Double = 80.0,
  private val doubleTalkThreshold: Double = 0.18,
  private val partitionsUpdatedPerBlock: Int = 8
) {
  private val fftSize = blockSize * 2
  private val spectrumSize = fftSize * 2
  private val filterLength = blockSize * partitionCount
  private val xHistory = DoubleArray(partitionCount * spectrumSize)
  private val hReal = DoubleArray(partitionCount * fftSize)
  private val hImag = DoubleArray(partitionCount * fftSize)
  private val previousReference = DoubleArray(blockSize)
  private val referenceTimeline = DoubleArray(2048)
  private val maxDelaySamples = 640
  private var totalReferenceSamples = 0L
  private var doubleTalkHangoverBlocks = 0
  private val xTime = DoubleArray(spectrumSize)
  private val xReal = DoubleArray(fftSize)
  private val xImag = DoubleArray(fftSize)
  private val yReal = DoubleArray(fftSize)
  private val yImag = DoubleArray(fftSize)
  private val eTime = DoubleArray(spectrumSize)
  private val eReal = DoubleArray(fftSize)
  private val eImag = DoubleArray(fftSize)
  private val gradReal = DoubleArray(fftSize)
  private val gradImag = DoubleArray(fftSize)
  private val power = DoubleArray(fftSize)
  private var historyHead = -1
  private var adaptationCursor = 0
  private var smoothedCoherence = 0.0
  private var consecutiveDivergence = 0
  private var last = Metrics(false, false, 0.0, 0.0, 0.0, null, 0.0, filterLength, false, 0)

  data class Metrics(
    val active: Boolean,
    val adapting: Boolean,
    val referenceRms: Double,
    val microphoneRms: Double,
    val residualRms: Double,
    val erleDb: Double?,
    val coherence: Double,
    val filterTaps: Int,
    val divergenceDetected: Boolean,
    val processedBlocks: Int
  )

  init {
    require(blockSize == 128 || blockSize == 256)
    require(partitionCount in 8..64)
    require(adaptationStep in 0.01..0.5)
    require(leakage in 0.99..1.0)
    require(partitionsUpdatedPerBlock in 1..partitionCount)
  }

  @Synchronized
  fun processInto(reference: ShortArray, microphone: ShortArray, output: ShortArray, length: Int = microphone.size): Metrics {
    require(length >= 0 && length <= reference.size && length <= microphone.size && length <= output.size)
    require(length % blockSize == 0) { "Streaming MDF input must contain complete 128/256-sample blocks" }
    if (length == 0) return last

    var refEnergyTotal = 0.0
    var micEnergyTotal = 0.0
    var residualEnergyTotal = 0.0
    var coherenceWeighted = 0.0
    var processedBlocks = 0
    var adaptingAny = false
    var divergenceAny = false
    var offset = 0

    while (offset < length) {
      val count = minOf(blockSize, length - offset)
      xTime.fill(0.0)
      for (i in 0 until blockSize) xTime[i] = previousReference[i]
      var refEnergy = 0.0
      var micEnergy = 0.0
      var cross = 0.0
      for (i in 0 until count) {
        val x = reference[offset + i].toDouble()
        val m = microphone[offset + i].toDouble()
        xTime[blockSize + i] = x
        refEnergy += x * x
        micEnergy += m * m
        cross += x * m
      }
      val refRms = sqrt(refEnergy / count)
      val micRms = sqrt(micEnergy / count)
      for (i in 0 until count) referenceTimeline[((totalReferenceSamples + i) % referenceTimeline.size).toInt()] = reference[offset + i].toDouble()
      val coherence = estimateLagAwareCoherence(microphone, offset, count, micEnergy)
      totalReferenceSamples += count
      smoothedCoherence = smoothedCoherence * 0.75 + coherence * 0.25
      val farEndActive = refRms >= minimumReferenceRms

      fftReal(xTime, xReal, xImag)
      historyHead = (historyHead + 1) % partitionCount
      val historyOffset = historyHead * spectrumSize
      for (k in 0 until fftSize) {
        xHistory[historyOffset + k] = xReal[k]
        xHistory[historyOffset + fftSize + k] = xImag[k]
      }

      yReal.fill(0.0); yImag.fill(0.0)
      for (p in 0 until partitionCount) {
        var slot = historyHead - p
        if (slot < 0) slot += partitionCount
        val xo = slot * spectrumSize
        val ho = p * fftSize
        for (k in 0 until fftSize) {
          val xr = xHistory[xo + k]
          val xi = xHistory[xo + fftSize + k]
          val hr = hReal[ho + k]
          val hi = hImag[ho + k]
          yReal[k] += xr * hr - xi * hi
          yImag[k] += xr * hi + xi * hr
        }
      }
      inverseFft(yReal, yImag)
      var residualEnergy = 0.0
      var estimateEnergy = 0.0
      for (i in 0 until count) {
        val estimate = yReal[blockSize + i]
        val mic = microphone[offset + i].toDouble()
        val error = mic - estimate
        output[offset + i] = error.toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
        residualEnergy += error * error
        estimateEnergy += estimate * estimate
      }
      for (i in 0 until blockSize) previousReference[i] = if (i < count) reference[offset + i].toDouble() else 0.0

      // Conservative adaptation gate. A low reference/mic correlation freezes
      // adaptation during likely near-end speech; filtering remains active.
      if (smoothedCoherence < doubleTalkThreshold) doubleTalkHangoverBlocks = 4
      else if (doubleTalkHangoverBlocks > 0) doubleTalkHangoverBlocks--
      val adapting = farEndActive && smoothedCoherence >= doubleTalkThreshold && doubleTalkHangoverBlocks == 0
      if (adapting) {
        // Per-bin power normalization across all reference partitions.
        for (k in 0 until fftSize) {
          var sum = 1.0e5
          for (p in 0 until partitionCount) {
            val xo = p * spectrumSize
            val xr = xHistory[xo + k]
            val xi = xHistory[xo + fftSize + k]
            sum += xr * xr + xi * xi
          }
          power[k] = sum
        }

        eTime.fill(0.0)
        for (i in 0 until count) eTime[blockSize + i] = output[offset + i].toDouble()
        fftReal(eTime, eReal, eImag)

        for (updateIndex in 0 until partitionsUpdatedPerBlock) {
          val p = (adaptationCursor + updateIndex) % partitionCount
          var slot = historyHead - p
          if (slot < 0) slot += partitionCount
          val xo = slot * spectrumSize
          for (k in 0 until fftSize) {
            val xr = xHistory[xo + k]
            val xi = xHistory[xo + fftSize + k]
            val er = eReal[k]
            val ei = eImag[k]
            val denom = power[k]
            gradReal[k] = (xr * er + xi * ei) / denom
            gradImag[k] = (xr * ei - xi * er) / denom
          }
          inverseFft(gradReal, gradImag)
          // MDF constraint: retain only the causal first half of each partition.
          for (i in blockSize until fftSize) {
            gradReal[i] = 0.0
            gradImag[i] = 0.0
          }
          fftInPlace(gradReal, gradImag)
          val ho = p * fftSize
          for (k in 0 until fftSize) {
            hReal[ho + k] = hReal[ho + k] * leakage + adaptationStep * gradReal[k]
            hImag[ho + k] = hImag[ho + k] * leakage + adaptationStep * gradImag[k]
          }
        }
        adaptationCursor = (adaptationCursor + partitionsUpdatedPerBlock) % partitionCount
      }

      val diverged = residualEnergy > micEnergy * 25.0 && estimateEnergy > micEnergy * 16.0
      consecutiveDivergence = if (diverged) consecutiveDivergence + 1 else 0
      if (consecutiveDivergence >= 3) {
        clearFilter()
        consecutiveDivergence = 0
        divergenceAny = true
      }

      refEnergyTotal += refEnergy
      micEnergyTotal += micEnergy
      residualEnergyTotal += residualEnergy
      coherenceWeighted += coherence * count
      adaptingAny = adaptingAny || adapting
      processedBlocks++
      offset += count
    }

    val refRms = sqrt(refEnergyTotal / length)
    val micRms = sqrt(micEnergyTotal / length)
    val residualRms = sqrt(residualEnergyTotal / length)
    val erle = if (adaptingAny && coherenceWeighted / length >= doubleTalkThreshold && residualEnergyTotal > 1.0 && micEnergyTotal > 1.0)
      10.0 * log10(micEnergyTotal / residualEnergyTotal) else null
    last = Metrics(
      active = refRms >= minimumReferenceRms,
      adapting = adaptingAny,
      referenceRms = refRms,
      microphoneRms = micRms,
      residualRms = residualRms,
      erleDb = erle,
      coherence = coherenceWeighted / length,
      filterTaps = filterLength,
      divergenceDetected = divergenceAny,
      processedBlocks = processedBlocks
    )
    return last
  }

  @Synchronized fun metrics(): Metrics = last

  @Synchronized fun reset() {
    xHistory.fill(0.0); hReal.fill(0.0); hImag.fill(0.0); previousReference.fill(0.0); referenceTimeline.fill(0.0)
    historyHead = -1; adaptationCursor = 0; smoothedCoherence = 0.0; totalReferenceSamples = 0L; doubleTalkHangoverBlocks = 0
    consecutiveDivergence = 0
    last = Metrics(false, false, 0.0, 0.0, 0.0, null, 0.0, filterLength, false, 0)
  }


  /**
   * Lag-aware normalized correlation detector. It searches the recent render
   * history up to 40 ms so ordinary acoustic propagation delay does not look
   * like double-talk. Sampling every second frame bounds detector cost.
   */
  private fun estimateLagAwareCoherence(microphone: ShortArray, offset: Int, count: Int, micEnergy: Double): Double {
    if (micEnergy <= 1.0 || totalReferenceSamples < count) return 0.0
    val availableLag = minOf(maxDelaySamples.toLong(), totalReferenceSamples).toInt()
    var best = 0.0
    var lag = 0
    while (lag <= availableLag) {
      var cross = 0.0
      var refEnergy = 0.0
      var sampledMicEnergy = 0.0
      var i = 0
      while (i < count) {
        val absolute = totalReferenceSamples + i - lag
        if (absolute >= 0L) {
          val ref = referenceTimeline[(absolute % referenceTimeline.size).toInt()]
          val mic = microphone[offset + i].toDouble()
          cross += ref * mic
          refEnergy += ref * ref
          sampledMicEnergy += mic * mic
        }
        i += 2
      }
      if (refEnergy > 1.0 && sampledMicEnergy > 1.0) {
        val value = abs(cross) / sqrt(refEnergy * sampledMicEnergy)
        if (value > best) best = value
      }
      lag += 2
    }
    return best.coerceIn(0.0, 1.0)
  }

  private fun clearFilter() {
    xHistory.fill(0.0); hReal.fill(0.0); hImag.fill(0.0); previousReference.fill(0.0)
    historyHead = -1; adaptationCursor = 0
  }

  private fun fftReal(time: DoubleArray, real: DoubleArray, imag: DoubleArray) {
    for (i in 0 until fftSize) { real[i] = time[i]; imag[i] = 0.0 }
    fftInPlace(real, imag)
  }

  private fun inverseFft(real: DoubleArray, imag: DoubleArray) {
    for (i in 0 until fftSize) imag[i] = -imag[i]
    fftInPlace(real, imag)
    val scale = 1.0 / fftSize
    for (i in 0 until fftSize) { real[i] *= scale; imag[i] = -imag[i] * scale }
  }

  /** In-place radix-2 complex FFT, forward sign convention exp(-j*2*pi*k/N). */
  private fun fftInPlace(real: DoubleArray, imag: DoubleArray) {
    var j = 0
    for (i in 1 until fftSize) {
      var bit = fftSize shr 1
      while ((j and bit) != 0) { j = j xor bit; bit = bit shr 1 }
      j = j xor bit
      if (i < j) {
        val tr = real[i]; real[i] = real[j]; real[j] = tr
        val ti = imag[i]; imag[i] = imag[j]; imag[j] = ti
      }
    }
    var size = 2
    while (size <= fftSize) {
      val angle = -2.0 * Math.PI / size
      val wStepR = kotlin.math.cos(angle)
      val wStepI = kotlin.math.sin(angle)
      var start = 0
      while (start < fftSize) {
        var wr = 1.0; var wi = 0.0
        val half = size shr 1
        for (k in 0 until half) {
          val even = start + k
          val odd = even + half
          val tr = wr * real[odd] - wi * imag[odd]
          val ti = wr * imag[odd] + wi * real[odd]
          real[odd] = real[even] - tr
          imag[odd] = imag[even] - ti
          real[even] += tr
          imag[even] += ti
          val nextWr = wr * wStepR - wi * wStepI
          wi = wr * wStepI + wi * wStepR
          wr = nextWr
        }
        start += size
      }
      size = size shl 1
    }
  }
}
