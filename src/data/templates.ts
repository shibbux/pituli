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
    description: 'Interactive web app with responsive CSS and live preview.',
    runtimeLabel: 'Live Preview',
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
    description: 'Component-based React starter with instant live preview.',
    runtimeLabel: 'Live Preview',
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
    description: 'Python 3 workspace ready to run directly inside Pituli.',
    runtimeLabel: 'Built-in Python',
    files: [
      {
        path: 'main.py',
        content: `"""Pituli — Python Starter"""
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

Click **Run** in the top bar or run \`python main.py\` in the terminal.
`,
      },
    ],
  },
  {
    id: 'vite',
    name: 'React + Vite App',
    shortLabel: 'React + Vite',
    description: 'Full React + Vite project with real npm install, dev server, HMR hot reload, and production build.',
    runtimeLabel: 'Browser Node Runtime',
    files: [
      {
        path: 'index.html',
        content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>React + Vite — Pituli</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`,
      },
      {
        path: 'vite.config.js',
        content: `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
});
`,
      },
      {
        path: 'src/main.jsx',
        content: `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`,
      },
      {
        path: 'src/App.jsx',
        content: `import { useState } from 'react';

export default function App() {
  const [count, setCount] = useState(0);
  const [note, setNote] = useState('Edit src/App.jsx to test live hot reload.');

  return (
    <main className="shell">
      <div className="card">
        <span className="tag">React + Vite</span>
        <h1>Pituli Live Dev Server</h1>
        <p className="subtitle">{note}</p>

        <div className="counter-row">
          <button type="button" className="btn primary" onClick={() => setCount((c) => c + 1)}>
            Count: {count}
          </button>
          <button type="button" className="btn secondary" onClick={() => setCount(0)}>
            Reset
          </button>
        </div>

        <input
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Update message..."
        />
      </div>
    </main>
  );
}
`,
      },
      {
        path: 'src/index.css',
        content: `* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: system-ui, -apple-system, sans-serif;
  background: #0b1120;
  color: #f8fafc;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
}

.shell {
  width: 100%;
  max-width: 480px;
}

.card {
  background: #111827;
  border: 1px solid #1f2937;
  border-radius: 14px;
  padding: 28px;
}

.tag {
  display: inline-block;
  font-size: 0.75rem;
  font-weight: 600;
  color: #60a5fa;
  margin-bottom: 10px;
}

h1 {
  font-size: 1.5rem;
  font-weight: 700;
  margin-bottom: 8px;
}

.subtitle {
  color: #94a3b8;
  font-size: 0.92rem;
  margin-bottom: 20px;
  line-height: 1.5;
}

.counter-row {
  display: flex;
  gap: 10px;
  margin-bottom: 16px;
}

.btn {
  padding: 10px 18px;
  border-radius: 8px;
  border: none;
  font-weight: 600;
  font-size: 0.9rem;
  cursor: pointer;
}

.btn.primary {
  background: #2563eb;
  color: #ffffff;
}

.btn.secondary {
  background: #1e293b;
  color: #cbd5e1;
  border: 1px solid #334155;
}

.input {
  width: 100%;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid #334155;
  background: #0f172a;
  color: #f8fafc;
  font-size: 0.88rem;
}
`,
      },
      {
        path: 'package.json',
        content: `{
  "name": "pituli-react-vite-app",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "test": "node -e \\"console.log('All React + Vite workspace checks passed.')\\""
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.4",
    "vite": "^5.4.11"
  }
}
`,
      },
    ],
  },
  {
    id: 'node',
    name: 'Node.js Utility & Script Starter',
    shortLabel: 'Node.js',
    description: 'Node.js project ready for real node, npm, and test commands in the browser.',
    runtimeLabel: 'Browser Node Runtime',
    files: [
      {
        path: 'index.js',
        content: `/**
 * Run with: node index.js  or  npm start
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
console.log('Node version:', process.version);
console.log('Parsed query:', JSON.stringify(parseQueryString(sampleQuery), null, 2));

const services = [
  { name: 'Auth API', layer: 'backend' },
  { name: 'Search Index', layer: 'backend' },
  { name: 'Web Dashboard', layer: 'frontend' },
  { name: 'CLI Runner', layer: 'tools' },
];

console.log('Grouped services:', JSON.stringify(groupBy(services, (s) => s.layer), null, 2));
`,
      },
      {
        path: 'package.json',
        content: `{
  "name": "pituli-node-starter",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node index.js",
    "test": "node -e \\"console.log('Node.js test passed on', process.version)\\""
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
