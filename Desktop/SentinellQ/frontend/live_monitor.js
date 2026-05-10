/**
 * SentinelIQ — Frontend Live Monitor
 * =======================================
 * Polls /api/live-events every 5 seconds and merges results into Store
 * WITHOUT touching the simulated incident dataset or the realtime tick.
 *
 * FAULT ISOLATION:
 *   If /api/live-events fails (e.g. Flask not running, endpoint missing),
 *   this module silently skips the update. The simulation continues normally.
 *
 * MERGE STRATEGY:
 *   Store.setLiveIncidents(arr) replaces _liveIncidents in Store.
 *   Store.getIncidents() returns [...simulatedIncidents, ...liveIncidents].
 *   All existing page subscribers see the merged result automatically.
 */

const LiveMonitor = (() => {
  const POLL_INTERVAL_MS = 5000;
  const API_ENDPOINT     = '/api/live-events';

  let _knownIds    = new Set();
  let _pollHandle  = null;

  async function _poll() {
    try {
      const res = await fetch(API_ENDPOINT);
      if (!res.ok) return;

      const rawEvents = await res.json();
      if (!Array.isArray(rawEvents)) return;

      // Detect new events since last poll
      const newEvents = rawEvents.filter(e => !_knownIds.has(e.id));

      if (newEvents.length > 0) {
        newEvents.forEach(e => {
          _knownIds.add(e.id);
          // Apply event to Store
          if (typeof Store !== 'undefined' && Store.applyBehavioralEvent) {
             Store.applyBehavioralEvent(e.employee_id, e.signal, e.detail, true);
          }
        });

        // Show toast
        newEvents.slice(0, 2).forEach(e => {
          showToast(`🔴 Live Detection: ${e.signal} — ${e.employee_id}`);
        });
      }
    } catch (err) {
      console.debug('[LiveMonitor] Poll skipped:', err.message);
    }
  }

  function start() {
    if (_pollHandle) return;
    _poll();
    _pollHandle = setInterval(_poll, POLL_INTERVAL_MS);
    console.info('[LiveMonitor] Started — polling', API_ENDPOINT, 'every', POLL_INTERVAL_MS / 1000 + 's');
  }

  function stop() {
    clearInterval(_pollHandle);
    _pollHandle = null;
  }

  return { start, stop };
})();
