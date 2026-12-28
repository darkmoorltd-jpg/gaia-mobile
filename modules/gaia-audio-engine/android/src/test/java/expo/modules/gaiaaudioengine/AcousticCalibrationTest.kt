package expo.modules.gaiaaudioengine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class AcousticCalibrationTest {
  @Test
  fun logarithmicSweepHasExpectedLengthAndBoundedPeak() {
    val samples = AcousticCalibration.createLogSweep(1000, 16000, 80.0, 7000.0)
    assertEquals(16000, samples.size)
    assertTrue(samples.maxOf { abs(it.toInt()) } <= 8192)
    assertTrue(samples.any { it != 0.toShort() })
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsNyquistBoundary() {
    AcousticCalibration.createLogSweep(1000, 16000, 80.0, 8000.0)
  }
}
