/**
 * Download Manager
 * Handles WAV file downloads and batch export
 */

class DownloadManager {
  downloadSingleRecording(recording, filename) {
    const link = document.createElement('a');
    link.href = recording.url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async downloadAllRecordings(recordings, progressCallback) {
    return new Promise((resolve, reject) => {
      try {
        // Create a zip file if available, otherwise download individually
        if (typeof JSZip !== 'undefined') {
          this.downloadAsZip(recordings, progressCallback, resolve, reject);
        } else {
          this.downloadIndividually(recordings, progressCallback, resolve, reject);
        }
      } catch (error) {
        reject(error);
      }
    });
  }

  downloadIndividually(recordings, progressCallback, resolve, reject) {
    let completed = 0;

    recordings.forEach((rec, index) => {
      setTimeout(() => {
        const link = document.createElement('a');
        link.href = rec.url;
        link.download = rec.filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        completed++;
        if (progressCallback) {
          progressCallback(completed, recordings.length, rec.filename);
        }

        if (completed === recordings.length) {
          resolve();
        }
      }, index * 500); // Stagger downloads
    });
  }

  async downloadAsZip(recordings, progressCallback, resolve, reject) {
    try {
      const zip = new JSZip();
      let processed = 0;

      for (const rec of recordings) {
        const arrayBuffer = await rec.blob.arrayBuffer();
        zip.file(rec.filename, arrayBuffer);

        processed++;
        if (progressCallback) {
          progressCallback(processed, recordings.length, rec.filename);
        }
      }

      const blob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `audio_recordings_${new Date().getTime()}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      resolve();
    } catch (error) {
      reject(error);
    }
  }
}
