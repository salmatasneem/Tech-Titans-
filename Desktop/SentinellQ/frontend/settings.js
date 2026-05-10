document.addEventListener('DOMContentLoaded', () => {
    // Risk Slider Label Update
    const riskSlider = document.getElementById('risk-slider');
    const riskVal = document.getElementById('risk-val');
    
    if (riskSlider && riskVal) {
        riskSlider.addEventListener('input', (e) => {
            const val = e.target.value;
            riskVal.textContent = val;
            
            // Change color based on severity
            if (val >= 80) {
                riskVal.style.color = '#ef4444';
                riskVal.style.background = 'rgba(239,68,68,0.1)';
                riskVal.style.borderColor = 'rgba(239,68,68,0.25)';
                riskSlider.style.accentColor = '#ef4444';
            } else if (val >= 50) {
                riskVal.style.color = '#f59e0b';
                riskVal.style.background = 'rgba(245,158,11,0.1)';
                riskVal.style.borderColor = 'rgba(245,158,11,0.25)';
                riskSlider.style.accentColor = '#f59e0b';
            } else {
                riskVal.style.color = '#10b981';
                riskVal.style.background = 'rgba(16,185,129,0.1)';
                riskVal.style.borderColor = 'rgba(16,185,129,0.25)';
                riskSlider.style.accentColor = '#10b981';
            }
        });
    }

    // Save Button Simulation
    const saveBtn = document.getElementById('save-settings-btn');
    if (saveBtn) {
        saveBtn.addEventListener('click', () => {
            // Save state styling
            const originalHTML = saveBtn.innerHTML;
            saveBtn.innerHTML = '<i class="ph ph-spinner ph-spin"></i> Saving...';
            saveBtn.style.opacity = '0.8';
            saveBtn.disabled = true;

            setTimeout(() => {
                saveBtn.innerHTML = '<i class="ph ph-check"></i> Saved';
                saveBtn.style.background = '#10b981';
                saveBtn.style.borderColor = '#10b981';
                showToast('Configuration saved successfully. System updated.');
                
                setTimeout(() => {
                    // Revert button
                    saveBtn.innerHTML = originalHTML;
                    saveBtn.style.background = '';
                    saveBtn.style.borderColor = '';
                    saveBtn.style.opacity = '1';
                    saveBtn.disabled = false;
                }, 2000);
            }, 800);
        });
    }

    // Simulation Toggle Hook
    const simToggle = document.getElementById('sim-toggle');
    if (simToggle && typeof Store !== 'undefined') {
        simToggle.addEventListener('change', (e) => {
            if (e.target.checked) {
                Store.startSimulation();
                showToast('Background simulation started.');
            } else {
                Store.stopSimulation();
                showToast('Background simulation paused.', 'warning');
            }
        });
    }
});
