import json

def get_role_baseline(role):
    baselines = {
        "Developer": 200,
        "Finance": 50,
        "HR": 20,
        "Legal": 30,
        "Sales": 100
    }
    return baselines.get(role, 50)

def calculate_risk(log_entry):
    score = 0
    signals = []
    
    role = log_entry.get("role", "Unknown")
    baseline_downloads = get_role_baseline(role)
    downloads = log_entry.get("downloads", 0)
    
    # Rule: abnormal downloads -> +30
    if downloads > baseline_downloads:
        score += 30
        signals.append("abnormal downloads")
        
    # Rule: USB connected -> +25
    if log_entry.get("usb_connected"):
        score += 25
        signals.append("USB connected")
        
    # Rule: unknown location -> +20
    if log_entry.get("unknown_location"):
        score += 20
        signals.append("unknown location")
        
    # Rule: failed logins > 3 -> +15
    if log_entry.get("failed_logins", 0) > 3:
        score += 15
        signals.append("failed logins > 3")
        
    # Rule: midnight login -> +10
    if log_entry.get("midnight_login"):
        score += 10
        signals.append("midnight login")

    # Additional signals for the breakdown panel
    if log_entry.get("unusual_file_access"):
        signals.append("unusual file access")
    if log_entry.get("large_data_export"):
        signals.append("large data export")
    if log_entry.get("abnormal_api_calls"):
        signals.append("abnormal API calls")
    if log_entry.get("privilege_escalation"):
        signals.append("privilege escalation")

    # Cap score at 100
    score = min(score, 100)
    
    # Determine severity
    if score <= 30:
        severity = "Low"
    elif score <= 60:
        severity = "Medium"
    else:
        severity = "High"
        
    return {
        "employee_id": log_entry.get("employee_id"),
        "role": role,
        "risk_score": score,
        "severity": severity,
        "signals": signals,
        "signal_count": len(signals)
    }

def process_logs(log_file_path):
    with open(log_file_path, 'r') as f:
        logs = json.load(f)
        
    results = [calculate_risk(log) for log in logs]
    return sorted(results, key=lambda x: x["risk_score"], reverse=True)
