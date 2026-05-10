/**
 * SentinelIQ — Incidents Page
 * All data sourced from Store. Subscribes to updates for live card refresh.
 */

// ── Helpers ────────────────────────────────────────────────────────────
function sevFillClass(s) { return s==='High'?'fill-high':s==='Medium'?'fill-medium':'fill-low'; }
function scoreClass(s)   { return s==='High'?'score-high':s==='Medium'?'score-medium':'score-low'; }
function statusCls(s)    { return 'status-'+s.replace(/ /g,'-'); }
function ringColor(n)    { return n>=75?'#ef4444':n>=45?'#f59e0b':'#10b981'; }
function timeAgo(iso) {
  const d = Math.floor((Date.now()-new Date(iso))/60000);
  if(d<60) return d+'m ago'; if(d<1440) return Math.floor(d/60)+'h ago'; return Math.floor(d/1440)+'d ago';
}
const CRITICAL_SIGNALS = new Set(['Large data export','Privilege escalation','Bulk payroll record export','USB device connected','Midnight login']);

function showToast(msg) {
  const t = document.getElementById('toast');
  if(!t) return;
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add('hidden'), 2800);
}
window.showToast = showToast;

// ── Stats Bar ──────────────────────────────────────────────────────────
function updateIncStats() {
  const m = Store.getMetrics();
  const set = (id, v) => { const el=document.getElementById(id); if(el) el.textContent=v; };
  set('inc-count-high',   m.high);
  set('inc-count-medium', m.medium);
  set('inc-count-low',    m.low);
  set('inc-count-open',   m.open);
  set('inc-count-closed', m.closed);
}

// ── Filtering ──────────────────────────────────────────────────────────
function getFiltered() {
  const sev = (document.getElementById('inc-filter-severity')||{}).value || 'all';
  const sta = (document.getElementById('inc-filter-status')||{}).value   || 'all';
  const q   = ((document.getElementById('inc-search')||{}).value || '').toLowerCase();
  return Store.getIncidents().filter(i =>
    (sev==='all'||i.severity===sev) &&
    (sta==='all'||i.status===sta) &&
    (!q||i.id.toLowerCase().includes(q)||i.employee_id.toLowerCase().includes(q)||i.analyst.toLowerCase().includes(q))
  );
}

