/**
 * Buzzer Generator
 * Generates 1000Hz sync marker for stereo recordings
 */

class BuzzerGenerator {
  constructor(audioContext) {
    this.audioContext = audioContext;
    this.oscillator = null;
    this.gain = null;
    this.isPlaying = false;
  }

  async playBuzzer(frequency = 1000, duration = 0.4, volume = 0.3) {
    if (this.isPlaying || !this.audioContext) return;

    try {
      this.isPlaying = true;

      // Create oscillator and gain nodes
      this.oscillator = this.audioContext.createOscillator();
      this.gain = this.audioContext.createGain();

      // Configuration
      this.oscillator.type = 'sine';
      this.oscillator.frequency.value = frequency;
      
      this.gain.gain.setValueAtTime(volume, this.audioContext.currentTime);
      this.gain.gain.linearRampToValueAtTime(0, this.audioContext.currentTime + duration);

      // Connect nodes
      this.oscillator.connect(this.gain);
      this.gain.connect(this.audioContext.destination);

      // Play
      this.oscillator.start(this.audioContext.currentTime);
      this.oscillator.stop(this.audioContext.currentTime + duration);

      // Wait for buzzer to finish
      await new Promise(resolve => {
        setTimeout(() => {
          this.isPlaying = false;
          resolve();
        }, duration * 1000);
      });

    } catch (error) {
      console.error('Buzzer error:', error);
      this.isPlaying = false;
    }
  }

  stop() {
    if (this.oscillator) {
      try {
        this.oscillator.stop();
      } catch (e) {}
    }
    this.isPlaying = false;
  }
}
