/**
 * Session Manager
 * Manages automated recording sessions
 */

class SessionManager {
  constructor() {
    this.isRunning = false;
    this.isPaused = false;
    this.sessionData = {
      startTime: null,
      recordingsCount: 0,
      targetCount: 0
    };
  }

  startSession(targetCount) {
    this.isRunning = true;
    this.isPaused = false;
    this.sessionData = {
      startTime: new Date(),
      recordingsCount: 0,
      targetCount: targetCount
    };
  }

  pause() {
    this.isPaused = true;
  }

  resume() {
    this.isPaused = false;
  }

  stop() {
    this.isRunning = false;
    this.isPaused = false;
  }

  incrementCount() {
    this.sessionData.recordingsCount++;
  }

  getSessionStats() {
    return {
      ...this.sessionData,
      elapsed: new Date() - this.sessionData.startTime,
      progress: (this.sessionData.recordingsCount / this.sessionData.targetCount) * 100
    };
  }
}
