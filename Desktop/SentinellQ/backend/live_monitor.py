"""
SentinelIQ — Live Folder Monitor
====================================
Uses Python watchdog to observe ONLY the TrustGuardDemo/ sandbox folder.
Detects suspicious file activity and writes structured events to live_events.json.

ETHICAL NOTICE:
  This monitors ONLY the TrustGuardDemo/ sandbox — a controlled demo directory.
  It does NOT monitor system folders, personal files, or real employee activity.
  This is a hackathon/demo tool only.

USAGE:
  python live_monitor.py

DEPENDENCIES:
  pip install watchdog
"""

import json
import os
import time
import threading
import uuid
from datetime import datetime, timezone
from collections import deque

# ── Watchdog import with friendly error ───────────────────────────────────────
try:
    from watchdog.observers import Observer
    from watchdog.events import FileSystemEventHandler
except ImportError:
    print("\n[SentinelIQ Live Monitor] ERROR: watchdog not installed.")
    print("  Run: pip install watchdog\n")
    raise SystemExit(1)

# ── Paths ─────────────────────────────────────────────────────────────────────
BASE_DIR       = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT   = os.path.dirname(BASE_DIR)

# SANDBOX: Monitor ONLY this folder — never system or personal directories
WATCH_DIR      = os.path.join(PROJECT_ROOT, 'TrustGuardDemo')
EVENTS_FILE    = os.path.join(BASE_DIR, 'live_events.json')

# ── Configuration ─────────────────────────────────────────────────────────────
MAX_EVENTS       = 50          # Maximum events stored in live_events.json
BULK_WINDOW_SEC  = 10          # Time window to count rapid file additions
BULK_THRESHOLD   = 5           # Files added within window to trigger bulk alert
POLL_LOCK        = threading.Lock()

# ── Recent activity tracking for bulk detection ───────────────────────────────
_recent_timestamps: deque = deque()


def _now_iso() -> str:
    """Return current UTC time as ISO 8601 string."""
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def _load_events() -> list:
    """Safely load existing events from live_events.json."""
    try:
        with open(EVENTS_FILE, 'r') as f:
            data = json.load(f)
            return data if isinstance(data, list) else []
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def _save_events(events: list) -> None:
    """
    Persist events to live_events.json.
    Prunes to MAX_EVENTS to prevent unbounded growth.
    Uses a lock to prevent race conditions between watchdog threads.
    """
    pruned = events[-MAX_EVENTS:]
    with open(EVENTS_FILE, 'w') as f:
        json.dump(pruned, f, indent=2)


def _append_event(event_obj: dict) -> None:
    """Thread-safe append of a single event to live_events.json."""
    with POLL_LOCK:
        events = _load_events()
        events.append(event_obj)
        _save_events(events)
    print(f"[LIVE EVENT] {event_obj.get('employee_id', '')} | {event_obj.get('signal', '')} | {event_obj.get('detail', '')}")


def _make_event(
    *,
    event_id: str,
    employee_id: str,
    signal: str,
    detail: str
) -> dict:
    """
    Build a structured live event object to be ingested by the frontend Store.
    """
    return {
        "id":          event_id,
        "employee_id": employee_id,
        "signal":      signal,
        "detail":      detail,
        "timestamp":   _now_iso()
    }


def _check_bulk_activity(filepath: str) -> bool:
    """
    Track recent file creation timestamps.
    Returns True if BULK_THRESHOLD files were created within BULK_WINDOW_SEC.
    This simulates detection of rapid data staging or exfiltration preparation.
    """
    now = time.time()
    _recent_timestamps.append(now)

    # Prune events outside the window
    while _recent_timestamps and _recent_timestamps[0] < now - BULK_WINDOW_SEC:
        _recent_timestamps.popleft()

    if len(_recent_timestamps) >= BULK_THRESHOLD:
        _recent_timestamps.clear()  # Reset so it doesn't spam an event for every subsequent file
        return True
    return False


