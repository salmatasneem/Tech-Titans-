/**
 * SentinelIQ — Employee Portal Page
 * Shows privacy policies and interactive identity reveal workflow.
 */

window.REVEAL_STATE = window.REVEAL_STATE || {};

const MOCK_NAMES = {
  'EMP-1008': 'Michael Scott',
  'EMP-1002': 'Dwight Schrute',
  'EMP-1004': 'Jim Halpert',
  'EMP-1006': 'Pam Beesly',
  'EMP-1007': 'Angela Martin',
  'EMP-1010': 'Kelly Kapoor',
  'EMP-1012': 'Ryan Howard'
};

function approveReveal(incId, step) {
  if (!window.REVEAL_STATE[incId]) {
    window.REVEAL_STATE[incId] = { hr: false, legal: false, revealed: false };
  }
  
  if (window.REVEAL_STATE[incId].revealed) return;

  const inc = Store.getIncidents().find(i => i.id === incId);
  if (!inc) return;

  const modal = document.getElementById('hr-review-modal');
  if (!modal) return;

  // Populate modal
  document.getElementById('hr-modal-role-label').textContent = step === 'hr' ? 'HR' : 'Legal';
  document.getElementById('hr-modal-emp').textContent = inc.employee_id;
  
  const riskBadge = document.getElementById('hr-modal-risk');
  riskBadge.textContent = `${inc.risk_score} (${inc.severity})`;
  riskBadge.className = `badge badge-${inc.severity}`;
  
  document.getElementById('hr-modal-signal').textContent = inc.signals && inc.signals.length ? inc.signals[0] : 'Behavioral Anomaly';
  document.getElementById('hr-modal-notes').value = '';

  // Setup buttons
  const approveBtn = document.getElementById('hr-modal-approve-btn');
  const rejectBtn = document.getElementById('hr-modal-reject-btn');

  // Remove old event listeners
  const newApprove = approveBtn.cloneNode(true);
  const newReject = rejectBtn.cloneNode(true);
  approveBtn.parentNode.replaceChild(newApprove, approveBtn);
  rejectBtn.parentNode.replaceChild(newReject, rejectBtn);

  newApprove.onclick = () => {
    window.REVEAL_STATE[incId][step] = true;
    showToast(`${step.toUpperCase()} approval recorded for ${incId}.`, 'success');
    
    // Add audit note
    const reason = document.getElementById('hr-modal-notes').value.trim() || 'Approved based on behavioral evidence.';
    inc.notes = inc.notes || [];
    inc.notes.unshift({ analyst: step==='hr' ? 'HR Dept' : 'Legal Dept', time: new Date().toISOString().slice(0,16).replace('T',' '), body: `Reveal Approved: ${reason}` });
    
    if (window.REVEAL_STATE[incId].hr && window.REVEAL_STATE[incId].legal) {
      window.REVEAL_STATE[incId].revealed = true;
      showToast(`Identity for ${incId} successfully unmasked across platform.`, 'warning');
      
      // Broadcast an update to force re-render of all lists with unmasked names
      if (typeof Store !== 'undefined') {
        Store.emit('update', Store.getIncidents());
      }
    } else {
      renderPortal();
      if (typeof Store !== 'undefined') Store.emit('update', Store.getIncidents());
    }
    closeHrModal();
  };

  newReject.onclick = () => {
    showToast(`❌ Reveal request rejected for ${incId}`);
    closeHrModal();
  };

  modal.classList.remove('hidden');
  void modal.offsetWidth;
  modal.classList.add('active');
}

function closeHrModal() {
  const modal = document.getElementById('hr-review-modal');
  if (modal) {
    modal.classList.remove('active');
    setTimeout(() => modal.classList.add('hidden'), 300);
  }
}

// Setup close button listeners
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.close-hr-modal').forEach(btn => {
    btn.addEventListener('click', closeHrModal);
  });
});

// Helper to format employee IDs globally
window.formatEmployeeId = function(empId, incId) {
  if (incId && window.REVEAL_STATE[incId] && window.REVEAL_STATE[incId].revealed) {
    return MOCK_NAMES[empId] || 'Unknown User';
  }
  return empId;
};

