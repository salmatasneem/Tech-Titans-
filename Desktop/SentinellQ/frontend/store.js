/**
 * SentinelIQ — Centralized State Manager
 * Single source of truth for all pages. Fetches from /api/incidents,
 * exposes a pub/sub system, and drives real-time simulated updates.
 *
 * LIVE MONITOR LAYER:
 * _liveIncidents is a separate array populated by live_monitor.js.
 * It is MERGED into the public-facing getIncidents() result without
 * replacing or touching _incidents (the simulated dataset).
 * The realtime simulation tick operates ONLY on _incidents.
 */
const Store = (() => {
  let _incidents     = [];   // Simulated canonical incidents (from /api/incidents)
  let _liveIncidents = [];   // Live file-monitor incidents (from /api/live-events)
  let _listeners     = {};
  let _tickInterval  = null;
  let _loaded        = false;

  // ── Pub / Sub ──────────────────────────────────────────────────────
  function subscribe(event, fn) {
    if (!_listeners[event]) _listeners[event] = [];
    _listeners[event].push(fn);
  }

  function emit(event, data) {
    (_listeners[event] || []).forEach(fn => fn(data));
  }

  // ── Data Access ────────────────────────────────────────────────────
  /**
   * Returns the MERGED view: simulated incidents + live file-monitor incidents.
   * All pages call this — they automatically see live events without any changes.
   */
  function getIncidents() { return [..._incidents, ..._liveIncidents]; }
  function isLoaded()     { return _loaded; }

  /**
   * Called by live_monitor.js to inject live-detected incidents.
   * Safe merge: does NOT modify _incidents. Emits 'update' so all pages refresh.
   */
  function setLiveIncidents(arr) {
    _liveIncidents = arr;
    emit('update', getIncidents());
  }

  function getByDept() {
    const map = {};
    _incidents.forEach(inc => {
      if (!map[inc.department]) map[inc.department] = [];
      map[inc.department].push(inc);
    });
    return map;
  }

  function getDeptAvgRisk() {
    const byDept = getByDept();
    const result = {};
    Object.entries(byDept).forEach(([dept, list]) => {
      result[dept] = Math.round(list.reduce((s, i) => s + i.risk_score, 0) / list.length);
    });
    return result;
  }

  function getMetrics() {
    // Use merged view so live incidents count in dashboard stats
    const all = getIncidents();
    const openIncidents = all.filter(i => i.status !== 'Closed');
    return {
      high:   openIncidents.filter(i => i.severity === 'High').length,
      medium: openIncidents.filter(i => i.severity === 'Medium').length,
      low:    openIncidents.filter(i => i.severity === 'Low').length,
      open:   openIncidents.length,
      closed: all.filter(i => i.status === 'Closed').length,
      total:  all.length,
      live:   _liveIncidents.length,   // Extra metric for live badge counter
    };
  }

  function getRoleBaselines() {
    const all = getIncidents(); // Use merged view to include live incidents

    // Build baseline rows: each employee vs their historic role baseline
    const rows = [];
    all.forEach(inc => {
      const peerAvg = inc.peer && inc.peer.avg_score ? inc.peer.avg_score : 20;
      const deviation = peerAvg > 0 ? Math.round(((inc.risk_score - peerAvg) / peerAvg) * 100) : 0;
      rows.push({
        employee_id:  inc.employee_id,
        role:         inc.role,
        department:   inc.department,
        risk_score:   inc.risk_score,
        severity:     inc.severity,
        peer_avg:     peerAvg,
        deviation:    deviation,
        signal_count: inc.signal_count,
      });
    });
    return rows.sort((a, b) => b.deviation - a.deviation);
  }

  // ── Load ───────────────────────────────────────────────────────────
  async function load() {
    try {
      const res = await fetch('/api/incidents');
      if (!res.ok) throw new Error('API error');
      _incidents = await res.json();
      _loaded = true;
      emit('loaded', _incidents);
      emit('update', _incidents);
    } catch (err) {
      console.warn('[Store] /api/incidents failed, using fallback data.', err);
      _incidents = _getFallback();
      _loaded = true;
      emit('loaded', _incidents);
      emit('update', _incidents);
    }
  }

  // ── BEHAVIORAL RULE ENGINE ─────────────────────────────────────────
  // Each rule has:
  //   impact           → points added when the event fires
  //   mitigation_impact → points recovered when file is DELETED (always less than impact)
  //                       Principle: suspicious acts leave a residual trace even when reversed
  const BEHAVIORAL_RULES = {
    "Off-hours login":             { impact: 18, mitigation_impact: -5,  reason: "Login outside standard working hours" },
    "Bulk file activity":          { impact: 38, mitigation_impact: -10, reason: "Large volume of files accessed/transferred" },
    "Confidential folder access":  { impact: 55, mitigation_impact: -12, reason: "Sensitive directory accessed during abnormal workflow" },
    "Multiple failed logins":      { impact: 22, mitigation_impact: -6,  reason: "More than 3 failed authentication attempts" },
    "USB device activity":         { impact: 28, mitigation_impact: -7,  reason: "Unregistered removable media connected" },
    "Unknown location access":     { impact: 30, mitigation_impact: -8,  reason: "Login from anomalous geo-location" },
    "Repeated suspicious behavior":{ impact: 20, mitigation_impact: -5,  reason: "Multiple warnings triggered in short timeframe" },
    "Privilege escalation":        { impact: 48, mitigation_impact: -10, reason: "Admin rights acquired outside change window" },
    "Suspicious directory creation":{ impact: 22, mitigation_impact: -5, reason: "New directory created in monitored zone" },
    "Unauthorized website access": { impact: 45, mitigation_impact: -11, reason: "Visited domain flagged as malicious/unrelated to work" },
    // 'Risk mitigated' is the catch-all for file deletions — small flat reduction only
    "Risk mitigated":              { impact: -10, mitigation_impact: -10, reason: "File removed from monitored zone — activity already logged" }
  };

  function applyBehavioralEvent(employeeId, signalName, detailOverride = null, isLive = false) {
    let target = _incidents.find(i => i.employee_id === employeeId && i.status !== 'Closed');
    if (!target) {
      target = _incidents.find(i => i.employee_id === employeeId);
      if (!target) {
        // Create new incident dynamically if employee doesn't exist
        target = {
          id: 'INC-' + new Date().getFullYear() + '-' + Math.floor(100 + Math.random() * 900),
          employee_id: employeeId,
          role: employeeId === 'EMP-1008' ? 'Sales Executive' : 'Unknown Role',
          department: employeeId === 'EMP-1008' ? 'Sales' : 'Unknown',
          risk_score: 0,
          severity: 'Low',
          status: 'Open',
          analyst: 'System',
          last_activity: new Date().toISOString(),
          signals: [],
          signal_count: 0,
          timeline: [],
          breakdown: { 'Access Anomaly': 0, 'Data Exfiltration': 0, 'Device Risk': 0 },
          peer: { avg_score: 15, deviation: '0%', login_hours: '09:00 avg', data_vol: '50 MB', failed_auths: 0 },
          device: { hostname: 'WS-' + employeeId, os: 'Windows 11', ip: '10.0.0.1', location: 'HQ', vpn: 'Corporate VPN', last_seen: new Date().toISOString() },
          notes: [],
          audit: [{ time: new Date().toISOString().slice(0,16).replace('T',' '), actor: 'System', action: 'Incident created dynamically via Live Event' }]
        };
        _incidents.push(target);
      } else {
        target.status = 'Open';
      }
    }

    if (isLive) {
      target.source = 'live-monitor';
    }

    const rule = BEHAVIORAL_RULES[signalName] || { impact: 10, reason: "Anomalous behavior detected" };
    const detail = detailOverride || rule.reason;
    const oldScore = target.risk_score;
    
    // Dynamic Risk Engine: Base impact scaled by user's historical peer deviation
    // Mitigation events ('Risk mitigated') bypass the multiplier and use the flat
    // mitigation_impact value — deletions should never fully cancel an alert.
    let finalImpact;
    if (rule.impact < 0) {
      // Asymmetric mitigation: use the rule's specific mitigation_impact (always < original positive impact)
      finalImpact = rule.mitigation_impact !== undefined ? rule.mitigation_impact : rule.impact;
    } else {
      let multiplier = 1.0;
      if (target.peer && target.peer.deviation) {
        const devPercent = parseInt(target.peer.deviation.replace(/\D/g, ''), 10);
        if (!isNaN(devPercent) && devPercent > 0) {
          // More aggressive multiplier: 200% deviation = 1.67x, 400% = 2.33x
          multiplier += (devPercent / 300);
          multiplier = Math.min(multiplier, 2.5); // Cap multiplier at 2.5x
        }
      }
      finalImpact = Math.round(rule.impact * multiplier);
    }
    
    // Hard cap at 95 — 100 is reserved as an unreachable ceiling, meaning
    // no single alert can claim a "definitive" threat score
    target.risk_score = Math.max(0, Math.min(95, target.risk_score + finalImpact));
    const now = new Date();
    target.last_activity = now.toISOString();
    
    if (!target.signals.includes(signalName) && rule.impact > 0) {
      target.signals.unshift(signalName);
    }
    target.signal_count = target.signals.length;

    const timeStr = now.getFullYear() + '-' + 
      String(now.getMonth() + 1).padStart(2, '0') + '-' + 
      String(now.getDate()).padStart(2, '0') + ' ' + 
      String(now.getHours()).padStart(2, '0') + ':' + 
      String(now.getMinutes()).padStart(2, '0') + ':' + 
      String(now.getSeconds()).padStart(2, '0');

    target.timeline.push({
      time: timeStr,
      level: rule.impact >= 25 ? 'critical' : (rule.impact < 0 ? 'normal' : 'warn'),
      event: signalName,
      detail: detail
    });

    // Precise, direction-aware audit entry
    const delta = target.risk_score - oldScore;
    const deltaStr = (delta >= 0 ? '+' : '') + delta;
    const direction = delta >= 0 ? 'Risk increased' : 'Risk reduced';
    const source = isLive ? 'Live Monitor' : 'UEBA Simulation';
    target.audit.push({
      time: timeStr,
      actor: `System (${source})`,
      action: `${direction} ${oldScore} → ${target.risk_score} (${deltaStr}pts) · Trigger: "${signalName}" — ${detail}`
    });

    _recalculateIncidentState(target);

    emit('update', getIncidents());
    emit('realtime-tick', { incident: target, delta: finalImpact, reason: signalName });
  }

  function _recalculateIncidentState(target) {
    if (target.risk_score >= 75)      target.severity = 'High';
    else if (target.risk_score >= 45) target.severity = 'Medium';
    else                              target.severity = 'Low';

    if (target.signal_count >= 5 || target.risk_score > 85) target.confidence = 'High';
    else if (target.signal_count >= 3 || target.risk_score > 55) target.confidence = 'Medium';
    else target.confidence = 'Low';
  }

  // ── Decay & Simulation ─────────────────────────────────────────────
  //
  // Decay tiers (no suspicious activity = gradual score reduction):
  //   High (75+)   → decay 1 pt every 60s  (very slow — these are serious threats)
  //   Medium (45+) → decay 2 pt every 45s  (moderate — keeps them watched)
  //   Low (<45)    → decay 1 pt every 90s  (light touch — don't over-penalise innocents)
  //   Floor: score never decays below 5 for active incidents (always remains in radar)
  //
  // Simulation targeting (weighted by severity):
  //   High incidents are 4× more likely to receive a new event than Low
  //   'Risk mitigated' excluded from random simulation (only via real file deletions)
  let _decayInterval = null;
  const SIMULATION_RULES = Object.keys(BEHAVIORAL_RULES).filter(k => k !== 'Risk mitigated');
  
  function _decayAmount(score) {
    if (score >= 75) return 1;    // Very slow decay for confirmed threats
    if (score >= 45) return 2;    // Moderate decay for medium risk
    return 1;                     // Gentle decay for low risk
  }

  function _decayInactivityMs(score) {
    if (score >= 75) return 60000;   // 60s before decay kicks in (high)
    if (score >= 45) return 45000;   // 45s for medium
    return 90000;                    // 90s for low
  }

  function _pickWeightedTarget(active) {
    // Build weighted list: High=4 weight, Medium=2, Low=1
    const pool = [];
    active.forEach(inc => {
      const w = inc.severity === 'High' ? 4 : inc.severity === 'Medium' ? 2 : 1;
      for (let i = 0; i < w; i++) pool.push(inc);
    });
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function startSimulation(minMs = 30000, maxMs = 35000) {
    if (_tickInterval) return;

    function scheduleNext() {
      const nextDelay = minMs + Math.random() * (maxMs - minMs);
      _tickInterval = setTimeout(() => {
        tick();
        scheduleNext();
      }, nextDelay);
    }

    function tick() {
      const active = _incidents.filter(i => i.status !== 'Closed');
      if (!active.length) return;

      // Use weighted target selection — high-risk employees get more events
      const target = _pickWeightedTarget(active);
      const randomRule = SIMULATION_RULES[Math.floor(Math.random() * SIMULATION_RULES.length)];
      applyBehavioralEvent(target.employee_id, randomRule);
    }

    scheduleNext();

    if (!_decayInterval) {
      // Check every 10s, but each incident only decays when its own cooldown elapses
      _decayInterval = setInterval(() => {
        let changed = false;
        const now = Date.now();
        _incidents.forEach(inc => {
          if (inc.status === 'Closed' || inc.risk_score <= 0) return;
          const lastMs = new Date(inc.last_activity).getTime();
          const cooldown = _decayInactivityMs(inc.risk_score);
          if (now - lastMs > cooldown) {
            const floor = inc.severity === 'High' ? 20 : inc.severity === 'Medium' ? 10 : 5;
            if (inc.risk_score > floor) {
              inc.risk_score = Math.max(floor, inc.risk_score - _decayAmount(inc.risk_score));
              _recalculateIncidentState(inc);
              changed = true;
            }
          }
        });
        if (changed) emit('update', getIncidents());
      }, 10000);
    }
  }

  function stopSimulation() {
    clearTimeout(_tickInterval);
    clearInterval(_decayInterval);
    _tickInterval = null;
    _decayInterval = null;
  }

  // ── Fallback Data ──────────────────────────────────────────────────
  function _getFallback() {
    return [
      { id:'INC-2024-002', employee_id:'EMP-1002', role:'Senior Developer',  department:'Engineering', risk_score:88, severity:'High',   status:'Under Review', analyst:'R. Nair',   last_activity:'2026-05-09T05:30:00Z', signals:['Large data export','USB device connected','Unknown location','Midnight login','Abnormal API calls','Unusual file access'], signal_count:6, timeline:[{time:'2026-05-08 23:00',level:'warn',event:'USB mass storage connected',detail:'Device ID: VID_0781 / Kingston 128GB'},{time:'2026-05-08 23:34',level:'critical',event:'Bulk data export — 14.2 GB',detail:'Exported to external S3 bucket'},{time:'2026-05-09 00:10',level:'warn',event:'Anomalous API call pattern',detail:'1,240 API calls in 4 min'},{time:'2026-05-09 01:05',level:'warn',event:'Login from unknown location',detail:'IP geo: Singapore'}], breakdown:{'Data Exfiltration':36,'API Anomaly':22,'Device Risk':18,'Location Anomaly':12}, peer:{avg_score:22,deviation:'+300%',login_hours:'23:00 avg vs 09:30 peer',data_vol:'14.2 GB vs 210 MB peer avg',failed_auths:0}, device:{hostname:'DEVWS-1002-LX',os:'Ubuntu 22.04',ip:'10.14.2.88',location:'Anomalous — Singapore',vpn:'No VPN',last_seen:'2026-05-09 02:12'}, notes:[{analyst:'R. Nair',time:'2026-05-09 05:30',body:'Coordinating with DevOps to isolate endpoint.'}], audit:[{time:'2026-05-09 05:30',actor:'R. Nair',action:'Added investigation note'},{time:'2026-05-08 23:35',actor:'System',action:'Incident created automatically'}] },
      { id:'INC-2024-003', employee_id:'EMP-1004', role:'Finance Analyst',   department:'Finance',     risk_score:58, severity:'Medium', status:'Open',         analyst:'K. Patel',  last_activity:'2026-05-09T03:10:00Z', signals:['Failed logins >3','Abnormal downloads'],                                                                      signal_count:2, timeline:[{time:'2026-05-08 22:05',level:'warn',event:'4 consecutive failed logins',detail:'Finance ERP portal'},{time:'2026-05-08 22:40',level:'warn',event:'Abnormal download volume',detail:'380 MB — 6× role baseline'}], breakdown:{'Auth Anomaly':30,'Data Volume':20,'Time Anomaly':8,'Behaviour Drift':0}, peer:{avg_score:19,deviation:'+205%',login_hours:'22:05 avg vs 09:15 peer',data_vol:'380 MB vs 60 MB peer avg',failed_auths:4}, device:{hostname:'FIN-WS-1004',os:'Windows 11 Pro',ip:'10.0.4.55',location:'HQ — Floor 3, Finance',vpn:'Corporate VPN',last_seen:'2026-05-09 03:12'}, notes:[], audit:[{time:'2026-05-09 03:10',actor:'System',action:'Incident created automatically'}] },
      { id:'INC-2024-004', employee_id:'EMP-1006', role:'HR Manager',        department:'HR',          risk_score:48, severity:'Medium', status:'Open',         analyst:'M. Joshi',  last_activity:'2026-05-08T18:45:00Z', signals:['USB device connected','Unusual file access'],                                                                  signal_count:2, timeline:[{time:'2026-05-08 09:00',level:'warn',event:'Accessed 190 personnel files',detail:'Normal baseline: ~12 files/day'},{time:'2026-05-08 09:45',level:'warn',event:'USB device connected',detail:'Unregistered device'},{time:'2026-05-08 11:30',level:'normal',event:'SharePoint bulk download',detail:'210 MB of confidential HR documents'}], breakdown:{'Access Anomaly':24,'Device Risk':16,'Data Volume':8,'Behaviour Drift':0}, peer:{avg_score:15,deviation:'+220%',login_hours:'09:00 avg vs 09:15 peer',data_vol:'210 MB vs 55 MB peer avg',failed_auths:0}, device:{hostname:'HR-WS-1006',os:'macOS Ventura',ip:'10.0.6.12',location:'HQ — Floor 5, HR',vpn:'Not connected',last_seen:'2026-05-08 11:35'}, notes:[{analyst:'M. Joshi',time:'2026-05-08 19:00',body:'Reviewing SharePoint audit trail.'}], audit:[{time:'2026-05-08 19:00',actor:'M. Joshi',action:'Added investigation note'},{time:'2026-05-08 18:46',actor:'System',action:'Incident created automatically'}] },
      { id:'INC-2024-005', employee_id:'EMP-1007', role:'Legal Associate',   department:'Legal',       risk_score:22, severity:'Low',    status:'Closed',       analyst:'A. Sharma', last_activity:'2026-05-07T14:00:00Z', signals:['USB device connected','After-hours login'],                                                                    signal_count:2, timeline:[{time:'2026-05-07 18:30',level:'normal',event:'USB device connected',detail:'Approved device on allowlist'},{time:'2026-05-07 19:05',level:'normal',event:'After-hours login',detail:'Pre-approved leave-return notice'}], breakdown:{'Device Risk':12,'Time Anomaly':10,'Access Anomaly':0,'Data Volume':0}, peer:{avg_score:16,deviation:'+38%',login_hours:'18:30 avg vs 09:30 peer',data_vol:'12 MB vs 30 MB peer avg',failed_auths:0}, device:{hostname:'LEG-WS-1007',os:'Windows 10',ip:'10.0.8.22',location:'HQ — Floor 2, Legal',vpn:'Corporate VPN',last_seen:'2026-05-07 19:10'}, notes:[{analyst:'A. Sharma',time:'2026-05-07 14:00',body:'Closing as false positive.'}], audit:[{time:'2026-05-07 14:00',actor:'A. Sharma',action:'Closed incident — false positive confirmed'},{time:'2026-05-07 19:06',actor:'System',action:'Incident created automatically'}] },
      { id:'INC-2024-006', employee_id:'EMP-1010', role:'DevOps Engineer',   department:'Engineering', risk_score:76, severity:'High',   status:'Open',         analyst:'System',    last_activity:'2026-05-10T01:15:00Z', signals:['Privilege escalation','Multiple failed logins'],                                                             signal_count:2, timeline:[{time:'2026-05-10 01:10',level:'warn',event:'4 consecutive failed logins',detail:'Production AWS console'},{time:'2026-05-10 01:15',level:'critical',event:'Privilege escalation detected',detail:'IAM role change to AdministratorAccess'}], breakdown:{'Access Anomaly':40,'Privilege Abuse':36,'Network Risk':0,'Time Anomaly':0}, peer:{avg_score:25,deviation:'+204%',login_hours:'01:10 avg vs 10:00 peer',data_vol:'20 MB vs 300 MB peer avg',failed_auths:4}, device:{hostname:'DEVOPS-MBP-10',os:'macOS Sonoma',ip:'192.168.1.104',location:'Remote — Seattle, WA',vpn:'Corporate VPN',last_seen:'2026-05-10 01:16'}, notes:[], audit:[{time:'2026-05-10 01:15',actor:'System',action:'Incident created automatically'}] },
      { id:'INC-2024-007', employee_id:'EMP-1012', role:'Marketing Manager', department:'Marketing',   risk_score:62, severity:'Medium', status:'Under Review', analyst:'M. Joshi',  last_activity:'2026-05-10T05:40:00Z', signals:['Unauthorized website access','Bulk file activity'],                                                          signal_count:2, timeline:[{time:'2026-05-10 05:30',level:'warn',event:'Unauthorized website access',detail:'Visited known torrenting domain'},{time:'2026-05-10 05:40',level:'warn',event:'Bulk file activity',detail:'Copied 500+ files to external drive'}], breakdown:{'Device Risk':30,'Network Risk':20,'Data Volume':12,'Behaviour Drift':0}, peer:{avg_score:12,deviation:'+416%',login_hours:'05:30 avg vs 09:00 peer',data_vol:'850 MB vs 40 MB peer avg',failed_auths:0}, device:{hostname:'MKTG-WS-12',os:'Windows 11 Pro',ip:'10.0.5.44',location:'HQ — Floor 4, Marketing',vpn:'Corporate VPN',last_seen:'2026-05-10 05:45'}, notes:[{analyst:'M. Joshi',time:'2026-05-10 06:00',body:'Investigating potential IP theft or accidental backup.'}], audit:[{time:'2026-05-10 06:00',actor:'M. Joshi',action:'Added investigation note'},{time:'2026-05-10 05:41',actor:'System',action:'Incident created automatically'}] }
    ];
  }

  return { load, subscribe, emit, getIncidents, isLoaded, setLiveIncidents, applyBehavioralEvent, getByDept, getDeptAvgRisk, getMetrics, getRoleBaselines, startSimulation, stopSimulation };
})();
