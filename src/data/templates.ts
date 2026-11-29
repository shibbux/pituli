import type { ProjectFile, ProjectTemplateId } from '../types/ide';
import { createSafeId, detectLanguageFromPath, getFileNameFromPath } from '../utils/language';

export interface ProjectTemplate {
  id: ProjectTemplateId;
  name: string;
  shortLabel: string;
  description: string;
  runtimeLabel: string;
  files: Array<{ path: string; content: string }>;
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'html-js',
    name: 'HTML / CSS / JavaScript Starter',
    shortLabel: 'HTML + JS',
    description: 'Interactive web application with responsive CSS, DOM state, and live sandbox preview.',
    runtimeLabel: 'Runs in Browser Preview',
    files: [
      {
        path: 'index.html',
        content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Focus Timer — Pituli Starter</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="container">
    <header class="header">
      <h1>Focus Sprint Timer</h1>
      <p>Built and previewed locally inside Pituli.</p>
    </header>

    <section class="timer-card">
      <div id="clock" class="clock">25:00</div>
      <div class="controls">
        <button id="toggleBtn" class="btn primary">Start</button>
        <button id="resetBtn" class="btn secondary">Reset</button>
      </div>
    </section>

    <section class="log-section">
      <h2>Completed Sessions</h2>
      <ul id="sessionList" class="session-list">
        <li class="empty">No completed sessions yet.</li>
      </ul>
    </section>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
      },
      {
        path: 'styles.css',
        content: `* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: system-ui, -apple-system, sans-serif;
  background: #0f172a;
  color: #f8fafc;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
}

.container {
  width: 100%;
  max-width: 460px;
}

.header {
  margin-bottom: 24px;
}

.header h1 {
  font-size: 1.5rem;
  font-weight: 700;
  margin-bottom: 6px;
}

.header p {
  color: #94a3b8;
  font-size: 0.92rem;
}

.timer-card {
  background: #1e293b;
  border: 1px solid #334155;
  border-radius: 12px;
  padding: 32px 24px;
  text-align: center;
  margin-bottom: 24px;
}

.clock {
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 3.5rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  margin-bottom: 24px;
}

.controls {
  display: flex;
  gap: 12px;
  justify-content: center;
}

.btn {
  padding: 10px 22px;
  border-radius: 8px;
  border: none;
  font-weight: 600;
  font-size: 0.92rem;
  cursor: pointer;
}

.btn.primary {
  background: #2563eb;
  color: #ffffff;
}

.btn.secondary {
  background: #334155;
  color: #e2e8f0;
}

.log-section h2 {
  font-size: 0.95rem;
  color: #cbd5e1;
  margin-bottom: 10px;
}

.session-list {
  list-style: none;
  border: 1px solid #1e293b;
  border-radius: 8px;
  padding: 12px 16px;
  background: #111827;
  font-size: 0.88rem;
  color: #94a3b8;
}
`,
      },
      {
        path: 'app.js',
        content: `const DURATION_SECONDS = 25 * 60;
let remaining = DURATION_SECONDS;
let timerId = null;

const clockEl = document.getElementById('clock');
const toggleBtn = document.getElementById('toggleBtn');
const resetBtn = document.getElementById('resetBtn');
const sessionList = document.getElementById('sessionList');

function formatClock(totalSeconds) {
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const secs = String(totalSeconds % 60).padStart(2, '0');
  return \`\${mins}:\${secs}\`;
}

function render() {
  clockEl.textContent = formatClock(remaining);
  toggleBtn.textContent = timerId ? 'Pause' : 'Start';
}

function logCompletion() {
  const empty = sessionList.querySelector('.empty');
  if (empty) empty.remove();
  const li = document.createElement('li');
  li.textContent = \`Session completed at \${new Date().toLocaleTimeString()}\`;
  sessionList.prepend(li);
}

toggleBtn.addEventListener('click', () => {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
    console.log('Timer paused at', formatClock(remaining));
  } else {
    console.log('Timer started');
    timerId = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(timerId);
        timerId = null;
        remaining = DURATION_SECONDS;
        logCompletion();
        console.log('Focus session finished!');
      }
      render();
    }, 1000);
  }
  render();
});

resetBtn.addEventListener('click', () => {
  if (timerId) clearInterval(timerId);
  timerId = null;
  remaining = DURATION_SECONDS;
  console.log('Timer reset');
  render();
});

render();
console.log('Focus Timer initialized.');
`,
      },
    ],
  },
  {
    id: 'react',
    name: 'React Interactive Starter',
    shortLabel: 'React',
    description: 'Component-based React starter using modern hooks with instant browser preview.',
    runtimeLabel: 'Runs in Browser Preview',
    files: [
      {
        path: 'index.html',
        content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>React Starter — Pituli</title>
  <link rel="stylesheet" href="styles.css" />
  <script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
</head>
<body>
  <div id="root"></div>
  <script type="text/babel" src="App.jsx"></script>
</body>
</html>
`,
      },
      {
        path: 'App.jsx',
        content: `const { useState } = React;

function App() {
  const [tasks, setTasks] = useState([
    { id: 1, title: 'Review pull request #42', done: true },
    { id: 2, title: 'Write unit tests for parser', done: false },
    { id: 3, title: 'Deploy static build to Pages', done: false },
  ]);
  const [draft, setDraft] = useState('');

  const addTask = (e) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setTasks((prev) => [{ id: Date.now(), title: draft.trim(), done: false }, ...prev]);
    setDraft('');
    console.log('Added task:', draft.trim());
  };

  const toggleTask = (id) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  return (
    <main className="app">
      <h1>Sprint Checklist</h1>
      <form className="form" onSubmit={addTask}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a development task..."
        />
        <button type="submit">Add</button>
      </form>
      <ul className="list">
        {tasks.map((task) => (
          <li key={task.id} className={task.done ? 'done' : ''} onClick={() => toggleTask(task.id)}>
            <span>{task.done ? '[x]' : '[ ]'}</span>
            <span>{task.title}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
`,
      },
      {
        path: 'styles.css',
        content: `body {
  font-family: system-ui, sans-serif;
  background: #0b1120;
  color: #e2e8f0;
  margin: 0;
  padding: 32px;
}
.app {
  max-width: 520px;
  margin: 0 auto;
}
.form {
  display: flex;
  gap: 8px;
  margin: 16px 0 20px;
}
.form input {
  flex: 1;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid #334155;
  background: #1e293b;
  color: #f8fafc;
}
.form button {
  padding: 10px 16px;
  border-radius: 6px;
  border: none;
  background: #2563eb;
  color: white;
  font-weight: 600;
  cursor: pointer;
}
.list {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 8px;
}
.list li {
  display: flex;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 8px;
  background: #111827;
  border: 1px solid #1f2937;
  cursor: pointer;
}
.list li.done {
  opacity: 0.6;
  text-decoration: line-through;
}
`,
      },
    ],
  },
  {
    id: 'python',
    name: 'Python Algorithms & Analytics',
    shortLabel: 'Python',
    description: 'CPython workspace that executes directly inside the browser using Pyodide WebAssembly.',
    runtimeLabel: 'Runs via Pyodide WASM',
    files: [
      {
        path: 'main.py',
        content: `"""Pituli — Browser-Native Python Workspace (Pyodide WASM)"""
from math import sqrt

def compute_stats(values: list[float]) -> dict[str, float]:
    if not values:
        raise ValueError("Input dataset cannot be empty.")
    n = len(values)
    mean = sum(values) / n
    variance = sum((x - mean) ** 2 for x in values) / n
    ordered = sorted(values)
    mid = n // 2
    median = ordered[mid] if n % 2 == 1 else (ordered[mid - 1] + ordered[mid]) / 2
    return {
        "count": n,
        "min": ordered[0],
        "max": ordered[-1],
        "mean": round(mean, 3),
        "median": round(median, 3),
        "std_dev": round(sqrt(variance), 3),
    }

def sieve_primes(limit: int) -> list[int]:
    is_prime = [True] * (limit + 1)
    is_prime[0:2] = [False, False]
    for num in range(2, int(limit ** 0.5) + 1):
        if is_prime[num]:
            for multiple in range(num * num, limit + 1, num):
                is_prime[multiple] = False
    return [i for i, flag in enumerate(is_prime) if flag]

if __name__ == "__main__":
    latencies_ms = [18.4, 21.0, 19.2, 24.5, 17.8, 31.2, 20.1, 18.9]
    summary = compute_stats(latencies_ms)
    print("API Latency Summary (ms):")
    for key, val in summary.items():
        print(f"  {key:<8}: {val}")

    primes = sieve_primes(60)
    print(f"\\nPrimes up to 60 ({len(primes)} found): {primes}")
`,
      },
      {
        path: 'README.md',
        content: `# Python Starter

Click **Run** in the top bar or Terminal panel to execute \`main.py\` directly in your browser via **Pyodide (WebAssembly)**.

No remote Python execution server is required.
`,
      },
    ],
  },
  {
    id: 'vite',
    name: 'Vite + TypeScript Starter',
    shortLabel: 'Vite + TS',
    description: 'Clean TypeScript + Vite project layout ready for export or Pituli Local Agent execution.',
    runtimeLabel: 'Edit + Local Agent / Export',
    files: [
      {
        path: 'index.html',
        content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Vite TypeScript App</title>
    <link rel="stylesheet" href="src/style.css" />
  </head>
  <body>
    <main id="app">
      <h1>Vite + TypeScript Starter</h1>
      <p id="status">Edit src/main.ts and export or run with your Pituli Local Agent.</p>
    </main>
    <script type="module" src="src/main.ts"></script>
  </body>
</html>
`,
      },
      {
        path: 'src/main.ts',
        content: `interface Metric {
  label: string;
  value: number;
  unit: string;
}

const metrics: Metric[] = [
  { label: 'Bundle Size', value: 42.6, unit: 'kB' },
  { label: 'Cold Start', value: 185, unit: 'ms' },
  { label: 'Lighthouse', value: 99, unit: 'score' },
];

export function formatMetrics(items: Metric[]): string {
  return items.map((m) => \`\${m.label}: \${m.value} \${m.unit}\`).join(' | ');
}

console.log('Vite Starter Metrics ->', formatMetrics(metrics));
`,
      },
      {
        path: 'src/style.css',
        content: `body {
  font-family: system-ui, sans-serif;
  background: #0f172a;
  color: #f1f5f9;
  padding: 40px;
}
h1 {
  font-size: 1.75rem;
  margin-bottom: 12px;
}
p {
  color: #94a3b8;
}
`,
      },
      {
        path: 'package.json',
        content: `{
  "name": "pituli-vite-ts-starter",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "devDependencies": {
    "typescript": "^5.7.0",
    "vite": "^6.0.0"
  }
}
`,
      },
      {
        path: 'tsconfig.json',
        content: `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true
  },
  "include": ["src"]
}
`,
      },
    ],
  },
  {
    id: 'node',
    name: 'Node.js Utility & Script Starter',
    shortLabel: 'Node.js',
    description: 'JavaScript logic runs in the browser JS sandbox; full Node.js runtime supported via Pituli Local Agent.',
    runtimeLabel: 'JS Sandbox + Local Agent',
    files: [
      {
        path: 'index.js',
        content: `/**
 * Pure JavaScript algorithms run immediately in the Pituli JS Sandbox & xterm.js terminal.
 * For filesystem/HTTP Node.js APIs, pair the optional Pituli Local Runtime Agent.
 */

function parseQueryString(qs) {
  const clean = qs.startsWith('?') ? qs.slice(1) : qs;
  return clean
    .split('&')
    .filter(Boolean)
    .reduce((acc, pair) => {
      const [rawKey, rawVal = ''] = pair.split('=');
      acc[decodeURIComponent(rawKey)] = decodeURIComponent(rawVal);
      return acc;
    }, {});
}

function groupBy(items, keyFn) {
  return items.reduce((groups, item) => {
    const key = keyFn(item);
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
    return groups;
  }, {});
}

const sampleQuery = '?env=production&region=asia-south1&tier=free';
console.log('Parsed query:', JSON.stringify(parseQueryString(sampleQuery), null, 2));

const services = [
  { name: 'Monaco Editor', layer: 'static' },
  { name: 'Pyodide WASM', layer: 'static' },
  { name: 'Firestore Rules', layer: 'managed' },
  { name: 'Gemini Proxy', layer: 'serverless' },
];

console.log('Grouped architecture:', JSON.stringify(groupBy(services, (s) => s.layer), null, 2));
`,
      },
      {
        path: 'package.json',
        content: `{
  "name": "pituli-node-starter",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node index.js"
  }
}
`,
      },
    ],
  },
];

export function buildFilesFromTemplate(templateId: ProjectTemplateId): ProjectFile[] {
  const tpl = PROJECT_TEMPLATES.find((t) => t.id === templateId) || PROJECT_TEMPLATES[0];
  const now = Date.now();
  return tpl.files.map((f) => ({
    id: createSafeId('file'),
    path: f.path,
    name: getFileNameFromPath(f.path),
    language: detectLanguageFromPath(f.path),
    content: f.content,
    updatedAt: now,
  }));
}
