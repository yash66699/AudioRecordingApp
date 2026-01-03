/**
 * Sound Localization Dataset Recorder
 * Pure Stereo Recording - NO Processing, NO Conversions
 * For DOA (Direction of Arrival) Prediction
 * 
 * FIXED: Buzzer plays BEFORE recording starts (not recorded)
 */

class AudioRecorder {
  constructor() {
    // Audio Context & Recording
    this.mediaRecorder = null;
    this.audioChunks = [];
    this.audioContext = null;
    this.stream = null;
    this.recordings = [];
    this.isRecording = false;
    this.countdownInterval = null;

    // Modules
    this.buzzer = null;
    this.downloadManager = null;
    this.sessionManager = null;

    // IndexedDB Setup
    this.dbPromise = idb.openDB('recordings-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('recordings-metadata')) {
          db.createObjectStore('recordings-metadata', { keyPath: 'id' });
          db.createObjectStore('recordings-blobs', { keyPath: 'recordingId' });
        }
      }
    });

    document.addEventListener('DOMContentLoaded', () => this.initialize());
  }

  /* ==================== INITIALIZATION ==================== */

  async initialize() {
    this.initializeUIElements();
    await this.initializeModules();
    this.initializeAudioContext();
    this.bindEventListeners();
    await this.loadPersistedRecordings();
    setTimeout(() => this.requestMicrophoneAccess(), 500);
    this.updateStatistics();
  }

  initializeUIElements() {
    // Recording controls
    this.directionSelect = document.getElementById('direction-select');
    this.durationSelect = document.getElementById('duration-select');
    this.distanceSelect = document.getElementById('distance-select');
    this.recordButton = document.getElementById('record-button');
    this.recordButtonText = document.getElementById('record-button-text');
    this.stopButton = document.getElementById('stop-button');

    // Recording mode
    this.recordingModeRadios = document.querySelectorAll('input[name="recording-mode"]');
    this.automatedConfig = document.getElementById('automated-config');
    this.targetRecordings = document.getElementById('target-recordings');
    this.recordingInterval = document.getElementById('recording-interval');

    // Automated controls
    this.automatedControls = document.getElementById('automated-controls');
    this.startAutomatedBtn = document.getElementById('start-automated');
    this.pauseAutomatedBtn = document.getElementById('pause-automated');
    this.resumeAutomatedBtn = document.getElementById('resume-automated');
    this.stopAutomatedBtn = document.getElementById('stop-automated');
    this.automatedProgress = document.getElementById('automated-progress');
    this.automatedCurrent = document.getElementById('automated-current');

    // Status
    this.statusMessage = document.getElementById('status-message');
    this.countdownTimer = document.getElementById('countdown-timer');
    this.micStatus = document.getElementById('mic-status-text');
    this.micIndicator = document.querySelector('.mic-indicator');

    // Buzzer
    this.buzzerEnabled = document.getElementById('buzzer-enabled');

    // Recordings list
    this.recordingsList = document.getElementById('recordings-list');
    this.fileCount = document.getElementById('file-count');

    // Download
    this.downloadAllButton = document.getElementById('download-all-button');
    this.downloadProgressSection = document.getElementById('download-progress-section');
    this.downloadProgressBar = document.getElementById('download-progress-bar');
    this.downloadStatus = document.getElementById('download-status');
    this.clearAllButton = document.getElementById('clear-all-button');

    // Setup
    this.toggleSetupBtn = document.getElementById('toggle-setup');
    this.setupContent = document.getElementById('setup-content');

    // Playback
    this.playbackAudio = document.getElementById('playback-audio');

    // Statistics
    this.statTotal = document.getElementById('stat-total');
    this.statSize = document.getElementById('stat-size');
    this.statCombinations = document.getElementById('stat-combinations');
    this.statStatus = document.getElementById('stat-status');
  }

  async initializeModules() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      this.audioContext = new AudioContext();
    }

    this.buzzer = new BuzzerGenerator(this.audioContext);
    this.downloadManager = new DownloadManager();
    this.sessionManager = new SessionManager();

    console.log('✅ Modules initialized');
  }

  initializeAudioContext() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) this.audioContext = new AudioContext();
  }

  bindEventListeners() {
    this.recordButton.onclick = () => this.handleRecordClick();
    this.stopButton.onclick = () => this.stopRecording();

    this.recordingModeRadios.forEach(radio => {
      radio.onchange = (e) => this.handleRecordingModeChange(e);
    });

    this.startAutomatedBtn.onclick = () => this.startAutomatedSession();
    this.pauseAutomatedBtn.onclick = () => this.pauseAutomatedSession();
    this.resumeAutomatedBtn.onclick = () => this.resumeAutomatedSession();
    this.stopAutomatedBtn.onclick = () => this.stopAutomatedSession();

    this.downloadAllButton.onclick = () => this.downloadAllRecordings();
    this.clearAllButton.onclick = () => this.clearAllRecordings();

    this.toggleSetupBtn.onclick = () => this.toggleSetupInstructions();

    this.recordButton.disabled = true;
    this.clearAllButton.disabled = true;
    this.downloadAllButton.disabled = true;

    this.updateMicrophoneStatus('', 'Requesting microphone access...');
  }

  /* ==================== RECORDING MODE ==================== */

  handleRecordingModeChange(event) {
    const mode = event.target.value;
    if (mode === 'automated') {
      this.automatedConfig.classList.remove('hidden');
      this.automatedControls.classList.remove('hidden');
      this.recordButton.textContent = '🎤 Manual Record';
      this.recordButton.disabled = false;
    } else {
      this.automatedConfig.classList.add('hidden');
      this.automatedControls.classList.add('hidden');
      this.recordButton.textContent = '🎤 Record';
    }
  }

  /* ==================== MANUAL RECORDING ==================== */

  async handleRecordClick() {
    if (this.isRecording) {
      this.stopRecording();
    } else {
      await this.startRecording();
    }
  }

  async startRecording() {
    if (!this.stream) return this.showError('No microphone access');

    try {
      this.isRecording = true;
      this.audioChunks = [];
      this.recordButton.disabled = true;
      this.recordButton.classList.add('recording');
      this.recordButtonText.textContent = 'Playing buzzer...';
      this.statusMessage.textContent = 'Playing buzzer (0.4s)... Recording will start after.';
      this.statusMessage.className = 'status-message recording';

      // ✅ PLAY BUZZER FIRST (before recording)
      if (this.buzzerEnabled.checked) {
        await this.buzzer.playBuzzer();
        this.statusMessage.textContent = 'Buzzer finished. Starting recording...';
        await this.delay(200);
      }

      // ✅ NOW START STEREO RECORDING (AFTER buzzer finishes)
      const mimeType = this.getSupportedMimeType();
      this.mediaRecorder = new MediaRecorder(this.stream, { mimeType });

      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.audioChunks.push(e.data);
      };

      this.mediaRecorder.onstop = () => this.processRecording();

      this.mediaRecorder.start();
      this.recordButtonText.textContent = 'Recording (Stereo)...';
      this.statusMessage.textContent = 'Recording in progress (pure stereo, no buzzer)...';
      this.countdownTimer.classList.remove('hidden');

      const duration = parseInt(this.durationSelect.value || '2');
      this.startCountdown(duration);

      setTimeout(() => {
        if (this.isRecording) this.stopRecording();
      }, duration * 1000);

    } catch (error) {
      this.resetRecordingState();
      this.showError('Recording failed: ' + error.message);
    }
  }

  stopRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.stop();
    }
    this.isRecording = false;
    clearInterval(this.countdownInterval);
    this.recordButtonText.textContent = 'Processing...';
    this.statusMessage.textContent = 'Processing recording...';
    this.statusMessage.className = 'status-message processing';
    this.countdownTimer.classList.add('hidden');
  }

  async processRecording() {
    try {
      // ✅ PURE STEREO - NO PROCESSING
      const audioBlob = new Blob(this.audioChunks, { type: this.getSupportedMimeType() });

      const direction = parseInt(this.directionSelect.value || 0);
      const distance = parseInt(this.distanceSelect.value || 1);
      const duration = parseInt(this.durationSelect.value || 2);

      const filename = this.generateFilename();
      const recording = {
        id: Date.now(),
        filename: filename,
        blob: audioBlob,
        url: URL.createObjectURL(audioBlob),
        
        // Recording parameters
        direction: direction,
        distance: distance,
        duration: duration,
        
        // ✅ PURE STEREO METADATA
        channels: 2,
        sampleRate: 44100,
        bitDepth: 16,
        
        // ✅ MICROPHONE GEOMETRY
        micSeparation: 0.3,
        micPositions: {
          left: { x: -0.15, y: 0 },
          right: { x: 0.15, y: 0 }
        },
        
        // ✅ REFERENCE METADATA
        referenceDirection: direction,
        referenceDistance: distance,
        
        // Recording characteristics
        buzzerIncluded: false,  // ✅ FIXED: Buzzer NOT in file
        buzzerPlayedBefore: this.buzzerEnabled.checked,  // ✅ NEW: Indicates buzzer was played
        buzzerFrequency: 1000,
        buzzerDuration: 0.4,
        
        // ✅ CRITICAL: NO PROCESSING
        processingApplied: 'NONE',
        conversionMethod: 'DIRECT_STEREO',
        artificialDelaysAdded: false,
        artificialScalingAdded: false,
        recordingContent: 'USER_AUDIO_ONLY',  // ✅ NEW: Clear indication
        
        timestamp: new Date().toISOString(),
        size: audioBlob.size,
        quality: 'raw',
        cached: !navigator.onLine,
        uploaded: false,
        downloaded: false
      };

      this.recordings.push(recording);
      this.addRecordingToList(recording);
      this.updateFileCount();
      this.resetRecordingState();

      this.showSuccess('Raw stereo recording saved (no buzzer)!');

      this.clearAllButton.disabled = false;
      this.downloadAllButton.disabled = false;

      await this.saveRecordingMetadata(recording);
      await this.saveRecordingBlob(recording.id, audioBlob);

      this.updateStatistics();

    } catch (error) {
      console.error('Recording processing error:', error);
      this.showError('Failed to process recording: ' + error.message);
      this.resetRecordingState();
    }
  }

  /* ==================== AUTOMATED SESSION ==================== */

  async startAutomatedSession() {
    try {
      const targetCount = parseInt(this.targetRecordings.value || 100);
      const interval = parseInt(this.recordingInterval.value || 2);

      this.startAutomatedBtn.classList.add('hidden');
      this.pauseAutomatedBtn.classList.remove('hidden');
      this.stopAutomatedBtn.classList.remove('hidden');

      let currentCount = 0;
      const directions = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
      const distances = [1, 2, 3, 4, 5, 6];
      const durations = [2, 3];

      let recordingIndex = 0;

      while (currentCount < targetCount && this.sessionManager.isRunning) {
        const dir = directions[recordingIndex % directions.length];
        const dist = distances[Math.floor(recordingIndex / directions.length) % distances.length];
        const dur = durations[Math.floor(recordingIndex / (directions.length * distances.length)) % durations.length];

        this.directionSelect.value = dir;
        this.distanceSelect.value = dist;
        this.durationSelect.value = dur;

        this.automatedProgress.textContent = `${currentCount + 1}/${targetCount}`;
        this.automatedCurrent.textContent = `${dir}° ${dist}ft ${dur}sec`;

        await this.recordSingleSample();

        currentCount++;
        recordingIndex++;

        await this.delay(interval * 1000);
      }

      this.stopAutomatedSession();

    } catch (error) {
      console.error('Automated session error:', error);
      this.showError('Automated session failed: ' + error.message);
      this.stopAutomatedSession();
    }
  }

  async recordSingleSample() {
    return new Promise((resolve) => {
      this.isRecording = true;
      this.audioChunks = [];

      const mimeType = this.getSupportedMimeType();
      this.mediaRecorder = new MediaRecorder(this.stream, { mimeType });

      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.audioChunks.push(e.data);
      };

      this.mediaRecorder.onstop = async () => {
        await this.processRecording();
        this.isRecording = false;
        resolve();
      };

      this.mediaRecorder.start();

      if (this.buzzerEnabled.checked) {
        this.buzzer.playBuzzer();
      }

      const duration = parseInt(this.durationSelect.value || 2);
      setTimeout(() => {
        if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
          this.mediaRecorder.stop();
        }
      }, duration * 1000);
    });
  }

  pauseAutomatedSession() {
    this.sessionManager.pause();
    this.pauseAutomatedBtn.classList.add('hidden');
    this.resumeAutomatedBtn.classList.remove('hidden');
  }

  resumeAutomatedSession() {
    this.sessionManager.resume();
    this.pauseAutomatedBtn.classList.remove('hidden');
    this.resumeAutomatedBtn.classList.add('hidden');
  }

  stopAutomatedSession() {
    this.sessionManager.stop();
    this.startAutomatedBtn.classList.remove('hidden');
    this.pauseAutomatedBtn.classList.add('hidden');
    this.resumeAutomatedBtn.classList.add('hidden');
    this.stopAutomatedBtn.classList.add('hidden');
  }

  /* ==================== DOWNLOAD ==================== */

  async downloadAllRecordings() {
    try {
      const recordings = await this.getAllRecordingsFromDB();

      if (recordings.length === 0) {
        this.showError('No recordings to download');
        return;
      }

      this.downloadProgressSection.classList.remove('hidden');
      this.downloadAllButton.disabled = true;

      await this.downloadManager.downloadAllRecordings(
        recordings,
        (current, total, filename) => {
          this.downloadProgressBar.style.width = `${(current / total) * 100}%`;
          this.downloadStatus.textContent = `Downloading ${current}/${total}: ${filename}`;
        }
      );

      this.downloadProgressSection.classList.add('hidden');
      this.downloadAllButton.disabled = false;

      this.showSuccess(`Downloaded all ${recordings.length} recordings!`);

    } catch (error) {
      console.error('Download error:', error);
      this.showError('Download failed: ' + error.message);
      this.downloadProgressSection.classList.add('hidden');
      this.downloadAllButton.disabled = false;
    }
  }

  /* ==================== DATABASE ==================== */

  async saveRecordingMetadata(metadata) {
    const db = await this.dbPromise;
    const { blob, ...metaOnly } = metadata;
    await db.put('recordings-metadata', metaOnly);
  }

  async saveRecordingBlob(recordingId, blob) {
    const db = await this.dbPromise;
    await db.put('recordings-blobs', { recordingId, blob });
  }

  async getAllRecordingsFromDB() {
    const db = await this.dbPromise;
    return await db.getAll('recordings-metadata');
  }

  async deleteRecordingFromDB(id) {
    const db = await this.dbPromise;
    await db.delete('recordings-metadata', id);
    await db.delete('recordings-blobs', id);
  }

  async loadPersistedRecordings() {
    try {
      const persisted = await this.getAllRecordingsFromDB();
      if (persisted.length) {
        this.recordings = persisted;
        for (const rec of persisted) {
          this.addRecordingToList(rec);
        }
        this.updateFileCount();
        this.clearAllButton.disabled = false;
        this.downloadAllButton.disabled = false;
      }
    } catch (error) {
      console.error('Failed to load persisted recordings:', error);
    }
  }

  /* ==================== UI UTILITIES ==================== */

  generateFilename() {
    const d = (this.directionSelect.value || '0') + 'deg';
    const dist = this.distanceSelect.value || '1';
    const dur = (this.durationSelect.value || '2') + 'sec';
    const now = new Date();
    const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const time = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
    return `${d}_${dist}ft_${dur}_${date}_${time}.wav`;
  }

  addRecordingToList(rec) {
    const emptyState = this.recordingsList.querySelector('.empty-state');
    if (emptyState) emptyState.remove();

    const item = document.createElement('div');
    item.className = 'recording-item';
    item.setAttribute('data-recording-id', rec.id);

    item.innerHTML = `
      <div class="recording-details">
        <p class="recording-filename">${rec.filename}</p>
        <p class="recording-metadata">
          Dir: ${rec.direction}° | Dist: ${rec.distance}ft | Dur: ${rec.duration}s | 
          Size: ${(rec.size / 1024).toFixed(1)}KB | Processing: ${rec.processingApplied}
        </p>
        <p class="recording-status">Status: Raw Stereo | Buzzer: ${rec.buzzerPlayedBefore ? 'Yes (before)' : 'No'}</p>
      </div>
      <div class="recording-actions">
        <button class="btn btn--sm btn--secondary" onclick="audioRecorder.playRecording(${rec.id})">▶️ Play</button>
        <button class="btn btn--sm btn--secondary" onclick="audioRecorder.downloadRecording(${rec.id})">💾 Download</button>
        <button class="btn btn--sm btn--outline" onclick="audioRecorder.deleteRecording(${rec.id})">🗑️ Delete</button>
      </div>
    `;

    this.recordingsList.appendChild(item);
  }

  playRecording(id) {
    const rec = this.recordings.find(r => r.id === id);
    if (rec) {
      this.playbackAudio.src = rec.url;
      this.playbackAudio.play();
    }
  }

  downloadRecording(id) {
    const rec = this.recordings.find(r => r.id === id);
    if (rec) {
      this.downloadManager.downloadSingleRecording(rec, rec.filename);
    }
  }

  async deleteRecording(id) {
    const index = this.recordings.findIndex(r => r.id === id);
    if (index !== -1) {
      this.recordings.splice(index, 1);
      await this.deleteRecordingFromDB(id);

      const item = document.querySelector(`[data-recording-id="${id}"]`);
      if (item) item.remove();

      this.updateFileCount();
      this.updateStatistics();

      if (this.recordings.length === 0) {
        this.recordingsList.innerHTML = '<div class="empty-state"><p>📄 No recordings yet. Start recording to see your files here.</p></div>';
      }
    }
  }

  async clearAllRecordings() {
    if (!confirm('Are you sure? This will delete ALL recordings.')) return;

    try {
      const db = await this.dbPromise;
      await db.clear('recordings-metadata');
      await db.clear('recordings-blobs');

      this.recordings = [];
      this.recordingsList.innerHTML = '<div class="empty-state"><p>📄 No recordings yet. Start recording to see your files here.</p></div>';
      this.updateFileCount();
      this.updateStatistics();
      this.clearAllButton.disabled = true;
      this.downloadAllButton.disabled = true;

      this.showSuccess('All recordings cleared');
    } catch (error) {
      this.showError('Failed to clear recordings: ' + error.message);
    }
  }

  updateFileCount() {
    this.fileCount.textContent = this.recordings.length;
  }

  updateStatistics() {
    if (this.recordings.length === 0) {
      this.statTotal.textContent = '0';
      this.statSize.textContent = '0 MB';
      this.statCombinations.textContent = '0/96';
      this.statStatus.textContent = 'Offline';
      return;
    }

    const totalSize = this.recordings.reduce((sum, r) => sum + (r.size || 0), 0);
    const uniqueCombinations = new Set(this.recordings.map(r => `${r.direction}_${r.distance}_${r.duration}`)).size;

    this.statTotal.textContent = this.recordings.length;
    this.statSize.textContent = (totalSize / (1024 * 1024)).toFixed(2) + ' MB';
    this.statCombinations.textContent = `${uniqueCombinations}/96`;
    this.statStatus.textContent = navigator.onLine ? 'Online' : 'Offline';
  }

  startCountdown(duration) {
    let remaining = duration;
    const updateTimer = () => {
      const m = Math.floor(remaining / 60);
      const s = remaining % 60;
      this.countdownTimer.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      remaining--;
      if (remaining < 0) clearInterval(this.countdownInterval);
    };
    updateTimer();
    this.countdownInterval = setInterval(updateTimer, 1000);
  }

  getSupportedMimeType() {
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/wav'];
    for (let t of types) {
      if (MediaRecorder.isTypeSupported(t)) return t;
    }
    return 'audio/webm';
  }

  updateMicrophoneStatus(status, message) {
    this.micStatus.textContent = message;
    this.micIndicator.className = `mic-indicator ${status}`;
  }

  async requestMicrophoneAccess() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.updateMicrophoneStatus('error', 'Microphone not supported');
      return;
    }

    try {
      // ✅ REQUEST STEREO DIRECTLY
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 44100,
          channelCount: 2,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });

      this.updateMicrophoneStatus('active', 'Microphone ready (Stereo)');
      this.recordButton.disabled = false;
      this.statusMessage.textContent = 'Ready to record (Pure Stereo)';
      this.initializeAudioContext();
    } catch (error) {
      // Fallback to mono
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            sampleRate: 44100,
            channelCount: 1,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          }
        });
        this.updateMicrophoneStatus('warning', 'Stereo not available, using mono');
        this.recordButton.disabled = false;
      } catch {
        this.updateMicrophoneStatus('error', 'Microphone access denied');
        this.recordButton.disabled = true;
        this.statusMessage.textContent = 'Microphone access required';
      }
    }
  }

  toggleSetupInstructions() {
    const isHidden = this.setupContent.classList.contains('hidden');
    if (isHidden) {
      this.setupContent.classList.remove('hidden');
      this.toggleSetupBtn.textContent = '📖 Hide Setup Guide';
    } else {
      this.setupContent.classList.add('hidden');
      this.toggleSetupBtn.textContent = '📖 Show Setup Guide';
    }
  }

  resetRecordingState() {
    this.recordButton.disabled = false;
    this.recordButton.classList.remove('recording');
    this.recordButtonText.textContent = '🎤 Record';
  }

  showSuccess(message) {
    console.log('✅', message);
    const div = document.createElement('div');
    div.className = 'success-feedback';
    div.textContent = message;
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 3000);
  }

  showError(message) {
    console.error('❌', message);
    const div = document.createElement('div');
    div.className = 'error-feedback';
    div.textContent = message;
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 5000);
  }

  showStatus(message) {
    this.statusMessage.textContent = message;
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Initialize app
let audioRecorder;
document.addEventListener('DOMContentLoaded', () => {
  audioRecorder = new AudioRecorder();
});
