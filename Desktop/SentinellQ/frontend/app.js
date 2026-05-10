/**
 * SentinelIQ — Dashboard & Navigation Controller
 * Reads exclusively from Store. Subscribes to updates for live refresh.
 */
document.addEventListener('DOMContentLoaded', async () => {

  // ── Navigation ────────────────────────────────────────────────────
  const navBtns   = document.querySelectorAll('.nav-btn');
  const sections  = document.querySelectorAll('.view-section');
  const pageTitle = document.getElementById('page-title');

  navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      navBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const targetId = btn.getAttribute('data-target');
      sections.forEach(sec => {
        if (sec.id === targetId) { sec.classList.remove('hidden'); sec.classList.add('active'); }
        else                     { sec.classList.add('hidden');    sec.classList.remove('active'); }
      });
      pageTitle.textContent = btn.textContent.trim();
    });
  });

  // ── Modal close ───────────────────────────────────────────────────
  document.querySelectorAll('.close-modal').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = document.getElementById('investigation-modal');
      m.classList.remove('active');
      setTimeout(() => m.classList.add('hidden'), 300);
    });
  });

  // ── Helpers ───────────────────────────────────────────────────────
  function getRiskColor(severity) {
    if (severity === 'High')   return '#ef4444';
    if (severity === 'Medium') return '#F5C542';
    return '#22c55e';
  }

  function timeAgo(isoStr) {
    if (!isoStr) return '—';
    const diff = Math.floor((Date.now() - new Date(isoStr)) / 1000);
    if (diff < 60)   return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
    if (diff < 86400)return `${Math.floor(diff/3600)}h ago`;
    return `${Math.floor(diff/86400)}d ago`;
  }

  // ── Dashboard Renderers ───────────────────────────────────────────
  function renderDashboard(incidents) {
    updateMetrics(incidents);
    renderAlertTable(incidents);
    renderCharts(incidents);
    renderLiveFeed(incidents);
    renderDeptSummary(incidents);
  }

  function updateMetrics(incidents) {
    const m = Store.getMetrics();

    // Critical
    const critEl = document.getElementById('metric-critical');
    const critSub = document.getElementById('metric-critical-sub');
    if (critEl) critEl.textContent = m.high;
    if (critSub) critSub.textContent = m.high > 0
      ? `${incidents.filter(i => i.severity === 'High' && i.status !== 'Closed').length} still open`
      : 'All clear';

    // Medium
    const medEl = document.getElementById('metric-medium');
    const medSub = document.getElementById('metric-medium-sub');
    if (medEl) medEl.textContent = m.medium;
    if (medSub) medSub.textContent = `${incidents.filter(i => i.severity === 'Medium' && i.status === 'Under Review').length} under review`;

    // Resolved / Closed
    const closedEl = document.getElementById('metric-closed');
    const closedSub = document.getElementById('metric-closed-sub');
    if (closedEl) closedEl.textContent = m.closed;
    if (closedSub) closedSub.textContent = m.total > 0
      ? `${Math.round((m.closed / m.total) * 100)}% resolution rate`
      : 'No incidents yet';

    // Under Watch (open)
    const openEl = document.getElementById('metric-open');
    const openSub = document.getElementById('metric-open-sub');
    if (openEl) openEl.textContent = m.open;
    if (openSub) {
      const escalated = incidents.filter(i => i.status === 'Escalated').length;
      openSub.textContent = escalated > 0 ? `${escalated} escalated to CISO` : 'active cases';
    }
  }

  function renderAlertTable(incidents) {
    const tbody = document.getElementById('alert-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    // Read active filter values
    const sevFilter    = document.getElementById('dash-filter-severity')?.value || 'all';
    const statusFilter = document.getElementById('dash-filter-status')?.value   || 'all';

    if (!incidents.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center">No alerts detected. System secure.</td></tr>`;
      return;
    }

    let alertable = incidents.filter(i => i.severity !== 'Low' || i.status !== 'Closed');

    if (sevFilter !== 'all')    alertable = alertable.filter(i => i.severity === sevFilter);
    if (statusFilter !== 'all') alertable = alertable.filter(i => i.status === statusFilter);

    if (!alertable.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center text-green">No incidents match the current filters.</td></tr>`;
      return;
    }

    // Sort: highest risk first
    alertable.sort((a, b) => b.risk_score - a.risk_score);

    alertable.forEach(inc => {
      const displayId = window.formatEmployeeId ? window.formatEmployeeId(inc.employee_id, inc.id) : inc.employee_id;
      const statusColor = inc.status === 'Escalated' ? '#ef4444' : inc.status === 'Under Review' ? '#F5C542' : inc.status === 'Closed' ? '#22c55e' : '#8ba3cc';
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <div style="display:flex;flex-direction:column;gap:2px;">
            <strong>${displayId}</strong>
            <span style="font-size:0.75rem;color:var(--text-secondary);">${inc.department}</span>
          </div>
        </td>
        <td><span class="role-badge">${inc.role}</span></td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="font-weight:700;color:${getRiskColor(inc.severity)};min-width:28px;">${inc.risk_score}</span>
            <div style="flex:1;height:5px;background:rgba(255,255,255,0.08);border-radius:3px;overflow:hidden;">
              <div style="height:100%;width:${inc.risk_score}%;background:${getRiskColor(inc.severity)};border-radius:3px;transition:width 0.8s ease;"></div>
            </div>
          </div>
        </td>
        <td><span class="badge badge-${inc.severity}">${inc.severity}</span></td>
        <td>
          <div style="display:flex;flex-direction:column;gap:2px;">
            <span>${inc.signal_count} signal${inc.signal_count !== 1 ? 's' : ''}</span>
            <span style="font-size:0.72rem;color:var(--text-secondary);">${(inc.signals || []).slice(0, 2).join(', ')}${inc.signal_count > 2 ? '…' : ''}</span>
          </div>
        </td>
        <td style="color:${statusColor};font-size:0.82rem;font-weight:500;">${inc.status}<br><span style="color:var(--text-secondary);font-weight:400;font-size:0.72rem;">${timeAgo(inc.last_activity)}</span></td>
        <td><button class="btn-secondary btn-small investigate-btn">Investigate</button></td>`;
      tr.querySelector('.investigate-btn').addEventListener('click', () => {
        document.querySelector('[data-target="incidents"]').click();
        setTimeout(() => openInvestigation(inc), 150);
      });
      tbody.appendChild(tr);
    });
  }

  function renderLiveFeed(incidents) {
    const list = document.getElementById('live-feed-list');
    const countEl = document.getElementById('live-feed-count');
    if (!list) return;

    // Gather all timeline events, flatten, sort by time descending
    const allEvents = [];
    incidents.forEach(inc => {
      (inc.timeline || []).forEach(ev => {
        allEvents.push({ ...ev, employee_id: inc.employee_id, inc_id: inc.id, severity: inc.severity });
      });
    });
    allEvents.sort((a, b) => b.time.localeCompare(a.time));
    const recent = allEvents.slice(0, 10);

    if (countEl) countEl.textContent = `${allEvents.length} events`;

    list.innerHTML = recent.map(ev => {
      const dot = ev.level === 'critical' ? '#ef4444' : ev.level === 'warn' ? '#F5C542' : '#22c55e';
      return `
        <li style="display:flex;gap:10px;align-items:flex-start;padding:8px 10px;background:rgba(255,255,255,0.03);border-radius:8px;border-left:3px solid ${dot};">
          <div style="flex:1;">
            <div style="font-size:0.82rem;font-weight:600;color:#f0f4ff;">${ev.event}</div>
            <div style="font-size:0.72rem;color:var(--text-secondary);">${ev.employee_id} · ${ev.time}</div>
          </div>
        </li>`;
    }).join('') || `<li style="color:var(--text-secondary);font-size:0.85rem;">No activity recorded yet.</li>`;
  }

  function renderDeptSummary(incidents) {
    const el = document.getElementById('dept-risk-summary');
    if (!el) return;

    const deptAvg = Store.getDeptAvgRisk();
    const entries = Object.entries(deptAvg).sort((a, b) => b[1] - a[1]);

    el.innerHTML = entries.map(([dept, score]) => {
      const color = score >= 75 ? '#ef4444' : score >= 45 ? '#F5C542' : '#22c55e';
      const count = incidents.filter(i => i.department === dept).length;
      return `
        <div style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <span style="font-size:0.85rem;font-weight:600;">${dept}</span>
            <span style="font-size:0.82rem;color:${color};font-weight:700;">${score} <span style="color:var(--text-secondary);font-weight:400;font-size:0.72rem;">(${count} incident${count !== 1 ? 's' : ''})</span></span>
          </div>
          <div style="height:5px;background:rgba(255,255,255,0.08);border-radius:3px;overflow:hidden;">
            <div style="height:100%;width:${score}%;background:${color};border-radius:3px;transition:width 0.8s ease;"></div>
          </div>
        </div>`;
    }).join('') || `<p style="color:var(--text-secondary);">Loading department data...</p>`;
  }

  function renderCharts(incidents) {
    Chart.defaults.color       = '#8ba3cc';
    Chart.defaults.borderColor = 'rgba(255,255,255,0.04)';

    // Signal breakdown doughnut
    const ctxSignal = document.getElementById('signalChart');
    if (ctxSignal) {
      const signalCounts = {};
      incidents.forEach(a => (a.signals || []).forEach(s => { signalCounts[s] = (signalCounts[s] || 0) + 1; }));
      const sorted = Object.entries(signalCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);
      const labels = sorted.map(s => s[0]);
      const data   = sorted.map(s => s[1]);
      if (window._signalChart) window._signalChart.destroy();
      window._signalChart = new Chart(ctxSignal.getContext('2d'), {
        type: 'doughnut',
        data: {
          labels: labels.length ? labels : ['No Data'],
          datasets: [{ data: data.length ? data : [1],
            backgroundColor: ['rgba(245,197,66,0.85)','rgba(239,68,68,0.8)','rgba(46,106,246,0.8)','rgba(34,197,94,0.8)','rgba(168,85,247,0.8)','rgba(251,146,60,0.8)'],
            borderWidth: 0, hoverOffset: 8
          }]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: {
            legend: { position: 'right', labels: { boxWidth: 10, font: { size: 10 }, color: '#8ba3cc' } }
          },
          cutout: '68%'
        }
      });
    }
  }

  // ── Subscribe to Store updates ────────────────────────────────────
  Store.subscribe('update', incidents => {
    renderDashboard(incidents);
    const indicator = document.querySelector('.status-indicator');
    if (indicator) { indicator.style.opacity = '0.4'; setTimeout(() => indicator.style.opacity = '1', 400); }
  });

  Store.subscribe('realtime-tick', ({ incident }) => {
    showToast(`📊 ${incident.employee_id} risk updated → ${incident.risk_score} (${incident.severity})`);
  });

  // ── Bootstrap ─────────────────────────────────────────────────────
  await Store.load();
  Store.startSimulation();

  // ── Wire up dashboard filters ─────────────────────────────────────
  ['dash-filter-severity', 'dash-filter-status'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => renderAlertTable(Store.getIncidents()));
  });
  const clearBtn = document.getElementById('dash-filter-clear');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      const sev    = document.getElementById('dash-filter-severity');
      const status = document.getElementById('dash-filter-status');
      if (sev)    sev.value    = 'all';
      if (status) status.value = 'all';
      renderAlertTable(Store.getIncidents());
      showToast('Filters cleared.');
    });
  }

  // ── Live folder monitor ───────────────────────────────────────────
  if (typeof LiveMonitor !== 'undefined') {
    LiveMonitor.start();
  }

  // Flash header on live detections
  Store.subscribe('live-event', () => {
    const indicator = document.querySelector('.status-indicator');
    if (!indicator) return;
    indicator.style.color = '#F5C542';
    indicator.innerHTML = `<span class="pulse" style="background:#F5C542;box-shadow:0 0 0 0 rgba(245,197,66,0.7)"></span> ⚠ Live Detection`;
    setTimeout(() => {
      indicator.style.color = '';
      indicator.innerHTML = `<span class="pulse"></span> System Active`;
    }, 4000);
  });
});
