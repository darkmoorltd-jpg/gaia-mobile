# GAIA Real-Time Conversational Intelligence Engine v8

## Delivered
- Added a conservative multilingual voice-command classifier for explicit stop and repeat requests.
- Added repeat-last-answer behavior without another model request.
- Added bounded conversational-history construction that starts on a user turn where possible, preserves original language/code-switching, and caps individual message size.
- Integrated both into the Agronomist voice loop.
- Existing answer generation still passes through `gaia-answer-intelligence-gateway` before the answer is displayed or spoken.
- Existing stop button still aborts generation, stops TTS, closes live STT and releases microphone capture.

## Deliberate limitations
This milestone improves turn management; it does not claim full-duplex hands-free barge-in. The current mobile loop still waits for the assistant's TTS to finish before opening the next microphone capture. True barge-in requires simultaneous capture/playback, echo cancellation or acoustic echo suppression, interruption VAD, and race-safe cancellation of STT/LLM/TTS. Do not label this as continuous always-listening.

The command phrase list is heuristic and must be tested with native speakers. Short stop/repeat phrases can be ambiguous in natural conversation; current matching is intentionally limited to short explicit commands.

## Verification still required
- TypeScript/Expo validation on the latest commit.
- Native Android/iOS tests for command recognition, repeat behavior and conversation history.
- Measure false-stop and false-repeat rates across English, Hausa, Yoruba, Igbo, Pidgin and code-switched speech.
- Full-duplex barge-in requires a separate audio architecture and acoustic echo cancellation.
