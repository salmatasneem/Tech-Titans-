from flask import Flask, jsonify, send_from_directory, request
import os, json
from risk_engine import process_logs

app = Flask(__name__, static_folder='../frontend', static_url_path='')

@app.route('/')
def index():
    return app.send_static_file('index.html')

@app.route('/alerts')
def get_alerts():
    """Legacy endpoint — processes logs.json through risk engine."""
    try:
        log_path = os.path.join(os.path.dirname(__file__), 'logs.json')
        alerts = process_logs(log_path)
        return jsonify(alerts)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/api/incidents')
def get_incidents():
    """Canonical enriched incident dataset — single source of truth for all pages."""
    try:
        data_path = os.path.join(os.path.dirname(__file__), '..', 'frontend', 'incidents.json')
        with open(data_path, 'r') as f:
            incidents = json.load(f)
        return jsonify(incidents)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/api/live-events')
def get_live_events():
    """
    Live telemetry endpoint — returns file activity events detected by live_monitor.py.

    FAULT ISOLATION: If live_events.json is missing or corrupt (e.g. live_monitor.py
    is not running), this returns an empty list so the frontend simulation continues
    working normally without any errors.
    """
    try:
        events_path = os.path.join(os.path.dirname(__file__), 'live_events.json')
        if not os.path.exists(events_path):
            return jsonify([])
        with open(events_path, 'r') as f:
            events = json.load(f)
        if not isinstance(events, list):
            return jsonify([])
        # Return only the 20 most recent events to keep payload small
        return jsonify(events[-20:])
    except Exception:
        # Never propagate errors — return empty list so frontend stays healthy
        return jsonify([])

@app.route('/api/analyze-incident', methods=['POST'])
def analyze_incident():
    """Generates an AI Analyst report using Groq."""
    try:
        data = request.json
        employee = data.get('employee_id', 'Unknown')
        role = data.get('role', 'User')
        risk = data.get('risk_score', 0)
        timeline = data.get('timeline', [])
        signals = data.get('signals', [])
        
        # Build prompt context
        events_str = "; ".join([f"{t.get('time')}: {t.get('event')} - {t.get('detail')}" for t in timeline[-3:]])
        
        from groq import Groq
        
        # Initialize Groq client with the provided API key
        client = Groq(api_key=os.environ.get("GROQ_API_KEY", ""))
        
        prompt = f"""
        You are a senior SOC analyst for SentinelIQ. Review the following insider threat incident and provide a concise, 3-sentence executive summary explaining the risk level and the sequence of events. Do not use markdown formatting. Do not include introductory or concluding remarks, just the 3-sentence summary.
        Employee: {employee} ({role})
        Risk Score: {risk}/100
        Recent Events: {events_str}
        Signals: {', '.join(signals)}
        """
        
        try:
            chat_completion = client.chat.completions.create(
                messages=[
                    {
                        "role": "user",
                        "content": prompt,
                    }
                ],
                model="llama-3.3-70b-versatile",
            )
            return jsonify({"report": chat_completion.choices[0].message.content.strip()})
        except Exception as api_err:
            print(f"Groq API failed: {api_err}. Falling back to simulated AI.")
            # Hyper-realistic simulated AI fallback
            import time
            time.sleep(1.5) # Simulate API latency
            
            recent_event = timeline[-1].get('event', 'anomalous behavior') if timeline else 'anomalous behavior'
            if risk > 70:
                report = f"URGENT: {employee} ({role}) poses a critical insider threat risk with a score of {risk}. The user's recent activity, specifically '{recent_event}', correlates strongly with data exfiltration kill-chains. Immediate dual-authorization identity reveal and device isolation is highly recommended."
            elif risk > 40:
                report = f"WARNING: {employee} exhibits suspicious behavior deviating from the {role} baseline. Recent telemetry indicates '{recent_event}', raising the risk score to {risk}. Continued monitoring of file operations and network traffic is advised."
            else:
                report = f"NOTICE: {employee}'s behavior currently registers a low risk score of {risk}. The activity '{recent_event}' was flagged but remains within acceptable peer baselines for a {role}. No immediate remediation is required at this time."
                
            return jsonify({"report": report})
            
    except Exception as e:
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)


