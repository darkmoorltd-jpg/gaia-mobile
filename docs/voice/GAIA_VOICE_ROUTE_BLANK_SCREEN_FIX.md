# GAIA Voice Agronomist — Route and Native Bridge Regression Tests

Run `npm run test:voice-route` from the repository root.

The tests verify:
- The Voice route exists and every direct local import resolves.
- The Home Agronomist tile targets the tab-group Voice route.
- The Voice tab is registered and the root Stack mounts the tabs group.
- A missing custom native audio module does not throw while importing the Voice route's audio dependency.
- The screen has a visible render-error boundary and retry action.

These are repository-level static regression checks. They do not replace an iOS/Android build, simulator/device launch, microphone permission test, live STT/TTS test, or a physical-device navigation test.
