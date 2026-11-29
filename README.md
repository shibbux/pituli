# Pituli — Static-First AI-Powered Online IDE

**Built by Shibbux**

Pituli is a local-first, privacy-focused online code editor built with **React, Vite, TypeScript, Tailwind CSS, Monaco Editor, xterm.js, Pyodide WebAssembly, Firebase (Auth + Firestore), and Google Gemini**.

It separates **100% client-side static IDE capabilities** from **optional managed cloud services** so students, solo developers, and early-stage SaaS founders can host the frontend on static hosting ($0/month) without maintaining permanently running backend execution VMs.

---

## Key Capabilities

### 1. Three Workspace Modes
- **Mode A — Local Computer (File System Access API + Iframe/Cross-Browser Fallback):** Open folders directly from your local disk in Chrome, Edge, or Opera for direct disk read/write, with automatic on-device fallback in embedded previews, Firefox, and Safari.
- **Mode B — Browser Workspace (IndexedDB):** Works across all modern browsers with persistent IndexedDB project storage, starter templates, ZIP import/export, and single-file downloads.
- **Mode C — Optional Cloud Workspace (Firebase Firestore):** Sign in with Google to save optional private cloud projects, isolated strictly per user via hardened Firestore security rules.

### 2. Professional Monaco Code Editor
- Syntax highlighting, line numbers, code folding, minimap, auto-indentation, formatting, find & replace, multi-tab editing, breadcrumbs, light/dark themes, and cross-file search.
- Supports HTML, CSS, JavaScript, TypeScript, Python, JSON, Markdown, Java, C, C++, PHP, SQL, YAML, XML, and Shell.

### 3. VS Code-Inspired Integrated Terminal (`xterm.js`)
- Built with **`@xterm/xterm`**, **`@xterm/addon-fit`**, and **`@xterm/addon-web-links`**, supporting multi-session terminal tabs, resizable & maximizable workbench, Light/Dark theme sync, command history (`Up`/`Down`), Tab autocomplete, `Ctrl+L` clear, and `Ctrl+C` process interrupt.
- **Real Browser Shell (100% Static — Zero Hardcoded Output):**
  - Workspace filesystem commands operating on live project files: `ls`, `cd`, `pwd`, `cat`, `head`, `tail`, `wc`, `grep`, `touch`, `mkdir`, `rm`, `open`, `preview`, `echo`, `env`, `whoami`, `clear`, `help`.
  - Real code execution directly from the prompt: `node <file.js>`, `node -e "..."`, `js <expr>` (isolated JS sandbox), and `python <file.py>`, `python -c "..."`, `py <expr>` (lazy-loaded Pyodide CPython WebAssembly with project sibling files mounted).
- **Optional Pituli Local Runtime Agent (`companion/pituli-agent.mjs`):**
  - Stream real native `node`, `npm`, `python3`, `git`, `javac`, `gcc`, `tsc`, `vite`, and `php` commands directly into a dedicated `local-agent` xterm.js session via NDJSON `/exec-stream`.
  - Strictly bound to `127.0.0.1` with a random 48-character session pairing token (`crypto.timingSafeEqual`), origin allowlist, `path.resolve` workspace root confinement, and `spawn(..., { shell: false })`.

### 4. Gemini AI Coding Assistant with Diff Review
- Server-proxied Google Gemini (`gemini-4-hydrogen` via `@google/genai`) — API keys never enter browser bundles.
- Explicit **Workspace Context Authorization** toggle so no file is sent to Gemini without user consent.
- **Diff Review System:** AI code edits never silently overwrite your code—every proposal opens in Monaco's side-by-side or inline `DiffEditor` with explicit **Approve & Apply** / **Reject** controls.

### 5. Optional GitHub Integration
- Import any **public GitHub repository** immediately without OAuth or backend credentials (falls back directly to `api.github.com`).
- Optional **GitHub OAuth** popup flow (`repo`, `read:user`) to browse private repositories and commit/push file changes directly from Pituli.

---

## Installation & Local Development

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY in .env (GitHub OAuth credentials are optional)
npm run dev
```

Build the static production bundle (`dist/`):
```bash
npm run build
```

Run in production mode with the integrated API proxy:
```bash
npm start
```

---

## Static-First Deployment Guide

### Option 1: Cloudflare Pages + Same-Origin Worker/Functions ($0/month)
1. Deploy the static frontend (`npm run build` → `dist/`) to **Cloudflare Pages**.
2. Route `/api/*` on the same domain using Cloudflare Pages Functions or `cloudflare-worker/worker.js` so no custom API base URL environment variable is needed:
   ```bash
   cd cloudflare-worker
   wrangler secret put GEMINI_API_KEY
   wrangler deploy
   ```

### Option 2: Firebase Hosting + Firestore
1. Run `npm run build` to generate `dist/`.
2. Deploy Firestore rules (`firestore.rules`) and `dist/` via Firebase CLI (`firebase deploy`).

### Option 3: Pituli Local Native Runtime Agent (Optional)
```bash
node companion/pituli-agent.mjs --root /path/to/your/project --port 43120
```
Paste the printed pairing token into **IDE → Terminal → Local Agent**.

---

## Testing & Verification

1. **TypeScript Typecheck:** `npm run lint`
2. **Production Static Build:** `npm run build`
3. **Firestore Security Rules Linting:** `npm run lint:rules`
4. **Security Rules TDD Specification:** See `security_spec.md` and `firestore.rules.test.ts`.

---

## Documentation
See [`docs/ARCHITECTURE_AND_PROJECT_REPORT.md`](docs/ARCHITECTURE_AND_PROJECT_REPORT.md) for Pituli's complete system architecture, database comparison, terminal & runtime evaluation, cost analysis, and security model.