function renderPortal() {
  const incidents = Store.getIncidents();
  const metrics   = Store.getMetrics();

  // Active investigations banner
  const banner = document.getElementById('portal-active-banner');
  if (banner) {
    banner.innerHTML = `
      <div class="portal-banner-inner">
        <i class="ph ph-shield-check"></i>
        <div>
          <strong>${metrics.open} active investigation${metrics.open!==1?'s':''}</strong> are currently in progress under SentinelIQ monitoring.
          <span style="color:var(--text-secondary);font-size:0.85rem;margin-left:8px">All identities are anonymized at this stage.</span>
        </div>
        <span class="badge badge-${metrics.high>0?'High':'Medium'}">${metrics.high>0?'High':'Medium'} Threat Level</span>
      </div>`;
  }

  // Anonymization pipeline
  const pipeline = document.getElementById('portal-pipeline');
  if (pipeline) {
    const steps = [
      { icon:'ph-database',     label:'Raw Telemetry',      detail:'System logs, auth events, file access patterns collected' },
      { icon:'ph-shuffle',      label:'Anonymization',       detail:'Employee identity replaced with anonymized token (e.g. EMP-1008)' },
      { icon:'ph-brain',        label:'Behavioural Analysis',detail:'Risk engine compares patterns against role-based 30-day baseline' },
      { icon:'ph-warning-circle',label:'Alert Generation',  detail:'Incidents created only when multiple correlated signals exceed threshold' },
      { icon:'ph-users-three',  label:'Dual Approval',       detail:'Identity reveal requires independent HR + Legal sign-off' },
      { icon:'ph-file-text',    label:'Audit Trail',         detail:'Every action logged immutably — fully auditable by compliance team' },
    ];
    pipeline.innerHTML = steps.map((s,i)=>`
      <div class="pipeline-step">
        <div class="pipeline-icon"><i class="ph ${s.icon}"></i></div>
        <div class="pipeline-connector${i===steps.length-1?' hidden':''}"></div>
        <div class="pipeline-label">${s.label}</div>
        <div class="pipeline-detail">${s.detail}</div>
      </div>`).join('');
  }

  // Identity reveal workflow — show per active high/medium incident
  const revealEl = document.getElementById('portal-reveal-workflow');
  if (revealEl) {
    // FLAW FIXED: Do not hide 'Closed' incidents. Keep them for audit trail.
    const eligible = incidents.filter(i => i.severity !== 'Low');
    revealEl.innerHTML = eligible.length ? eligible.sort((a,b) => b.risk_score - a.risk_score).map(inc => {
      const state = window.REVEAL_STATE[inc.id] || { hr: false, legal: false, revealed: false };
      const isClosed = inc.status === 'Closed';
      
      const hrClass = state.hr ? 'step-done' : (isClosed ? 'step-pending' : 'step-pending interactive-step');
      const hrIcon = state.hr ? 'check-circle' : 'clock';
      const legalClass = state.legal ? 'step-done' : (isClosed ? 'step-pending' : 'step-pending interactive-step');
      const legalIcon = state.legal ? 'check-circle' : 'clock';
      const hrAction = (state.hr || isClosed) ? '' : `onclick="approveReveal('${inc.id}', 'hr')"`;
      const legalAction = (state.legal || isClosed) ? '' : `onclick="approveReveal('${inc.id}', 'legal')"`;
      
      const displayName = state.revealed ? `<span style="color:#F5C542;font-weight:700;">${MOCK_NAMES[inc.employee_id]}</span>` : inc.employee_id;
      const opacity = isClosed ? '0.6' : '1';

      return `
      <div class="reveal-row glass-card" style="opacity:${opacity};">
        <div class="reveal-id">${displayName}</div>
        <div class="reveal-info">
          <span class="badge badge-${inc.severity}">${inc.severity}</span>
          <span class="badge badge-${isClosed ? 'Low' : 'Medium'}" style="margin-left:6px;">${isClosed ? 'Resolved' : 'Active'}</span>
          <span style="color:var(--text-secondary);font-size:0.85rem;cursor:pointer;margin-left:8px;" onclick="document.querySelector('[data-target=\\'incidents\\']').click(); setTimeout(() => document.getElementById('${inc.id}')?.click(), 100);">${inc.id} (Click to View)</span>
        </div>
        <div class="reveal-steps">
          <span class="reveal-step ${inc.status==='Escalated' || isClosed ?'step-done':'step-pending'}"><i class="ph ph-${inc.status==='Escalated' || isClosed ?'check-circle':'clock'}"></i> Security Lead</span>
          <span class="reveal-arrow">→</span>
          <span class="reveal-step ${hrClass}" ${hrAction} style="cursor:${(state.hr || isClosed)?'default':'pointer'};" title="${isClosed?'Case Closed':'Click to simulate HR approval'}"><i class="ph ph-${hrIcon}"></i> HR Approval</span>
          <span class="reveal-arrow">→</span>
          <span class="reveal-step ${legalClass}" ${legalAction} style="cursor:${(state.legal || isClosed)?'default':'pointer'};" title="${isClosed?'Case Closed':'Click to simulate Legal sign-off'}"><i class="ph ph-${legalIcon}"></i> Legal Sign-off</span>
        </div>
      </div>`;
    }).join('') : `<p style="color:var(--text-secondary)">No high or medium risk incidents logged.</p>`;
  }
}

Store.subscribe('update', renderPortal);
Store.subscribe('loaded', renderPortal);
