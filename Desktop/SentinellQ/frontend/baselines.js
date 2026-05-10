/**
 * SentinelIQ — Baseline Engine Page
 * Enhanced with trend indicators, anomaly spotlight, and threshold legend.
 */

// Track previous scores to calculate trend direction
const _prevScores = {};

function getTrend(id, currentScore) {
  const prev = _prevScores[id];
  _prevScores[id] = currentScore;
  if (prev === undefined) return 'stable';
  if (currentScore > prev + 2) return 'rising';
  if (currentScore < prev - 2) return 'falling';
  return 'stable';
}

function trendIcon(trend) {
  if (trend === 'rising')  return `<span style="color:#ef4444;font-size:1rem;" title="Risk Rising">↑</span>`;
  if (trend === 'falling') return `<span style="color:#10b981;font-size:1rem;" title="Risk Falling">↓</span>`;
  return `<span style="color:#94a3b8;font-size:1rem;" title="Stable">→</span>`;
}

function riskVelocityBar(score, peerAvg) {
  const pct = Math.min(100, Math.max(0, score));
  const avgPct = Math.min(100, Math.max(0, peerAvg));
  const color = score > 70 ? '#ef4444' : score > 40 ? '#f59e0b' : '#10b981';
  return `
    <div style="position:relative;height:6px;background:rgba(255,255,255,0.06);border-radius:4px;width:100%;min-width:100px;">
      <div style="height:100%;width:${pct}%;background:${color};border-radius:4px;transition:width 1s ease;"></div>
      <div style="position:absolute;top:-3px;left:${avgPct}%;width:2px;height:12px;background:rgba(255,255,255,0.4);border-radius:1px;" title="Dept Average: ${peerAvg}"></div>
    </div>`;
}

function renderBaselines() {
  const rows    = Store.getRoleBaselines();
  const tbody   = document.getElementById('baseline-tbody');
  const summary = document.getElementById('baseline-summary');
  const spotlight = document.getElementById('baseline-spotlight');
  if (!tbody) return;

  // ── Summary cards ──────────────────────────────────────────────────
  if (summary) {
    const above60 = rows.filter(r => r.deviation > 60).length;
    const above20 = rows.filter(r => r.deviation > 20 && r.deviation <= 60).length;
    const normal  = rows.filter(r => r.deviation <= 20).length;
    const avgDev  = rows.length ? Math.round(rows.reduce((s,r) => s + r.deviation, 0) / rows.length) : 0;
    summary.innerHTML = `
      <div class="bl-summary-card bl-critical"><i class="ph ph-warning-octagon"></i><span>${above60}</span><label>Critical Deviation (&gt;60%)</label></div>
      <div class="bl-summary-card bl-warn"><i class="ph ph-warning"></i><span>${above20}</span><label>Elevated Deviation (20–60%)</label></div>
      <div class="bl-summary-card bl-ok"><i class="ph ph-check-circle"></i><span>${normal}</span><label>Within Baseline (≤20%)</label></div>
      <div class="bl-summary-card" style="border-color:rgba(99,102,241,0.4);background:rgba(99,102,241,0.08);">
        <i class="ph ph-chart-line-up" style="color:#818cf8"></i>
        <span style="color:#818cf8">${avgDev > 0 ? '+' : ''}${avgDev}%</span>
        <label>Org-Wide Avg Deviation</label>
      </div>`;
  }

  // ── Anomaly Spotlight — worst offender ─────────────────────────────
  if (spotlight && rows.length) {
    const worst = rows[0];
    const wColor = worst.severity === 'High' ? '#ef4444' : worst.severity === 'Medium' ? '#f59e0b' : '#10b981';
    spotlight.innerHTML = `
      <div style="display:flex;align-items:center;gap:20px;padding:16px 20px;background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.2);border-radius:10px;margin-bottom:20px;">
        <i class="ph ph-siren" style="font-size:2rem;color:#ef4444;flex-shrink:0;"></i>
        <div style="flex:1;">
          <div style="font-size:0.75rem;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Anomaly Spotlight — Highest Deviation</div>
          <div style="font-size:1rem;font-weight:700;color:#e2e8f0;">
            <span style="font-family:'Courier New',monospace;color:#a5b4fc;">${window.formatEmployeeId ? window.formatEmployeeId(worst.employee_id, worst.id) : worst.employee_id}</span>
            &nbsp;·&nbsp; ${worst.role} &nbsp;·&nbsp; Dept. ${worst.department}
          </div>
          <div style="margin-top:6px;font-size:0.88rem;color:#94a3b8;">
            Risk Score <strong style="color:${wColor}">${worst.risk_score}</strong>
            vs. dept avg <strong style="color:#e2e8f0">${worst.peer_avg}</strong>
            → deviation of <strong style="color:${wColor}">${worst.deviation > 0 ? '+' : ''}${worst.deviation}%</strong>
            with <strong style="color:#e2e8f0">${worst.signal_count}</strong> active signals
          </div>
        </div>
        <span class="badge badge-${worst.severity}" style="flex-shrink:0;font-size:0.85rem;">${worst.severity}</span>
      </div>`;
  }

  // ── Table rows ─────────────────────────────────────────────────────
  tbody.innerHTML = '';
  rows.forEach(r => {
    const devClass = r.deviation > 60 ? 'deviation-high' : r.deviation > 20 ? 'deviation-med' : 'deviation-low';
    const devSign  = r.deviation >= 0 ? '+' : '';
    const sevCol   = r.severity === 'High' ? '#ef4444' : r.severity === 'Medium' ? '#f59e0b' : '#10b981';
    const trend    = getTrend(r.employee_id, r.risk_score);
    const loginHrs = r.login_hours || 'N/A';

    const tr = document.createElement('tr');
    tr.classList.add('bl-row');
    tr.innerHTML = `
      <td>
        <div style="display:flex;align-items:center;gap:8px;">
          ${trendIcon(trend)}
          <strong style="font-family:'Courier New',monospace;color:#a5b4fc">${window.formatEmployeeId ? window.formatEmployeeId(r.employee_id, r.id) : r.employee_id}</strong>
        </div>
      </td>
      <td><span class="role-badge">${r.role}</span></td>
      <td>${r.department}</td>
      <td>
        <div style="display:flex;flex-direction:column;gap:4px;min-width:140px;">
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="min-width:28px;font-weight:700;color:${sevCol}">${r.risk_score}</span>
            <span style="font-size:0.78rem;color:#64748b;">/ 100</span>
          </div>
          ${riskVelocityBar(r.risk_score, r.peer_avg)}
        </div>
      </td>
      <td><span style="color:#94a3b8">${r.peer_avg}</span></td>
      <td><span class="${devClass}" style="font-weight:700">${devSign}${r.deviation}%</span></td>
      <td><span class="badge badge-${r.severity}">${r.severity}</span></td>
      <td>
        <span style="background:rgba(255,255,255,0.06);padding:3px 10px;border-radius:20px;font-size:0.85rem;">
          ${r.signal_count} signal${r.signal_count !== 1 ? 's' : ''}
        </span>
      </td>`;
    tbody.appendChild(tr);
  });
}

Store.subscribe('update', renderBaselines);
Store.subscribe('loaded', renderBaselines);

