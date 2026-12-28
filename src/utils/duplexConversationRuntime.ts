/**
 * Race-safe turn coordinator for GAIA's voice conversation.
 *
 * This controller governs lifecycle and cancellation ordering. It does not
 * perform acoustic echo cancellation or claim hands-free barge-in.
 */
export type DuplexPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted';

export interface DuplexSnapshot {
  phase: DuplexPhase;
  sessionId: number;
  turnId: number;
}

export class DuplexConversationController {
  private phase: DuplexPhase = 'idle';
  private sessionId = 0;
  private turnId = 0;

  startSession(): DuplexSnapshot {
    this.sessionId += 1;
    this.turnId += 1;
    this.phase = 'listening';
    return this.snapshot();
  }

  beginListening(): DuplexSnapshot {
    if (this.phase !== 'idle') this.phase = 'listening';
    this.turnId += 1;
    return this.snapshot();
  }

  beginThinking(): DuplexSnapshot {
    if (this.phase === 'idle' || this.phase === 'interrupted') return this.snapshot();
    this.phase = 'thinking';
    return this.snapshot();
  }

  beginSpeaking(): number {
    if (this.phase === 'idle') return this.turnId;
    this.phase = 'speaking';
    return this.turnId;
  }

  finishSpeaking(turnId: number): boolean {
    if (turnId !== this.turnId || this.phase !== 'speaking') return false;
    this.phase = 'listening';
    return true;
  }

  /** Stops the current speech turn; stale completion callbacks cannot overwrite the new phase. */
  interruptSpeaking(): boolean {
    if (this.phase !== 'speaking') return false;
    this.turnId += 1;
    this.phase = 'interrupted';
    return true;
  }

  isCurrent(sessionId: number, turnId: number): boolean {
    return sessionId === this.sessionId && turnId === this.turnId && this.phase !== 'idle';
  }

  endSession(): DuplexSnapshot {
    this.turnId += 1;
    this.phase = 'idle';
    return this.snapshot();
  }

  snapshot(): DuplexSnapshot {
    return { phase: this.phase, sessionId: this.sessionId, turnId: this.turnId };
  }
}
