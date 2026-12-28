# GAIA True Full-Duplex Conversation & Acoustic Echo Intelligence Engine v13

## Delivered in this milestone
- During eligible TTS playback, GAIA starts a concurrent authenticated live-STT monitor.
- A finalized spoken transcript can interrupt the current TTS utterance.
- On interruption, GAIA stops native/device speech, invalidates the current speaking turn, and queues the recognized farmer utterance as the next voice-loop input.
- Playback completion cancels the monitor and its native capture listener.
- A conservative transcript-vs-current-utterance similarity check suppresses obvious playback-echo transcripts.
- Existing interrupt setting controls this behavior.
- Existing live STT language support is retained: English, Hausa, Yoruba, French and Kiswahili. Automatic language detection, Igbo and Pidgin continue to use the existing recorded-turn path and do not get this live barge-in monitor.

## Runtime behavior
1. GAIA begins native/device TTS.
2. GAIA establishes the voice-processed capture path first, then starts TTS so iOS voice processing can be configured before the render engine starts. A second authenticated live-STT session captures concurrently while TTS is playing.
3. When STT emits a finalized utterance, GAIA compares it with the current spoken response.
4. A non-matching transcript stops playback and is queued for the next conversation turn.
5. When playback ends normally, GAIA cancels the monitor and returns to listening.

## Reliability boundaries
- The app still does not capture continuously while the model is generating its answer. Barge-in is currently monitored during TTS playback, not during the thinking/generation phase.
- The echo filter is a conservative text similarity heuristic, not an acoustic classifier. It can miss a user repeating the assistant or fail to suppress partial echo.
- Android AEC behavior depends on the device audio HAL and route. iOS voice processing depends on the active AVAudioSession route and native engine behavior.
- No physical-device AEC/ERLE, false-interruption, missed-speech, or latency benchmark has been run.
- Concurrent native capture and playback, native build success, language-specific accuracy, and route changes remain to be validated on physical iOS and Android devices.
- This is an initial barge-in implementation, not a verified production-grade full-duplex claim.

## Required acceptance tests
- Play a long response and interrupt it naturally in each supported live-STT language.
- Verify TTS stops promptly and the interruption is handled exactly once.
- Play assistant audio without user speech and measure false barge-ins.
- Test speakerphone, earpiece, wired headset and Bluetooth routes.
- Test noisy farm environments and weak network conditions.
- Test playback completion, session stop, app backgrounding, audio route changes and repeated rapid interruptions.
- Record p50/p95 interruption latency, false-positive rate, missed-speech rate, and acoustic echo return loss enhancement.

## Changed code
- `app/voice.tsx`: concurrent live-STT monitor during TTS, echo-text heuristic, playback cancellation and queued interruption handling.