# ── Watchdog Event Handler ─────────────────────────────────────────────────────
class SentinelIQHandler(FileSystemEventHandler):
    """
    Handles filesystem events from watchdog for the TrustGuardDemo/ sandbox.

    Detection rules:
      1. Any file in confidential/ → High severity
      2. Bulk file activity (≥ BULK_THRESHOLD in BULK_WINDOW_SEC) → High severity
      3. Files in suspicious/ → Medium severity
      4. All other files in normal/ → Low severity (logged but no alert generated)
    """

    # Map subfolders to the SAME employee ID (EMP-1008) for a focused demo
    SUBFOLDER_EMPLOYEE_MAP = {
        'confidential':     ('EMP-1008', 'Sales Executive', 'Sales', 90),
        'suspicious':       ('EMP-1008', 'Sales Executive', 'Sales', 90),
        'normal':           ('EMP-1008', 'Sales Executive', 'Sales', 90),
        'unauthorized_web': ('EMP-1008', 'Sales Executive', 'Sales', 90),
        'downloads':        ('EMP-1008', 'Sales Executive', 'Sales', 90),
    }

    def on_deleted(self, event):
        """Called by watchdog when a file or directory is deleted."""
        if event.is_directory:
            return
            
        filepath  = event.src_path
        filename  = os.path.basename(filepath)
        rel_path  = os.path.relpath(filepath, WATCH_DIR)
        parts     = rel_path.split(os.sep)
        subfolder = parts[0] if len(parts) > 1 else 'normal'

        # Ignore hidden files and system artifacts
        if filename.startswith('.') or filename.startswith('~'):
            return

        print(f"[WATCHDOG] File deleted: {rel_path}")
        
        # Determine employee from subfolder
        emp_id, _, _, _ = self.SUBFOLDER_EMPLOYEE_MAP.get(
            subfolder, ('EMP-1008', 'Sales Executive', 'Sales', 90)
        )
        
        # Emit a negative impact event
        self._emit_event(
            event_id    = f"evt_{uuid.uuid4().hex[:8]}",
            employee_id = emp_id,
            signal      = 'Risk mitigated',
            detail      = f"File '{filename}' removed from {subfolder}/",
        )

    def on_created(self, event):
        """Called by watchdog when a file or directory is created in the watched directory."""
        if event.is_directory:
            rel_path  = os.path.relpath(event.src_path, WATCH_DIR)
            # Ignore base folders being created by the script itself
            if rel_path in ['normal', 'suspicious', 'confidential', 'unauthorized_web', 'downloads']:
                return
            
            print(f"[WATCHDOG] Directory detected: {rel_path}")
            emp_id, _, _, _ = self.SUBFOLDER_EMPLOYEE_MAP['normal']
            self._emit_event(
                event_id    = f"evt_{uuid.uuid4().hex[:8]}",
                employee_id = emp_id,
                signal      = 'Suspicious directory creation',
                detail      = f"New directory '{os.path.basename(event.src_path)}' created",
            )
            return

        filepath  = event.src_path
        filename  = os.path.basename(filepath)
        rel_path  = os.path.relpath(filepath, WATCH_DIR)
        parts     = rel_path.split(os.sep)
        subfolder = parts[0] if len(parts) > 1 else 'normal'

        # Ignore hidden files and system artifacts
        if filename.startswith('.') or filename.startswith('~'):
            return

        print(f"[WATCHDOG] File detected: {rel_path}")

        # ── Rule 1: Confidential folder access ────────────────────────────────
        if subfolder == 'confidential':
            emp_id, _, _, _ = self.SUBFOLDER_EMPLOYEE_MAP['confidential']
            self._emit_event(
                event_id    = f"evt_{uuid.uuid4().hex[:8]}",
                employee_id = emp_id,
                signal      = 'Confidential folder access',
                detail      = f"File '{filename}' written to confidential/ folder",
            )
            return

        # ── Rule 2: Bulk activity detection ───────────────────────────────────
        if _check_bulk_activity(filepath):
            emp_id, _, _, _ = self.SUBFOLDER_EMPLOYEE_MAP.get(
                subfolder, ('EMP-1006', 'HR Manager', 'HR', 60)
            )
            self._emit_event(
                event_id    = f"evt_{uuid.uuid4().hex[:8]}",
                employee_id = emp_id,
                signal      = 'Bulk file activity',
                detail      = f"≥{BULK_THRESHOLD} files added to {subfolder}/ within {BULK_WINDOW_SEC}s",
            )
            return

        # ── Rule 3: Suspicious folder ─────────────────────────────────────────
        if subfolder == 'suspicious':
            emp_id, _, _, _ = self.SUBFOLDER_EMPLOYEE_MAP['suspicious']
            self._emit_event(
                event_id    = f"evt_{uuid.uuid4().hex[:8]}",
                employee_id = emp_id,
                signal      = 'Repeated suspicious behavior',
                detail      = f"File '{filename}' written to suspicious/ folder",
            )
            return

        # ── Rule 4: Unauthorized Web folder ───────────────────────────────────
        if subfolder == 'unauthorized_web':
            emp_id, _, _, _ = self.SUBFOLDER_EMPLOYEE_MAP['unauthorized_web']
            self._emit_event(
                event_id    = f"evt_{uuid.uuid4().hex[:8]}",
                employee_id = emp_id,
                signal      = 'Unauthorized website access',
                detail      = f"User visited restricted domain: '{filename.split('.')[0]}.com'",
            )
            return

        # ── Rule 5: Downloads folder — suspicious download activity ──────────────
        if subfolder == 'downloads':
            emp_id, _, _, _ = self.SUBFOLDER_EMPLOYEE_MAP['downloads']
            # Check filename for size hints (e.g. contains 'gb', 'dump', 'backup', 'export')
            name_lower = filename.lower()
            is_large = any(kw in name_lower for kw in ['gb', 'dump', 'backup', 'export', 'database', 'archive', '1000', '5000', 'full', 'all_'])
            if is_large:
                signal = 'Bulk file activity'
                detail = f"Large download detected: '{filename}' — volume exceeds role baseline by 8×"
            else:
                signal = 'Unauthorized website access'
                detail = f"Suspicious download: '{filename}' — file type flagged by DLP policy"
            self._emit_event(
                event_id    = f"evt_{uuid.uuid4().hex[:8]}",
                employee_id = emp_id,
                signal      = signal,
                detail      = detail,
            )
            return

        # ── Rule 6: Normal folder — low severity, no alert generated ──────────
        # (Just print, do not generate an incident to avoid noise)

    def _emit_event(self, **kwargs):
        """Build and persist the event."""
        event = _make_event(**kwargs)
        _append_event(event)


