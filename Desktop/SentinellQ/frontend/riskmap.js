/**
 * SentinelIQ — User Risk Map
 * Dynamically builds department risk charts from Store.
 */
function renderRiskMap(incidents) {
  Chart.defaults.color       = '#94a3b8';
  Chart.defaults.borderColor = 'rgba(255,255,255,0.05)';

  const deptAvg = Store.getDeptAvgRisk();
  const depts   = Object.keys(deptAvg);
  const scores  = Object.values(deptAvg);

  // Bar chart — avg risk per department
  const ctxBar = document.getElementById('riskMapChart');
  if (ctxBar) {
    if (window._riskMapChart) window._riskMapChart.destroy();
    window._riskMapChart = new Chart(ctxBar.getContext('2d'), {
      type: 'bar',
      data: {
        labels: depts,
        datasets: [{
          label: 'Average Risk Score',
          data: scores,
          backgroundColor: scores.map(s => s>=75?'rgba(239,68,68,0.8)':s>=45?'rgba(245,158,11,0.8)':'rgba(16,185,129,0.8)'),
          borderRadius: 8,
          borderSkipped: false,
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: { duration: 600 },
        scales: {
          y: { beginAtZero:true, max:100, grid:{ color:'rgba(255,255,255,0.04)' }, ticks:{ callback:v=>v } },
          x: { grid:{ display:false } }
        },
        plugins: { legend:{ display:false }, tooltip:{ callbacks:{ label: ctx => ` Risk Score: ${ctx.parsed.y}` } } }
      }
    });
  }

  // Department risk cards
  const cardsEl = document.getElementById('dept-risk-cards');
  if (!cardsEl) return;
  cardsEl.innerHTML = '';

  const byDept = Store.getByDept();
  depts.forEach(dept => {
    const list  = byDept[dept] || [];
    const avg   = deptAvg[dept];
    const sev   = avg>=75?'High':avg>=45?'Medium':'Low';
    const col   = avg>=75?'var(--alert-high)':avg>=45?'var(--alert-medium)':'var(--alert-low)';
    const open  = list.filter(i=>i.status!=='Closed').length;

    const card = document.createElement('div');
    card.className = 'dept-risk-card glass-card';
    card.innerHTML = `
      <div class="dept-risk-header">
        <div>
          <div class="dept-name">${dept}</div>
          <div class="dept-sub">${list.length} employee${list.length!==1?'s':''} monitored · ${open} open incident${open!==1?'s':''}</div>
        </div>
        <span class="badge badge-${sev}">${sev}</span>
      </div>
      <div class="dept-score-row">
        <span class="dept-score-num" style="color:${col}">${avg}</span>
        <div class="dept-bar-track"><div class="dept-bar-fill" style="width:0%;background:${col}" data-target="${avg}"></div></div>
      </div>
      <div class="dept-employees">
        ${list.map(i=>`<span class="dept-emp-chip">${window.formatEmployeeId ? window.formatEmployeeId(i.employee_id, i.id) : i.employee_id}</span>`).join('')}
      </div>`;
    cardsEl.appendChild(card);
  });

  // Animate bars
  requestAnimationFrame(() => {
    document.querySelectorAll('.dept-bar-fill[data-target]').forEach(el => { el.style.width=el.dataset.target+'%'; });
  });
}

Store.subscribe('update', () => {
  if (document.getElementById('riskMapChart')) renderRiskMap(Store.getIncidents());
});
Store.subscribe('loaded', () => renderRiskMap(Store.getIncidents()));
