# TrustGuard AI

TrustGuard AI is a Privacy-Aware Insider Threat Intelligence Platform. It provides contextual risk analysis and privacy-preserving monitoring to detect insider threats intelligently while reducing false positives.

## Features

- **Contextual Risk Scoring**: Uses role-aware baselines to calculate a contextual risk score.
- **Privacy-First Architecture**: Identifiers are masked (e.g., EMP-1001), and dual-approval is required to reveal true identities. Content inspection is disabled.
- **Role-Aware Baselines**: Normalizes behavior based on the employee's role (e.g., Developers downloading more files than HR).
- **Incident Investigation**: Detailed timeline view of suspicious events and peer deviation metrics.
- **Interactive Dashboard**: Modern SOC design with glassmorphism, responsive metrics, and dynamic charts.

## Project Structure

```
trustguard-ai/
├── backend/
│   ├── app.py              # Flask server and API endpoints
│   ├── risk_engine.py      # Core logic for risk calculation
│   ├── logs.json           # Sample behavioral telemetry data
│   └── requirements.txt    # Python dependencies
├── frontend/
│   ├── index.html          # Main dashboard UI
│   ├── style.css           # Styling and dark theme variables
│   └── app.js              # Data fetching, charting, and interactions
└── README.md
```

## How to Run Locally

### Prerequisites

- Python 3.8+

### Setup

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Run the Flask application:
   ```bash
   python app.py
   ```
4. Open your browser and navigate to `http://localhost:5000` to view the TrustGuard AI dashboard.

## Technical Notes

- **Backend**: Python Flask serves both the API (`/alerts`) and the static frontend files.
- **Frontend**: Pure HTML, CSS (with CSS variables for theming), and vanilla JavaScript.
- **Charts**: Uses `Chart.js` via CDN.
- **Icons**: Uses Phosphor Icons via CDN.