# ── Main ──────────────────────────────────────────────────────────────────────
def main():
    # Ensure sandbox exists
    for subfolder in ['normal', 'suspicious', 'confidential', 'unauthorized_web', 'downloads']:
        os.makedirs(os.path.join(WATCH_DIR, subfolder), exist_ok=True)

    # Ensure events file exists
    if not os.path.exists(EVENTS_FILE):
        _save_events([])

    print("=" * 60)
    print("  SentinelIQ — Live Folder Monitor")
    print("=" * 60)
    print(f"  Watching : {WATCH_DIR}")
    print(f"  Events   : {EVENTS_FILE}")
    print(f"  Bulk rule: ≥{BULK_THRESHOLD} files in {BULK_WINDOW_SEC}s = alert")
    print("  ETHICAL NOTICE: Only TrustGuardDemo/ is monitored.")
    print("  Drop files into subfolders to trigger live detection.")
    print("=" * 60)
    print()

    handler  = SentinelIQHandler()
    observer = Observer()

    # IMPORTANT: recursive=True watches all subfolders of TrustGuardDemo/
    observer.schedule(handler, path=WATCH_DIR, recursive=True)
    observer.start()

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n[SentinelIQ] Stopping monitor...")
        observer.stop()

    observer.join()
    print("[SentinelIQ] Monitor stopped.")


if __name__ == '__main__':
    main()
