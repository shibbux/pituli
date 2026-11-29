# Pituli Local Runtime Agent (Built by Shibbux)

An optional, standalone **loopback-only (`127.0.0.1`)** runtime agent that connects Pituli's browser IDE (`xterm.js`) to your computer's real installed compilers, package managers, dev servers, and Git CLI—with zero cloud VM costs.

## What It Enables
- **Full Interactive PTY Terminal (`ws` + `node-pty`):** Run `npm install`, `npm run dev`, `python main.py`, `pip install -r requirements.txt`, `git status`, `gcc main.c -o main && ./main`, `javac Main.java && java Main`, `go run .`, `cargo run`, `php -S 127.0.0.1:8000`, and long-running servers directly inside Pituli.
- **Automatic Localhost Port Detection:** Detects dev server URLs (`http://localhost:5173`, `:3000`, `:8000`, etc.) and surfaces them in Pituli's Live Preview panel.
- **Real Runtime Detection:** Scans installed versions of Node.js, npm, TypeScript, Python, Git, Java (JDK), GCC, G++, PHP, Go, and Rust.
- **Local Git Source Control:** Feeds live `git status`, `git diff`, and `git commit` directly into Pituli's Source Control sidebar.

---

## Installation (Windows, macOS, Linux)

### Prerequisite
Install **Node.js 18+** on your computer.

### 1. Install Agent Dependencies (Recommended for full interactive PTY)
```bash
cd companion
npm install
```
> Note: `node-pty` is listed under `optionalDependencies`. If your machine does not have C++ build tools (Visual Studio Build Tools on Windows / Xcode CLI on macOS / `build-essential` on Linux), the agent automatically falls back to an interactive `child_process` shell over WebSocket—and still runs even with zero `npm install` via HTTP streaming!

### 2. Launch the Agent for Your Approved Project Folder

**macOS & Linux:**
```bash
node companion/pituli-agent.mjs --root /path/to/your/project --port 43120
```

**Windows (PowerShell or Command Prompt):**
```powershell
node companion\pituli-agent.mjs --root C:\Users\You\Projects\my-app --port 43120
```

**Custom Hosted Domain (Optional):**
```bash
node companion/pituli-agent.mjs --root . --port 43120 --origin https://pituli.yourdomain.com
```

### 3. Pair Inside Pituli
1. Copy the 48-character **Pairing Token** printed in your local terminal.
2. In Pituli, open **Terminal → Local Agent**, enter port `43120`, paste the token, and click **Pair & Open Terminal**.

---

## Security Model
- **Loopback Only:** Strictly listens on `127.0.0.1`; unreachable from your LAN or the public internet.
- **Per-Session Pairing Token:** 48-character random hex token verified with `crypto.timingSafeEqual` on every HTTP request and WebSocket upgrade. Token stays strictly in Pituli's browser memory (never persisted to `localStorage`).
- **Origin Allowlist:** Rejects unauthorized browser origins on both HTTP and WebSocket handshakes.
- **Workspace Root Confinement:** All working directories and Git commands are confined to the explicitly approved `--root` folder via `path.resolve`.
- **Human-in-the-Loop AI:** AI-suggested terminal commands in Pituli are never executed automatically—they always require explicit click approval.
