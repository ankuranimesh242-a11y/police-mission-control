import { PythonServerConfig, PythonConnectionStatus, PythonStatusResponse } from '@/types/python-integration';
import { Plug, PlugZap, RefreshCw, X, Terminal, Copy, Check } from 'lucide-react';
import { useState } from 'react';

interface PythonIntegrationPanelProps {
  config: PythonServerConfig;
  status: PythonConnectionStatus;
  serverInfo: PythonStatusResponse | null;
  lastError: string | null;
  commandLog: { ts: Date; cmd: string; ok: boolean }[];
  onUpdateConfig: (updates: Partial<PythonServerConfig>) => void;
  onReconnect: () => void;
  onClose: () => void;
}

const PYTHON_TEMPLATE = `"""
AIDA Command — Python Integration Server
Run: pip install flask flask-cors && python server.py
"""
from flask import Flask, jsonify, request
from flask_cors import CORS
import time, random

app = Flask(__name__)
CORS(app)

start_time = time.time()

@app.route('/status')
def status():
    return jsonify({
        'status': 'ok',
        'server_name': 'AIDA Python Server',
        'version': '1.0.0',
        'capabilities': ['officers', 'transcripts', 'alerts', 'map_markers'],
        'uptime_seconds': int(time.time() - start_time)
    })

@app.route('/data')
def data():
    """Return current data to the dashboard. Replace with your real data sources."""
    return jsonify({
        'officers': [
            {
                'id': 'P1',
                'heartRate': random.randint(70, 100),
                'position': {'x': 35 + random.uniform(-2, 2), 'y': 40 + random.uniform(-2, 2)},
            }
        ],
        'transcripts': [],  # Add new transcript lines here
        'alerts': [],       # Add new alerts here
        'mapMarkers': []    # Add custom map markers here
    })

@app.route('/command', methods=['POST'])
def command():
    """Receive commands from the dashboard."""
    cmd = request.json
    print(f"[AIDA] Command received: {cmd['type']} — {cmd['payload']}")
    # Handle commands here: status_override, alert_feedback, incident_action, custom
    return jsonify({'status': 'ok', 'received': cmd['type']})

if __name__ == '__main__':
    print("AIDA Python Server running on http://localhost:5000")
    app.run(host='0.0.0.0', port=5000, debug=True)
`;

