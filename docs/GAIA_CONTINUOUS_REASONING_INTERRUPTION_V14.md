# GAIA Continuous Listening During AI Reasoning & Predictive Interruption Engine v14

## Scope
v14 extends voice barge-in from TTS playback into the answer-generation interval. While GAIA is obtaining and governing an answer, the voice loop opens an authenticated live-STT capture turn. A finalized farmer utterance takes priority over the pending answer.

## Runtime sequence
1. GAIA receives and persists the farmer's initial utterance.
2. GAIA starts answer generation and, when interruption is enabled and the selected language supports live STT, starts a concurrent live capture/STT turn.
3. A finalized transcript wins the race: the current AbortController is aborted, the transcript is stored in the pending barge-in slot, and the loop immediately processes it as the next user turn.
4. If generation finishes first, GAIA cancels the monitor before entering the v13 playback monitor path.
5. If the monitor ends without a usable transcript, generation remains authoritative.
6. Stale or aborted turns are not appended as assistant messages or spoken.

## Cancellation and governance
- The signal is passed to the /knowledge/ask fetch and existing streaming draft request.
- Abort checks occur before and after the fail-closed answer-intelligence gateway call.
- The Supabase Edge Function invocation itself does not expose an AbortSignal in this implementation. A request already inside that gateway may complete server-side; the client rejects its result as stale after the local turn is aborted.
- The current gateway remains fail-closed. v14 does not bypass evidence or safety review.

## Constraints
- Live reasoning interruption is available only for the existing live-STT language set: English, Hausa, Yoruba, French, and Kiswahili. Automatic language mode, Igbo, and Nigerian Pidgin retain recorded-turn fallback and do not receive this concurrent live monitor.
- This is concurrent one-utterance monitoring, not continuous unbounded microphone streaming. The existing recordLiveTurn timeout is 30 seconds.
- “Predictive” means preparing interruption capture during generation, not predicting words or intent before speech is recognized.
- Acoustic false positives, missed speech, end-to-end latency, battery use, and device-specific audio routing still require physical-device evaluation.

## Validation required
- Run TypeScript/Expo checks and native builds on iOS and Android.
- Test interruption during knowledge retrieval, streamed generation, and gateway evaluation.
- Verify cancellation does not persist or speak stale answers.
- Measure interruption-to-capture and interruption-to-response latency on representative low-end Android and iOS devices.
- Test English, Hausa, Yoruba, French, and Kiswahili with native speakers; separately validate recorded fallback for Igbo and Nigerian Pidgin.