// ── Card Rendering ─────────────────────────────────────────────────────
function renderIncidentCards(list) {
  const grid = document.getElementById('incidents-grid');
  if(!grid) return;
  grid.innerHTML = '';
  if(!list.length) { grid.innerHTML='<p style="color:var(--text-secondary);padding:24px">No incidents match the current filter.</p>'; return; }

  list.forEach(inc => {
    const card = document.createElement('div');
    card.className = `incident-card severity-${inc.severity}${inc.source === 'live-monitor' ? ' live-card' : ''}`;
    card.dataset.incId = inc.id;

    const chips = inc.signals.slice(0,4).map(s =>
      `<span class="signal-chip${CRITICAL_SIGNALS.has(s)?' chip-critical':''}"><i class="ph ph-${CRITICAL_SIGNALS.has(s)?'warning':'activity'}"></i>${s}</span>`
    ).join('');

    const lastTl = inc.timeline[inc.timeline.length-1];
    const isLive = inc.source === 'live-monitor';
    const liveBadge = isLive
      ? `<span class="live-detection-badge"><span class="live-pulse"></span>LIVE</span>`
      : '';

    card.innerHTML = `
      <div class="card-header">
        <div class="card-id-block">
          <span class="card-inc-id">${inc.id} ${liveBadge}</span>
          <span class="card-emp-id">${window.formatEmployeeId ? window.formatEmployeeId(inc.employee_id, inc.id) : inc.employee_id}</span>
        </div>
        <div class="card-badges">
          <span class="badge badge-conf-${(inc.confidence || 'Low').toLowerCase()}">${inc.confidence || 'Low'} Conf.</span>
          <span class="badge badge-${inc.severity}">${inc.severity}</span>
          <span class="status-pill ${statusCls(inc.status)}">${inc.status}</span>
        </div>
      </div>
      <div class="risk-meter-wrap">
        <span class="risk-score-num ${scoreClass(inc.severity)}">${inc.risk_score}</span>
        <div class="risk-bar-stack">
          <div class="risk-bar-label">Risk Score — ${inc.role}</div>
          <div class="risk-bar-track"><div class="risk-bar-fill ${sevFillClass(inc.severity)}" style="width:0%" data-target="${inc.risk_score}"></div></div>
        </div>
      </div>
      <div class="card-info-grid">
        <div class="card-info-item"><span class="card-info-label">Analyst</span><span class="card-info-value">${inc.analyst}</span></div>
        <div class="card-info-item"><span class="card-info-label">Signals</span><span class="card-info-value">${inc.signal_count} indicators</span></div>
        <div class="card-info-item"><span class="card-info-label">Last Activity</span><span class="card-info-value">${timeAgo(inc.last_activity)}</span></div>
      </div>
      <div class="signals-row">${chips}${inc.signals.length>4?`<span class="signal-chip">+${inc.signals.length-4} more</span>`:''}</div>
      <div class="timeline-preview" style="background:var(--bg-card-alt); padding:8px; border-radius:4px; margin-top:12px;">
        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-secondary); margin-bottom:4px; font-weight:600;">Why Risk Changed</div>
        <div style="color:var(--text-primary); font-weight:500; font-size:0.9rem;">${lastTl.event}</div>
        <div style="font-size:0.85rem; color:var(--text-secondary); margin-top:2px;">${lastTl.detail}</div>
      </div>
      <div class="card-actions">
        <button class="btn-act btn-act-view"     data-action="view">    <i class="ph ph-eye"></i> View Investigation</button>
        <button class="btn-act btn-act-escalate" data-action="escalate"><i class="ph ph-arrow-up-right"></i> Escalate</button>
        <button class="btn-act btn-act-reveal"   data-action="reveal">  <i class="ph ph-eye-slash"></i> Reveal Identity</button>
        <button class="btn-act btn-act-close"    data-action="close">   <i class="ph ph-check-circle"></i> Resolve</button>
        <button class="btn-act btn-act-falsepos" data-action="falsepos" style="color:#10b981;"> <i class="ph ph-shield-check"></i> False Positive</button>
      </div>`;

    card.querySelector('[data-action="view"]').addEventListener('click',     () => openInvestigation(inc));
    card.querySelector('[data-action="escalate"]').addEventListener('click', () => {
      inc.status = 'Escalated';
      if (typeof Store !== 'undefined') Store.emit('update', Store.getIncidents());
      showToast(`⚠ ${inc.id} escalated to CISO`);
    });
    card.querySelector('[data-action="reveal"]').addEventListener('click',   () => {
      document.querySelector('[data-target="portal"]').click();
      showToast(`🔐 Navigating to portal for dual-approval...`);
    });
    card.querySelector('[data-action="close"]').addEventListener('click', () => {
      inc.status = 'Closed';
      if (typeof Store !== 'undefined') Store.emit('update', Store.getIncidents());
      showToast(`✓ ${inc.id} marked as Closed`);
    });
    card.querySelector('[data-action="falsepos"]').addEventListener('click', () => {
      inc.status = 'Closed';
      inc.severity = 'Low';
      inc.risk_score = 0;
      inc.notes = inc.notes || [];
      inc.notes.unshift({ analyst:'You', time:new Date().toISOString().slice(0,16).replace('T',' '), body:'Marked as False Positive. Risk score reset to 0.' });
      if (typeof Store !== 'undefined') Store.emit('update', Store.getIncidents());
      showToast(`✓ ${inc.id} cleared as False Positive`);
    });

    grid.appendChild(card);
  });

  // Animate bars after paint
  requestAnimationFrame(() => {
    document.querySelectorAll('.risk-bar-fill[data-target]').forEach(el => { el.style.width = el.dataset.target+'%'; });
  });
}