export function PythonIntegrationPanel({
  config, status, serverInfo, lastError, commandLog,
  onUpdateConfig, onReconnect, onClose,
}: PythonIntegrationPanelProps) {
  const [url, setUrl] = useState(config.url);
  const [interval, setInterval] = useState(String(config.pollingInterval));
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);

  const statusColor = status === 'connected' ? 'text-success' :
    status === 'connecting' ? 'text-caution' :
    status === 'error' ? 'text-destructive' : 'text-muted-foreground';

  const statusDot = status === 'connected' ? 'bg-success' :
    status === 'connecting' ? 'bg-caution' :
    status === 'error' ? 'bg-destructive' : 'bg-muted-foreground';

  const handleCopy = () => {
    navigator.clipboard.writeText(PYTHON_TEMPLATE);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = () => {
    onUpdateConfig({
      url: url.trim(),
      pollingInterval: Math.max(500, parseInt(interval) || 2000),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
      <div className="tactical-panel w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <PlugZap className="w-4 h-4 text-primary" />
            <span className="font-semibold text-sm">Python Integration</span>
            <div className={`w-2 h-2 rounded-full ${statusDot}`} />
            <span className={`text-xs font-mono ${statusColor}`}>{status.toUpperCase()}</span>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent">
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Connection config */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold tracking-wider text-muted-foreground">CONNECTION</h3>
            <div className="grid grid-cols-[1fr_100px_auto] gap-2">
              <div>
                <label className="text-[10px] text-muted-foreground mb-1 block">Server URL</label>
                <input
                  type="text"
                  value={url}
                  onChange={e => setUrl(e.target.value)}
                  placeholder="http://localhost:5000"
                  className="w-full text-xs bg-muted rounded-md px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary font-mono"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground mb-1 block">Poll (ms)</label>
                <input
                  type="number"
                  value={interval}
                  onChange={e => setInterval(e.target.value)}
                  min={500}
                  step={500}
                  className="w-full text-xs bg-muted rounded-md px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary font-mono"
                />
              </div>
              <div className="flex items-end">
                <button onClick={handleSave} className="text-xs px-3 py-2 rounded bg-primary/20 text-primary hover:bg-primary/30 transition-colors font-semibold">
                  Save
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => onUpdateConfig({ enabled: !config.enabled })}
                className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded transition-colors ${
                  config.enabled
                    ? 'bg-success/20 text-success hover:bg-success/30'
                    : 'bg-muted text-muted-foreground hover:bg-accent'
                }`}
              >
                <Plug className="w-3 h-3" />
                {config.enabled ? 'Connected' : 'Enable'}
              </button>
              {config.enabled && (
                <button
                  onClick={onReconnect}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded bg-muted text-muted-foreground hover:bg-accent transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  Reconnect
                </button>
              )}
            </div>

            {lastError && (
              <div className="text-xs text-destructive bg-destructive/10 rounded-md px-3 py-2">
                {lastError}
              </div>
            )}

            {serverInfo && (
              <div className="text-xs text-muted-foreground bg-muted rounded-md px-3 py-2 font-mono space-y-1">
                <div>Server: <span className="text-foreground">{serverInfo.server_name}</span> v{serverInfo.version}</div>
                <div>Uptime: <span className="text-foreground">{serverInfo.uptime_seconds}s</span></div>
                {serverInfo.capabilities && (
                  <div>Capabilities: <span className="text-foreground">{serverInfo.capabilities.join(', ')}</span></div>
                )}
              </div>
            )}
          </div>

          {/* Python template */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wider text-muted-foreground">PYTHON SERVER TEMPLATE</h3>
              <button
                onClick={() => setShowCode(!showCode)}
                className="flex items-center gap-1 text-[10px] text-primary hover:text-primary/80 transition-colors"
              >
                <Terminal className="w-3 h-3" />
                {showCode ? 'Hide' : 'Show'} Code
              </button>
            </div>

            {showCode && (
              <div className="relative">
                <button
                  onClick={handleCopy}
                  className="absolute top-2 right-2 flex items-center gap-1 text-[10px] px-2 py-1 rounded bg-accent text-muted-foreground hover:text-foreground transition-colors z-10"
                >
                  {copied ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <pre className="bg-muted rounded-md p-3 text-[11px] font-mono text-muted-foreground overflow-x-auto max-h-72 overflow-y-auto leading-relaxed">
                  {PYTHON_TEMPLATE}
                </pre>
              </div>
            )}

            <div className="text-[10px] text-muted-foreground space-y-1">
              <p>1. Copy the template above and save as <code className="text-foreground bg-muted px-1 rounded">server.py</code></p>
              <p>2. Install dependencies: <code className="text-foreground bg-muted px-1 rounded">pip install flask flask-cors</code></p>
              <p>3. Run: <code className="text-foreground bg-muted px-1 rounded">python server.py</code></p>
              <p>4. Click <strong>Enable</strong> above to connect the dashboard</p>
            </div>
          </div>

          {/* API reference */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold tracking-wider text-muted-foreground">API REFERENCE</h3>
            <div className="space-y-2 text-xs">
              <ApiEndpoint method="GET" path="/status" desc="Health check — returns server info and capabilities" />
              <ApiEndpoint method="GET" path="/data" desc="Polled by dashboard — return officer updates, transcripts, alerts, map markers" />
              <ApiEndpoint method="POST" path="/command" desc="Receives commands from dashboard — status overrides, alert feedback, incident actions" />
            </div>
          </div>

          {/* Command log */}
          {commandLog.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold tracking-wider text-muted-foreground">COMMAND LOG</h3>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {commandLog.slice(0, 10).map((log, i) => (
                  <div key={i} className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="text-muted-foreground">{log.ts.toLocaleTimeString('sv-SE')}</span>
                    <span className={log.ok ? 'text-success' : 'text-destructive'}>{log.ok ? '✓' : '✗'}</span>
                    <span className="text-foreground">{log.cmd}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ApiEndpoint({ method, path, desc }: { method: string; path: string; desc: string }) {
  return (
    <div className="flex items-start gap-2 bg-muted rounded-md px-3 py-2">
      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
        method === 'GET' ? 'bg-success/20 text-success' : 'bg-primary/20 text-primary'
      }`}>{method}</span>
      <code className="text-foreground font-mono shrink-0">{path}</code>
      <span className="text-muted-foreground">— {desc}</span>
    </div>
  );
}
