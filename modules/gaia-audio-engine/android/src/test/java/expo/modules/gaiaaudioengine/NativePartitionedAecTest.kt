package expo.modules.gaiaaudioengine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Random

class NativePartitionedAecTest {
  @Test
  fun reportsConfiguredExtendedResponseLengthAndProcessesAllBlocks() {
    val aec = NativePartitionedAec(blockSize = 128, partitionCount = 32)
    val random = Random(17L)
    val reference = ShortArray(1024) { (random.nextInt(20_001) - 10_000).toShort() }
    val microphone = ShortArray(1024) { i ->
      val delayed = if (i >= 48) reference[i - 48].toInt() else 0
      (delayed * 0.45).toInt().toShort()
    }
    val residual = ShortArray(1024)

    val metrics = aec.processInto(reference, microphone, residual)

    assertEquals(4096, metrics.filterTaps)
    assertEquals(8, metrics.processedBlocks)
    assertTrue(metrics.referenceRms > 0.0)
    assertEquals(1024, residual.size)
  }

  @Test
  fun silenceDoesNotClaimAnErleMeasurement() {
    val aec = NativePartitionedAec()
    val silence = ShortArray(1024)
    val residual = ShortArray(1024)

    val metrics = aec.processInto(silence, silence, residual)

    assertFalse(metrics.active)
    assertFalse(metrics.adapting)
    assertNull(metrics.erleDb)
    assertEquals(0.0, metrics.residualRms, 0.0)
  }

  @Test
  fun resetClearsAdaptiveStateAndMetrics() {
    val aec = NativePartitionedAec()
    val reference = ShortArray(1024) { if (it % 2 == 0) 6000 else -6000 }
    val microphone = ShortArray(1024) { reference[it] / 2 }
    val residual = ShortArray(1024)
    aec.processInto(reference, microphone, residual)

    aec.reset()
    val metrics = aec.metrics()

    assertFalse(metrics.active)
    assertFalse(metrics.adapting)
    assertNull(metrics.erleDb)
    assertEquals(4096, metrics.filterTaps)
    assertEquals(0, metrics.processedBlocks)
  }
  @Test
  fun rejectsPartialPartitionBlocks() {
    val aec = NativePartitionedAec()
    val samples = ShortArray(129)
    val output = ShortArray(129)
    try {
      aec.processInto(samples, samples, output)
      throw AssertionError("Expected incomplete MDF block to be rejected")
    } catch (_: IllegalArgumentException) {
      // A streaming MDF block must preserve fixed transform boundaries.
    }
  }

  @Test
  fun deterministicInputProducesIdenticalResidualAcrossInstances() {
    val random = Random(991L)
    val reference = ShortArray(4096) { (random.nextInt(16001) - 8000).toShort() }
    val microphone = ShortArray(4096) { i ->
      val echo = (if (i >= 96) reference[i - 96].toInt() * 0.6 else 0.0)
      (echo + (if (i % 3 == 0) 17 else -11)).toInt().toShort()
    }
    val first = ShortArray(4096)
    val second = ShortArray(4096)
    NativePartitionedAec().processInto(reference, microphone, first)
    NativePartitionedAec().processInto(reference, microphone, second)
    assertTrue(first.contentEquals(second))
  }

}