// ── Modal ──────────────────────────────────────────────────────────────
function openInvestigation(inc) {
  const modal = document.getElementById('investigation-modal');
  if (!modal) return;

  document.getElementById('modal-inc-id').textContent  = inc.id;
  document.getElementById('modal-title').textContent   = `${window.formatEmployeeId ? window.formatEmployeeId(inc.employee_id, inc.id) : inc.employee_id} — ${inc.role}`;
  document.getElementById('modal-meta').textContent    = `Analyst: ${inc.analyst} · Last activity: ${timeAgo(inc.last_activity)}`;
  const sb = document.getElementById('modal-severity-badge');
  sb.textContent = inc.severity; sb.className = `badge badge-${inc.severity}`;

  // Animated risk ring
  const circumference = 213.6;
  const ring = document.getElementById('modal-ring-fill');
  ring.style.stroke = ringColor(inc.risk_score);
  ring.style.strokeDashoffset = circumference;
  document.getElementById('modal-risk-num').textContent = inc.risk_score;
  setTimeout(() => { ring.style.strokeDashoffset = circumference - (inc.risk_score/100)*circumference; }, 80);

  // Breakdown bars — scale proportionally to live risk_score so they always match
  const bd = document.getElementById('modal-risk-breakdown');
  const rawBreakdown = inc.breakdown || {};
  const rawTotal = Object.values(rawBreakdown).reduce((a, b) => a + b, 0) || 1;
  // Normalise each category so that categories sum up to the current live risk_score
  const scaleFactor = inc.risk_score / rawTotal;
  const liveBreakdown = Object.fromEntries(
    Object.entries(rawBreakdown).map(([k, v]) => [k, Math.max(0, Math.round(v * scaleFactor))])
  );
  bd.innerHTML = Object.entries(liveBreakdown).map(([k,v]) => `
    <div class="breakdown-item">
      <div class="breakdown-label"><span>${k}</span><span>${v}</span></div>
      <div class="breakdown-bar"><div class="breakdown-bar-fill" style="width:0%;background:${ringColor(inc.risk_score)}" data-target="${v}"></div></div>
    </div>`).join('');
  setTimeout(() => bd.querySelectorAll('.breakdown-bar-fill').forEach(el => el.style.width=el.dataset.target+'%'), 100);

  // Tab panels
  document.getElementById('modal-details').innerHTML = `
    <div class="tab-panel active" id="tab-timeline">
      <div class="modal-timeline">
        ${inc.timeline.map(t=>`
          <div class="timeline-item ${t.level}">
            <div class="tl-time">${t.time}</div>
            <div class="tl-event">${t.event}</div>
            <div class="tl-detail">${t.detail}</div>
          </div>`).join('')}
      </div>
    </div>
    <div class="tab-panel" id="tab-signals">
      <div style="margin-bottom:16px; font-size:0.95rem; color:var(--text-secondary);">
        <strong>Explainable Behavioral Analysis:</strong> The following chronological events contributed to the current risk score of ${inc.risk_score}.
      </div>
      
      <div class="ai-analysis-container">
        <button class="btn-ai-generate" id="btn-generate-ai-${inc.id}" onclick="generateAIReport('${inc.id}')">
          <i class="ph ph-sparkle"></i> Generate AI Analyst Report
        </button>
        <div id="ai-report-output-${inc.id}" class="ai-report-output hidden"></div>
      </div>

      <div class="signal-grid">
        ${inc.timeline.slice().reverse().map((t)=>{
          const isCritical = t.level === 'critical';
          const col = isCritical ? '#ef4444' : '#f59e0b';
          return `<div class="signal-card" style="border-left: 3px solid ${col}; background:var(--bg-card-alt); padding:16px;">
            <div class="signal-card-header" style="display:flex; justify-content:space-between; margin-bottom:8px;">
              <span class="signal-name" style="font-weight:600; color:var(--text-primary);">${t.event}</span>
              <span class="signal-time" style="font-size:0.85rem; color:var(--text-secondary);">${t.time}</span>
            </div>
            <div class="signal-desc" style="font-size:0.9rem; color:var(--text-secondary);">${t.detail}</div>
          </div>`;
        }).join('')}
      </div>
    </div>
    <div class="tab-panel" id="tab-peer">
      <div style="margin-bottom:16px; font-size:0.95rem; color:var(--text-secondary); background:rgba(245,197,66,0.05); padding:12px; border-left:3px solid #F5C542; border-radius:4px;">
        <strong>Role-Based Behavioral Analysis:</strong> SentinelIQ continuously profiles this user against the 30-day historical baseline of all other employees with the <strong>${inc.role}</strong> role. Anomalies are flagged only when the user's data volume, login hours, or access patterns significantly deviate (>200%) from their peers, heavily reducing false positives compared to static rules.
      </div>
      <div class="peer-grid">
        <div class="peer-box">
          <h4>Behavioural Deviation</h4>
          <div class="peer-metric"><span>Dept Avg Risk Score</span><span class="val">${inc.peer.avg_score}</span></div>
          <div class="peer-metric"><span>This User Score</span><span class="val deviation-high">${inc.risk_score}</span></div>
          <div class="peer-metric"><span>Deviation</span><span class="val deviation-high">${inc.peer.avg_score > 0 ? ((inc.risk_score - inc.peer.avg_score) >= 0 ? '+' : '') + Math.round(((inc.risk_score - inc.peer.avg_score) / inc.peer.avg_score) * 100) + '%' : 'N/A'}</span></div>
          <div class="peer-metric"><span>Failed Auths</span><span class="val ${inc.peer.failed_auths>3?'deviation-high':''}">${inc.peer.failed_auths}</span></div>
        </div>
        <div class="peer-box">
          <h4>Activity vs Peers</h4>
          <div class="peer-metric"><span>Login Hours</span><span class="val deviation-med" style="font-size:0.8rem">${inc.peer.login_hours}</span></div>
          <div class="peer-metric"><span>Data Volume</span><span class="val deviation-high" style="font-size:0.8rem">${inc.peer.data_vol}</span></div>
          <div class="peer-metric"><span>30-day Baseline</span><span class="val deviation-low">Normal until 7d ago</span></div>
        </div>
      </div>
    </div>
    <div class="tab-panel" id="tab-device">
      <div class="device-grid">
        <div class="device-item"><i class="ph ph-desktop"></i><div><div class="device-label">Hostname</div><div class="device-value">${inc.device.hostname}</div></div></div>
        <div class="device-item"><i class="ph ph-monitor"></i><div><div class="device-label">OS</div><div class="device-value">${inc.device.os}</div></div></div>
        <div class="device-item"><i class="ph ph-wifi-high"></i><div><div class="device-label">IP Address</div><div class="device-value">${inc.device.ip}</div></div></div>
        <div class="device-item"><i class="ph ph-map-pin"></i><div><div class="device-label">Location</div><div class="device-value">${inc.device.location}</div></div></div>
        <div class="device-item"><i class="ph ph-shield-slash"></i><div><div class="device-label">VPN Status</div><div class="device-value">${inc.device.vpn}</div></div></div>
        <div class="device-item"><i class="ph ph-clock"></i><div><div class="device-label">Last Seen</div><div class="device-value">${inc.device.last_seen}</div></div></div>
      </div>
    </div>
    <div class="tab-panel" id="tab-notes">
      <textarea class="notes-textarea" id="note-input-${inc.id}" placeholder="Add investigation note…"></textarea>
      <button class="btn-primary btn-small" onclick="saveNote('${inc.id}')"><i class="ph ph-floppy-disk"></i> Save Note</button>
      <div class="existing-notes">
        ${inc.notes.map(n=>`
          <div class="note-entry">
            <div class="note-entry-header"><span class="note-analyst">${n.analyst}</span><span class="note-time">${n.time}</span></div>
            <div class="note-body">${n.body}</div>
          </div>`).join('') || '<p style="color:var(--text-secondary);font-size:0.9rem">No notes yet.</p>'}
      </div>
    </div>
    <div class="tab-panel" id="tab-audit">
      <div class="audit-log">
        ${inc.audit.map(a=>`
          <div class="audit-entry">
            <span class="audit-time">${a.time}</span>
            <span class="audit-actor">${a.actor}</span>
            <span class="audit-action">${a.action}</span>
          </div>`).join('')}
      </div>
    </div>`;

  // Tab switching
  modal.querySelectorAll('.modal-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      modal.querySelectorAll('.modal-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      modal.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      const panel = modal.querySelector('#tab-'+tab.dataset.tab);
      if(panel) panel.classList.add('active');
    });
  });
  // Reset to first tab
  const firstTab = modal.querySelector('.modal-tab');
  if(firstTab) firstTab.click();

  // Footer buttons
  document.getElementById('modal-escalate-btn').onclick = () => {
    inc.status = 'Escalated';
    if (typeof Store !== 'undefined') Store.emit('update', Store.getIncidents());
    showToast(`⚠ ${inc.id} escalated to CISO`);
    modal.classList.remove('active'); setTimeout(() => modal.classList.add('hidden'), 300);
  };
  document.getElementById('modal-reveal-btn').onclick = () => {
    modal.classList.remove('active'); setTimeout(() => modal.classList.add('hidden'), 300);
    document.querySelector('[data-target="portal"]').click();
  };
  document.getElementById('modal-download-btn').onclick = () => showToast(`📥 Downloading anomaly report for ${inc.id}…`);

  modal.classList.remove('hidden');
  void modal.offsetWidth;
  modal.classList.add('active');
}
window.openInvestigation = openInvestigation;

