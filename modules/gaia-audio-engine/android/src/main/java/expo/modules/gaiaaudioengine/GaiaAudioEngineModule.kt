package expo.modules.gaiaaudioengine

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.media.audiofx.AutomaticGainControl
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

class GaiaAudioEngineModule : Module() {
  private val running = AtomicBoolean(false)
  private var recorder: AudioRecord? = null
  private var worker: Thread? = null
  private var aec: AcousticEchoCanceler? = null
  private var ns: NoiseSuppressor? = null
  private var agc: AutomaticGainControl? = null

  override fun definition() = ModuleDefinition {
    Name("GaiaAudioEngine")
    Events("onAudioFrame", "onAudioStatus")

    AsyncFunction("getCapabilities") {
      mapOf(
        "platform" to "android",
        "nativeCapture" to true,
        "voiceCommunicationSource" to true,
        "aecApiAvailable" to AcousticEchoCanceler.isAvailable(),
        "noiseSuppressorAvailable" to NoiseSuppressor.isAvailable(),
        "automaticGainControlAvailable" to AutomaticGainControl.isAvailable()
      )
    }

    AsyncFunction("startCapture") { sampleRate: Int ->
      if (running.get()) return@AsyncFunction mapOf("started" to true, "alreadyRunning" to true)
      require(sampleRate in 8000..48000) { "Unsupported sample rate" }
      val min = AudioRecord.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      require(min > 0) { "AudioRecord configuration unsupported" }
      val bufferSize = maxOf(min * 2, sampleRate / 5 * 2)
      val source = if (Build.VERSION.SDK_INT >= 11) MediaRecorder.AudioSource.VOICE_COMMUNICATION else MediaRecorder.AudioSource.MIC
      val audioRecord = AudioRecord(source, sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, bufferSize)
      check(audioRecord.state == AudioRecord.STATE_INITIALIZED) { "AudioRecord initialization failed" }
      recorder = audioRecord
      aec = if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(audioRecord.audioSessionId)?.also { it.enabled = true } else null
      ns = if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(audioRecord.audioSessionId)?.also { it.enabled = true } else null
      agc = if (AutomaticGainControl.isAvailable()) AutomaticGainControl.create(audioRecord.audioSessionId)?.also { it.enabled = true } else null
      audioRecord.startRecording()
      running.set(true)
      worker = thread(name = "GaiaAudioCapture") {
        val bytes = ByteArray(2048)
        while (running.get()) {
          val count = try { audioRecord.read(bytes, 0, bytes.size) } catch (_: Exception) { -1 }
          if (count > 0 && running.get()) {
            val frame = Base64.encodeToString(bytes.copyOf(count), Base64.NO_WRAP)
            sendEvent("onAudioFrame", mapOf("data" to frame, "sampleRate" to sampleRate, "encoding" to "pcm_s16le"))
          } else if (count < 0) {
            sendEvent("onAudioStatus", mapOf("state" to "capture_error", "code" to count))
            break
          }
        }
      }
      mapOf(
        "started" to true,
        "sampleRate" to sampleRate,
        "aecEnabled" to (aec?.enabled == true),
        "noiseSuppressorEnabled" to (ns?.enabled == true),
        "agcEnabled" to (agc?.enabled == true)
      )
    }

    AsyncFunction("stopCapture") {
      running.set(false)
      try { recorder?.stop() } catch (_: Exception) {}
      try { worker?.join(500) } catch (_: Exception) {}
      recorder?.release()
      recorder = null
      aec?.release(); aec = null
      ns?.release(); ns = null
      agc?.release(); agc = null
      worker = null
      mapOf("stopped" to true)
    }

    OnDestroy {
      running.set(false)
      try { recorder?.stop() } catch (_: Exception) {}
      try { recorder?.release() } catch (_: Exception) {}
      recorder = null
      aec?.release(); ns?.release(); agc?.release()
      aec = null; ns = null; agc = null
    }
  }
}
