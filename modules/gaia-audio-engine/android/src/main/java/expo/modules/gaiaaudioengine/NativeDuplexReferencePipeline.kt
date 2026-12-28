package expo.modules.gaiaaudioengine

import kotlin.math.abs
import kotlin.math.sqrt

/** Fixed-capacity SPSC PCM16 ring. One playback producer and one capture consumer. */
internal class Pcm16SpscRing(capacityFrames: Int) {
  private val data: ShortArray
  private val capacity: Long
  @Volatile private var writeSequence = 0L
  @Volatile private var readSequence = 0L
  @Volatile private var overrunCount = 0L
  @Volatile private var underrunCount = 0L

  init { require(capacityFrames >= 256); data = ShortArray(capacityFrames); capacity = capacityFrames.toLong() }

  /** Appends without locks or allocations. Overflow drops the oldest unread frames. */
  fun offer(source: ShortArray, offset: Int = 0, length: Int = source.size - offset): Boolean {
    require(offset >= 0 && length >= 0 && offset + length <= source.size)
    if (length == 0) return true
    val w = writeSequence
    val end = w + length
    val minimumRead = end - capacity
    val overflowed = minimumRead > readSequence
    if (overflowed) overrunCount++
    for (i in 0 until length) data[((w + i) % capacity).toInt()] = source[offset + i]
    writeSequence = end
    return !overflowed
  }

  /** Copies a retained absolute frame window. Invalid windows are zero-filled. */
  fun copyAt(sequence: Long, destination: ShortArray, length: Int = destination.size): Boolean {
    require(length >= 0 && length <= destination.size)
    val end = writeSequence
    val oldest = maxOf(0L, end - capacity)
    if (sequence < oldest || sequence + length > end) {
      destination.fill(0, 0, length)
      if (sequence + length > end) underrunCount++
      return false
    }
    for (i in 0 until length) destination[i] = data[((sequence + i) % capacity).toInt()]
    // Detect producer wrap during the copy before publishing a valid window.
    if (sequence < maxOf(0L, writeSequence - capacity)) {
      destination.fill(0, 0, length)
      underrunCount++
      return false
    }
    readSequence = maxOf(readSequence, sequence + length)
    return true
  }

  fun snapshot(): Snapshot {
    val w = writeSequence; val r = readSequence
    return Snapshot(w, r, (w - maxOf(r, w - capacity)).coerceAtLeast(0L), overrunCount, underrunCount)
  }
  fun reset() { readSequence = writeSequence; overrunCount = 0L; underrunCount = 0L }
  data class Snapshot(val writeSequence: Long, val readSequence: Long, val retainedFrames: Long, val overruns: Long, val underruns: Long)
}

/**
 * Maps capture monotonic timestamps into the render hardware-frame domain.
 * Clock mapping and acoustic propagation delay are deliberately separate.
 */
internal class CaptureRenderPositionMapper(private val maxPlausibleDriftPpm: Double = 2_000.0) {
  data class Mapping(val valid: Boolean, val renderFrame: Long, val driftPpm: Double)
  private var anchorTimeNs = -1L
  private var anchorRenderFrame = -1L
  private var renderRate = 0
  private var priorTimeNs = -1L
  private var priorFrame = -1L
  private var smoothedPpm = 0.0
  private var validPairs = 0

  @Synchronized fun observeRender(frame: Long, timeNs: Long, sampleRate: Int) {
    if (frame < 0 || timeNs <= 0 || sampleRate !in 8_000..48_000) return
    if (priorTimeNs > 0) {
      val dt = timeNs - priorTimeNs; val df = frame - priorFrame
      if (dt <= 0 || df <= 0) { reset(); return }
      val ppm = ((df.toDouble() * 1e9 / dt) / sampleRate - 1.0) * 1e6
      if (!ppm.isFinite() || abs(ppm) > maxPlausibleDriftPpm) {
        validPairs = 0; priorTimeNs = timeNs; priorFrame = frame; return
      }
      smoothedPpm = if (validPairs == 0) ppm else smoothedPpm * 0.85 + ppm * 0.15
      validPairs++
    }
    priorTimeNs = timeNs; priorFrame = frame
    anchorTimeNs = timeNs; anchorRenderFrame = frame; renderRate = sampleRate
  }

  @Synchronized fun mapCaptureTime(captureTimeNs: Long, acousticDelaySamples: Int = 0): Mapping {
    if (anchorTimeNs <= 0 || anchorRenderFrame < 0 || renderRate <= 0 ||
      captureTimeNs <= 0 || validPairs < 2) return Mapping(false, -1L, smoothedPpm)
    val elapsedNs = captureTimeNs - anchorTimeNs
    if (elapsedNs < -2_000_000_000L || elapsedNs > 2_000_000_000L)
      return Mapping(false, -1L, smoothedPpm)
    val mapped = anchorRenderFrame + (elapsedNs.toDouble() * renderRate / 1e9).toLong() - acousticDelaySamples
    return Mapping(mapped >= 0, mapped, smoothedPpm)
  }
  @Synchronized fun reset() {
    anchorTimeNs = -1L; anchorRenderFrame = -1L; renderRate = 0
    priorTimeNs = -1L; priorFrame = -1L; smoothedPpm = 0.0; validPairs = 0
  }
}

/** Signal telemetry only. ERLE is valid only when residual is from a real canceller. */
internal class DuplexSignalMetrics {
  data class Snapshot(val erleDb: Double?, val referenceRms: Double, val captureRms: Double,
                      val residualRms: Double, val droppedReferenceFrames: Long)
  @Volatile private var dropped = 0L
  fun recordDrop(frames: Int) { if (frames > 0) dropped += frames }
  fun droppedFrames(): Long = dropped
  fun measure(reference: ShortArray, capture: ShortArray, residual: ShortArray): Snapshot {
    val n = minOf(reference.size, capture.size, residual.size)
    if (n == 0) return Snapshot(null, 0.0, 0.0, 0.0, dropped)
    fun rms(a: ShortArray): Double {
      var e = 0.0
      for (i in 0 until n) { val v = a[i].toDouble(); e += v * v }
      return sqrt(e / n)
    }
    val rr = rms(reference); val cr = rms(capture); val er = rms(residual)
    val erle = if (rr > 1.0 && er > 1.0) 20.0 * kotlin.math.log10(cr / er) else null
    return Snapshot(erle, rr, cr, er, dropped)
  }
}
/** Fixed-size window SRC: produces exactly outputFrames with bounded clock correction. */
internal object FixedWindowPcm16Resampler {
  fun process(input: ShortArray, outputFrames: Int, correctionPpm: Double): ShortArray {
    require(outputFrames >= 0)
    if (outputFrames == 0) return ShortArray(0)
    if (input.isEmpty()) return ShortArray(outputFrames)
    val ppm = if (correctionPpm.isFinite()) correctionPpm.coerceIn(-1_000.0, 1_000.0) else 0.0
    val ratio = 1.0 + ppm / 1_000_000.0
    val output = ShortArray(outputFrames)
    val center = (input.size - 1).toDouble() / 2.0
    val outputCenter = (outputFrames - 1).toDouble() / 2.0
    for (i in 0 until outputFrames) {
      val sourcePosition = (i - outputCenter) / ratio + center
      val bounded = sourcePosition.coerceIn(0.0, (input.size - 1).toDouble())
      val left = bounded.toInt()
      val right = minOf(left + 1, input.lastIndex)
      val fraction = bounded - left
      val value = input[left] * (1.0 - fraction) + input[right] * fraction
      output[i] = value.toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
    }
    return output
  }
}