window.saveNote = function(id) {
  const inc = Store.getIncidents().find(i => i.id===id);
  const input = document.getElementById('note-input-'+id);
  if(!input||!input.value.trim()) return;
  inc.notes.unshift({ analyst:'You', time:new Date().toISOString().slice(0,16).replace('T',' '), body:input.value.trim() });
  openInvestigation(inc);
  showToast('✓ Note saved');
};

// ── Subscribe to Store ─────────────────────────────────────────────────
Store.subscribe('update', () => {
  updateIncStats();
  renderIncidentCards(getFiltered());
});

// ── Bootstrap (wait for Store to be ready) ────────────────────────────
Store.subscribe('loaded', () => {
  updateIncStats();
  renderIncidentCards(Store.getIncidents());

  const filterSev = document.getElementById('inc-filter-severity');
  const filterSta = document.getElementById('inc-filter-status');
  const search    = document.getElementById('inc-search');
  const exportBtn = document.getElementById('inc-export-btn');

  if(filterSev) filterSev.addEventListener('change', () => renderIncidentCards(getFiltered()));
  if(filterSta) filterSta.addEventListener('change', () => renderIncidentCards(getFiltered()));
  if(search)    search.addEventListener('input',     () => renderIncidentCards(getFiltered()));
  if(exportBtn) exportBtn.addEventListener('click',  () => showToast('📤 Exporting incident report as CSV…'));
});

window.generateAIReport = async function(incId) {
  const inc = Store.getIncidents().find(i => i.id === incId);
  if (!inc) return;

  const btn = document.getElementById(`btn-generate-ai-${incId}`);
  const out = document.getElementById(`ai-report-output-${incId}`);
  
  btn.innerHTML = `<i class="ph ph-spinner ph-spin"></i> AI is analyzing forensics...`;
  btn.disabled = true;
  out.classList.add('hidden');

  try {
    const res = await fetch('/api/analyze-incident', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inc)
    });
    
    if (!res.ok) throw new Error('API Error');
    const data = await res.json();
    
    out.innerHTML = `<strong><i class="ph ph-robot"></i> SentinelIQ Analysis:</strong><br/>${data.report}`;
    out.classList.remove('hidden');
  } catch (err) {
    out.innerHTML = `<span style="color:var(--text-error)">Failed to generate report. Is the backend running?</span>`;
    out.classList.remove('hidden');
  } finally {
    btn.innerHTML = `<i class="ph ph-sparkle"></i> Regenerate AI Report`;
    btn.disabled = false;
  }
};
