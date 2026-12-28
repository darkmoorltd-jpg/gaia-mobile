package expo.modules.gaiaaudioengine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Random

class AecTrialEvaluatorTest {
  private fun fixture(): Triple<ShortArray, ShortArray, ShortArray> {
    val random = Random(42L)
    val reference = ShortArray(8192) { (random.nextInt(16001) - 8000).toShort() }
    val before = ShortArray(reference.size)
    val after = ShortArray(reference.size)
    val delay = 120
    for (i in delay until reference.size) {
      val echo = reference[i - delay].toDouble()
      before[i] = (echo * 0.55 + random.nextInt(31) - 15).toInt().toShort()
      after[i] = (echo * 0.055 + random.nextInt(31) - 15).toInt().toShort()
    }
    return Triple(reference, before, after)
  }

  @Test
  fun estimatesKnownDelayAndReferenceCorrelatedAttenuation() {
    val (reference, before, after) = fixture()
    val result = AecTrialEvaluator.evaluate(reference, before, after, 16000, 100,
      farEndOnly = true, captureTimestampValid = true, renderTimestampValid = true,
      routeStable = true, clipped = false, droppedFrames = 0)
    assertTrue(result.validForErle)
    assertEquals(120, result.delaySamples)
    assertTrue(result.correlationPeak >= 0.55)
    assertNotNull(result.erleDb)
    assertEquals(20.0, result.erleDb!!, 1.0)
    assertNotNull(result.correlatedEchoAttenuationDb)
    assertEquals(20.0, result.correlatedEchoAttenuationDb!!, 1.0)
  }

  @Test
  fun refusesDoubleTalkAndMissingHardwareTimestamp() {
    val (reference, before, after) = fixture()
    val doubleTalk = AecTrialEvaluator.evaluate(reference, before, after, 16000, 100,
      false, true, true, true, false, 0)
    assertFalse(doubleTalk.validForErle)
    assertEquals("near_end_speech_or_double_talk_present", doubleTalk.reason)

    val missingTimestamp = AecTrialEvaluator.evaluate(reference, before, after, 16000, 100,
      true, false, true, true, false, 0)
    assertFalse(missingTimestamp.validForErle)
    assertEquals("hardware_timestamp_missing", missingTimestamp.reason)
  }

  @Test
  fun refusesDroppedFramesAndRouteChanges() {
    val (reference, before, after) = fixture()
    val dropped = AecTrialEvaluator.evaluate(reference, before, after, 16000, 100,
      true, true, true, true, false, 1)
    assertFalse(dropped.validForErle)
    assertEquals("audio_frames_dropped", dropped.reason)

    val routeChanged = AecTrialEvaluator.evaluate(reference, before, after, 16000, 100,
      true, true, true, false, false, 0)
    assertFalse(routeChanged.validForErle)
    assertEquals("audio_route_changed", routeChanged.reason)
  }
  @Test
  fun rejectsPeriodicStimulusWithAmbiguousCorrelationPeak() {
    val sampleRate = 16000
    val reference = ShortArray(4096) { i ->
      (kotlin.math.sin(2.0 * Math.PI * 1000.0 * i / sampleRate) * 9000).toInt().toShort()
    }
    val before = ShortArray(4096) { i ->
      if (i >= 80) (reference[i - 80] * 0.5).toInt().toShort() else 0
    }
    val after = ShortArray(4096) { i ->
      if (i >= 80) (reference[i - 80] * 0.05).toInt().toShort() else 0
    }
    val result = AecTrialEvaluator.evaluate(reference, before, after, sampleRate, 100,
      true, true, true, true, false, 0)
    assertFalse(result.validForErle)
    assertEquals("reference_alignment_peak_is_ambiguous", result.reason)
  }

}
