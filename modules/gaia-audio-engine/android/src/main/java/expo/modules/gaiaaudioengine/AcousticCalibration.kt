package expo.modules.gaiaaudioengine

import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.sin

internal object AcousticCalibration {
  fun createLogSweep(durationMs: Int, sampleRate: Int, startHz: Double, endHz: Double): ShortArray {
    require(durationMs in 500..10000)
    require(sampleRate in 16000..48000)
    require(startHz >= 40.0 && endHz > startHz && endHz < sampleRate / 2.0)
    val count = durationMs * sampleRate / 1000
    val output = ShortArray(count)
    val logRatio = ln(endHz / startHz)
    val durationSeconds = durationMs / 1000.0
    val fadeSamples = minOf(sampleRate / 20, count / 10).coerceAtLeast(1)
    for (i in 0 until count) {
      val time = i.toDouble() / sampleRate
      val phase = 2.0 * PI * startHz * durationSeconds / logRatio * (exp(logRatio * time / durationSeconds) - 1.0)
      val fadeIn = (i.toDouble() / fadeSamples).coerceIn(0.0, 1.0)
      val fadeOut = ((count - 1 - i).toDouble() / fadeSamples).coerceIn(0.0, 1.0)
      output[i] = (sin(phase) * 0.25 * minOf(fadeIn, fadeOut) * Short.MAX_VALUE).toInt().toShort()
    }
    return output
  }
}
