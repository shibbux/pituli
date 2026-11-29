# Pituli — Browser-First Online Development Environment

**Built by Shibbux**  
Repository: [`https://github.com/shibbuxde/fb5`](https://github.com/shibbuxde/fb5)

Pituli is a static-first, VS Code-inspired online development environment engineered to let developers open real projects, edit code, install dependencies, run development servers, debug errors, preview live apps, and collaborate with configurable AI models directly from the browser—without requiring mandatory remote execution servers or heavy local setup.

---

## Table of Contents

1. [Core Philosophy & Design Goals](#1-core-philosophy--design-goals)
2. [High-Level System Architecture](#2-high-level-system-architecture)
3. [End-to-End Application & Technical Flows](#3-end-to-end-application--technical-flows)
4. [Complete Feature Breakdown & Implementation Details](#4-complete-feature-breakdown--implementation-details)
5. [Language & Runtime Support Matrix](#5-language--runtime-support-matrix)
6. [Tech Stack & Dependencies](#6-tech-stack--dependencies)
7. [Complete Project Structure](#7-complete-project-structure)
8. [API Endpoints & Local Agent Protocol](#8-api-endpoints--local-agent-protocol)
9. [Database Schema & Access Control](#9-database-schema--access-control)
10. [Security & Privacy Architecture](#10-security--privacy-architecture)
11. [Keyboard Shortcuts](#11-keyboard-shortcuts)
12. [Local Development & Setup](#12-local-development--setup)
13. [Static-First Production Deployment Guide](#13-static-first-production-deployment-guide)
14. [Testing & Verification](#14-testing--verification)
15. [Licensing & Infrastructure Cost Analysis](#15-licensing--infrastructure-cost-analysis)
16. [Future Scope & Roadmap](#16-future-scope--roadmap)

---

## 1. Core Philosophy & Design Goals

- **Static-First Frontend**: Compiles into pure static assets (`dist/`) deployable on Cloudflare Pages, Firebase Hosting, or Netlify with zero permanently running backend execution VMs.
- **Zero-Setup Browser Execution**: Node.js, `npm`, `npx`, Vite dev servers, live HMR, and Python 3 run directly inside the user's browser tab—no local runtime installation needed for standard web, Node.js, React, and Python workflows.
- **Local-First & Privacy-Respecting**: Local folders stay on the developer's machine and are never auto-uploaded. Browser workspaces persist in IndexedDB. Cloud storage is strictly optional.
- **Consent-First Safety**: Imported projects (ZIP, GitHub, Local Folder) never automatically execute `npm install` or `package.json` scripts. AI edits never silently overwrite files—every proposal goes through a visual Diff Review.
- **Bring Your Own Key (BYOK) AI**: Developers can connect their own API key and provider (Google Gemini, OpenAI, OpenRouter, Groq, or any OpenAI-compatible/local endpoint such as Ollama or LM Studio), keeping keys strictly on their device.
- **Modular Runtime Extensibility**: Native languages (Java, C, C++, PHP, Go, Rust) and local Git/Docker workflows are supported through an optional, loopback-only **Pituli Local Runtime Agent** (`companion/pituli-agent.mjs`) while keeping a clean modular adapter interface for future WebAssembly toolchains.

---

## 2. High-Level System Architecture

```text
+-----------------------------------------------------------------------------------+
|                            PITULI FRONTEND (Static SPA)                           |
|                  React 19 + TypeScript + Vite + Tailwind CSS v4                   |
+-----------------------------------------------------------------------------------+
|  UI Workbench Layer                                                               |
|  ├── LandingPage / Dashboard / AuthModal / SettingsModal / GitHubModal            |
|  ├── IDEWorkspace (Resizable 3-column + collapsible bottom workbench)             |
|  │   ├── FileExplorer & Cross-File Search & package.json Script Runner            |
|  │   ├── SourceControlPanel (Local Git via Agent + GitHub Remote)                 |
|  │   ├── CodeEditor (Monaco Editor + Monaco DiffEditor + Diagnostics)             |
|  │   ├── AIAssistantPanel (Context Auth + Diff Proposals + Command Approvals)     |
|  │   └── TerminalPanel (Problems | Output | Terminal | Preview | Ports | Agent)   |
+-----------------------------------------------------------------------------------+
|  Modular Services Layer (src/services/)                                           |
|  ├── webContainerRuntime.ts  -> Singleton @webcontainer/api Node.js/npm/jsh PTY   |
|  ├── environmentManager.ts   -> Project/manifest/lockfile analyzer & lifecycle    |
|  ├── pyodideRunner.ts        -> Lazy-loaded CPython WASM + micropip + compat scan |
|  ├── runtimeRegistry.ts      -> Multi-language runtime capability registry        |
|  ├── terminalEngine.ts       -> Browser shell + Local Agent WS/NDJSON bridge      |
|  ├── previewBuilder.ts       -> Static HTML/CSS/JS preview & isolated JS sandbox  |
|  ├── localFs.ts              -> File System Access API + fallback folder picker   |
|  ├── browserDb.ts            -> IndexedDB persistent workspace storage (idb)      |
|  ├── cloudFs.ts              -> Optional Firebase Firestore project/file sync     |
|  ├── zipService.ts           -> JSZip archive import, export, & single downloads  |
|  ├── githubService.ts        -> Direct public GitHub import + optional OAuth API  |
|  └── aiService.ts            -> BYOK direct browser calls + optional /api proxy   |
+-----------------------------------------------------------------------------------+
        |                        |                           |
        v                        v                           v
+------------------+   +---------------------+   +----------------------------------+
| Browser Runtimes |   | Optional Cloud/Edge |   | Optional Local Runtime Agent     |
| (In-Tab, $0)     |   |                     |   | (companion/pituli-agent.mjs)     |
| - WebContainers  |   | - Firebase Auth     |   | - Bound strictly to 127.0.0.1    |
|   (Node/npm/jsh) |   | - Cloud Firestore   |   | - 48-char pairing token          |
| - Pyodide WASM   |   | - Express server.ts |   | - WebSocket PTY (node-pty)       |
|   (Python/pip)   |   |   or Cloudflare     |   | - NDJSON /exec-stream fallback   |
| - IndexedDB      |   |   Worker (/api/*)   |   | - Native Git, Java, C/C++, Go,   |
| - Local Disk API |   | - Direct BYOK AI    |   |   Rust, PHP, Docker, system CLI  |
+------------------+   +---------------------+   +----------------------------------+
```

---

## 3. End-to-End Application & Technical Flows

### 3.1 Startup & Navigation Flow
1. `src/main.tsx` mounts `<App />` wrapped in `<ErrorBoundary>`, `<SettingsProvider>`, `<AuthProvider>`, and `<ToastProvider>`.
2. `App.tsx` immediately loads local browser workspaces from IndexedDB (`ensureStarterBrowserProject()`) with zero server dependency.
3. If the user is signed into Firebase Auth, `App.tsx` concurrently loads optional cloud workspaces from Firestore (`listCloudProjects`).
4. Navigation switches smoothly between three views:
   - **`landing`**: Product showcase and instant launch into the Dashboard or IDE.
   - **`dashboard`**: Project switcher, Quick-Start Templates (`HTML + JS`, `React`, `Python`, `React + Vite`, `Node.js`), Local Folder opener, ZIP importer, and GitHub Repository importer.
   - **`ide`**: Lazy-loaded `IDEWorkspace` (`React.lazy`) so initial landing and dashboard loads remain lightweight.

### 3.2 Project Import & Storage Flows
Pituli supports **4 project sources** and **3 storage modes**:

| Source / Mode | How It Works Internally | Persistence |
| :--- | :--- | :--- |
| **Local Folder (`local`)** | Uses the browser File System Access API (`showDirectoryPicker({ mode: 'readwrite' })`) to scan directories recursively (skipping `.git`, `node_modules`, `dist`, binary files > 512 KB) and stores live `FileSystemFileHandle` maps in memory. In unsupported browsers or embedded iframes, automatically falls back to `<input type="file" webkitdirectory>` with ZIP export support. | Direct disk read/write (never auto-uploaded) |
| **Browser Workspace (`browser`)** | Creates projects from templates or imports (ZIP/GitHub) and stores full `ProjectRecord` documents inside IndexedDB (`pituli-db` via `idb`). | Offline-capable persistent browser storage |
| **ZIP Import / Export** | `zipService.ts` uses `JSZip` to unpack archives (stripping shared root wrapper folders, filtering text/code files, normalizing paths) into a Browser Workspace, or bundles any active project back into a downloadable `.zip`. | Browser Workspace / `.zip` download |
| **GitHub Repository Import** | Works for **any public repo without OAuth** by calling `api.github.com` directly (or via `/api/github/import` when a backend is running). When optional GitHub OAuth is configured, supports private repository listing and direct file commits (`PUT /contents/:path`). | Browser Workspace / Optional Cloud |
| **Cloud Workspace (`cloud`)** | Authenticated Google users can explicitly click **Save to Cloud** to copy a workspace into Firestore (`/projects/{projectId}` + `/projects/{projectId}/files/{fileId}`). | Owner-only Cloud Firestore |

### 3.3 Automatic Browser Environment Initialization & Live HMR Flow
Whenever a user opens, creates, or imports a project in `IDEWorkspace.tsx`:
1. **Static Analysis (`environmentManager.ts`)**: Parses `package.json` (name, scripts, dependencies, devDependencies, framework detection such as React + Vite, Vite, Next.js, React, Express, Node.js), lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`), Python manifests (`requirements.txt`, `pyproject.toml`, `.py` imports), and native manifests (`pom.xml`, `Cargo.toml`, `go.mod`, `composer.json`, `CMakeLists.txt`).
2. **Cross-Origin Isolation Check (`webContainerRuntime.ts`)**: Verifies `window.crossOriginIsolated === true` and `typeof SharedArrayBuffer !== 'undefined'`.
   - If isolated: boots the singleton `@webcontainer/api` instance (`coep: 'require-corp'`, `forwardPreviewErrors: true`).
   - If not isolated (e.g., inside a non-isolated embed): reports status cleanly and falls back to Browser Shell / Local Agent without errors.
3. **Filesystem Mounting**: Sanitizes every path (`sanitizeContainerPath` blocks `..` and null bytes), clears stale entries from any previously opened project, converts `ProjectFile[]` into a nested `FileSystemTree`, and calls `wc.mount(tree)`.
4. **Dependency Check & Consent-First Install**: Inspects `node_modules` inside the container. If `package.json` declares dependencies and `node_modules` is absent, displays an **Install Dependencies** button in the terminal workbench bar. Clicking it sends `npm install` to the active `node-sh` terminal—project scripts are **never** executed automatically on import.
5. **Dev Server & Live Preview**: Running `npm run dev` (or clicking the `dev` script / **Run** button) starts Vite inside the browser container. When Vite binds a port, `wc.on('server-ready', (port, url) => ...)` fires, automatically registering the port in **Ports**, setting `activePreviewUrl` to the real container preview URL, and opening the **Live Preview** pane.
6. **Live File Sync & Hot Module Reload (HMR)**:
   - Every keystroke in Monaco Editor triggers a `120ms` debounced `webContainerRuntime.syncFileWrite(path, content)`.
   - Pressing `Ctrl/Cmd+S` flushes immediately to both workspace storage and the container disk.
   - Creating, renaming, or deleting files/folders syncs immediately (`syncCreateFolder`, `syncRenameFile`, `syncDeleteFile`).
   - Vite inside the container detects the disk write and pushes an instant HMR update to the preview iframe.
7. **Server & Preview Error Capture**: `wc.on('preview-message')` and `wc.on('error')` forward uncaught runtime errors and console errors straight into the Preview error banner, Output panel, and Problems panel with one-click **Fix with AI**.

### 3.4 Multi-Mode Terminal Flow (`XTermTerminal.tsx` + `TerminalPanel.tsx`)
Pituli's terminal uses `@xterm/xterm`, `@xterm/addon-fit`, and `@xterm/addon-web-links` with **three real execution session types** selectable in the right-hand **Sessions** rail:

1. **`node-sh` (Browser Node.js Container PTY)**:
   - Spawns a real interactive `jsh` shell via `webContainer.spawn('jsh', { terminal: { cols, rows } })`.
   - Pipes `process.output` directly into `term.write(...)` and forwards raw xterm keystrokes to `process.input` (`WritableStream`).
   - Handles terminal resize (`process.resize`), `Ctrl+C` (`\x03`), `Ctrl+L`, shell restart, multiple concurrent shells, working directories, command history, real exit codes, and real execution of `npm`, `npx`, `node`, `vite`, `tsc`, etc.
2. **`python-sh` (Browser Python & Workspace Utility Shell)**:
   - Executes workspace commands (`ls`, `cd`, `pwd`, `cat`, `head`, `tail`, `wc`, `grep`, `touch`, `mkdir`, `rm`, `open`, `preview`, `echo`, `env`, `clear`, `help`).
   - Executes real Python 3 (`python <file.py>`, `python -c "..."`, `py <expr>`) and package installation (`pip install <pkg>`) via lazy-loaded Pyodide + `micropip` with sibling project files mounted into the virtual filesystem.
   - Executes standalone JS expressions/scripts via isolated sandbox fallback (`js <expr>`, `node -e "..."`).
3. **`local-pty` / `local-agent` (Optional Local Runtime Agent)**:
   - Connects over authenticated loopback WebSocket (`ws://127.0.0.1:<port>/ws/pty`, passing the 48-char pairing token via `Sec-WebSocket-Protocol`) for a full native OS PTY (`node-pty`) or falls back to streaming NDJSON over `POST /exec-stream`.
   - Runs native system tools (`git`, `javac`, `java`, `gcc`, `g++`, `php`, `go`, `cargo`, `rustc`, `docker`, local `python3`/`pip`, etc.).

### 3.5 AI Coding Assistant, BYOK & Diff Review Flow
1. **Provider Selection (`Settings -> AI & API Key`)**:
   - **Default (`default`)**: Routes requests through `/api/ai/assist` (Express `server.ts` or Cloudflare Worker) using server-side `GEMINI_API_KEY`.
   - **BYOK Direct Browser Providers**: Users can configure **Google Gemini**, **OpenAI**, **OpenRouter**, **Groq**, or **Custom OpenAI-Compatible** endpoints (including local Ollama/LM Studio at `http://localhost:11434/v1`), along with model selection, temperature (`0.0–1.5`), custom system instructions, a **Test Connection** button, and a **Save API key in this browser** toggle (when off, keys remain strictly in RAM and clear on reload).
   - Direct BYOK requests go straight from the browser to the chosen provider (`x-goog-api-key` header for Gemini, `Authorization: Bearer` for OpenAI-compatible APIs)—user API keys **never** pass through Pituli's backend or get written to Firestore.
2. **Explicit Workspace Context Authorization**: An explicit toggle controls whether the active file and project file tree are attached to AI prompts.
3. **Structured Diff Proposals & Command Approvals**:
   - Actions (`Explain`, `Fix Bugs`, `Refactor`, `Optimize`, `Generate Docs`, `Add Comments`, `Debug Error`, `Propose Diff`) request structured JSON containing `explanation`, `summary`, `proposedCode`, and optional `suggestedCommands`.
   - Code proposals open inside Monaco's `DiffEditor` with explicit **Approve & Apply** / **Reject** buttons.
   - Terminal command suggestions render as approval cards—nothing executes until the developer clicks **Run in Terminal**.

### 3.6 Diagnostics & Debugging Flow
- `CodeEditor.tsx` hooks Monaco's `onValidate` marker callback to stream real-time syntax/type diagnostics into the **Problems** panel.
- `utils/diagnostics.ts` parses compiler, Node.js, Vite, TypeScript, and Python tracebacks from terminal and preview output streams into clickable `file:line:column` items in **Problems**.
- Clicking any Problem jumps Monaco straight to that file and line; clicking **Fix with AI** sends the diagnostic trace and file context directly to the AI Assistant to propose a diff fix.

---

## 4. Complete Feature Breakdown & Implementation Details

| Area | Implemented Features | Key Files |
| :--- | :--- | :--- |
| **Code Editor** | Monaco Editor with multi-tab bar, dirty indicators, breadcrumbs, Light/Dark themes, font size, tab size, word wrap, minimap, line numbers, auto-save, format document, jump-to-line/column, inline & side-by-side DiffEditor | `src/components/ide/CodeEditor.tsx`, `src/context/SettingsContext.tsx` |
| **Explorer & Search** | Nested file tree, create file/folder, inline rename, delete confirmation, copy content, single-file download, ZIP import/export, Cloud Sync button, regex-safe cross-file text search, automatic `package.json` scripts panel | `src/components/ide/FileExplorer.tsx`, `src/utils/language.ts` |
| **Browser Node Runtime** | Singleton `@webcontainer/api` boot, sanitized `FileSystemTree` mounting, live HMR file sync, `node_modules` detection, interactive `jsh` PTY sessions, `server-ready`/`port`/`preview-message`/`error` listeners | `src/services/webContainerRuntime.ts`, `src/services/environmentManager.ts` |
| **Terminal Workbench** | `xterm.js` multi-session rail (`node-sh`, `python-sh`, `local-pty`), resize observer + `FitAddon`, clickable URLs (`WebLinksAddon`), Stop (`Ctrl+C`), Restart, Clear (`Ctrl+L`), Output channel filter (`all`, `runtime`, `preview`, `agent`, `git`), Problems list, Ports manager | `src/components/ide/TerminalPanel.tsx`, `src/components/ide/XTermTerminal.tsx`, `src/services/terminalEngine.ts` |
| **Live Preview** | Real dev server URL preview (WebContainer or Localhost port) + static HTML/CSS/JS preview (`srcDoc`), side-by-side Split Preview pane, responsive viewport toggles (`Full`, `Tablet 768px`, `Mobile 390px`), copy URL, refresh, and runtime error banner | `src/components/ide/IDEWorkspace.tsx`, `src/components/ide/TerminalPanel.tsx`, `src/services/previewBuilder.ts` |
| **Python 3 Runtime** | Lazy-loaded Pyodide CPython WASM, workspace file mounting for relative imports, `micropip` package installation (`pip install`), automatic loading of compatible scientific packages, and transparent compatibility diagnostics | `src/services/pyodideRunner.ts` |
| **Source Control & GitHub** | Local Git status, staged/unstaged file diff viewer, and commit flow via Local Agent; Public GitHub repo import (zero OAuth required) + optional GitHub OAuth for private repos & direct commit/push | `src/components/ide/SourceControlPanel.tsx`, `src/components/ide/GitHubModal.tsx`, `src/services/githubService.ts` |
| **AI Assistant & BYOK** | Multi-turn chat, quick actions, context auth toggle, visual Diff Review, command approval cards, BYOK provider config (Gemini, OpenAI, OpenRouter, Groq, Custom), connection tester, usage tracking | `src/components/ide/AIAssistantPanel.tsx`, `src/components/ide/SettingsModal.tsx`, `src/services/aiService.ts` |
| **Auth & Cloud Storage** | Optional Google Sign-In via Firebase Auth (with COOP-safe `signInWithRedirect` fallback), owner-isolated Firestore projects/files/logs, user profile editor | `src/context/AuthContext.tsx`, `src/services/cloudFs.ts`, `src/components/AuthModal.tsx`, `firestore.rules` |

---

## 5. Language & Runtime Support Matrix

| Language / Ecosystem | Browser Execution | Capabilities | Limitations & Native Fallback |
| :--- | :--- | :--- | :--- |
| **Node.js / JS / TS / React / Vite** | **Active** (`@webcontainer/api`) | Real `node`, `npm`, `npx`, `vite`, dev servers, HMR hot reload, builds, tests | Requires COOP/COEP headers; native C++ Node addons (`node-gyp`) require Local Agent |
| **HTML / CSS / Static Web** | **Active** (Preview Sandbox) | Instant live preview, console bridge, responsive viewports | Static client-side assets |
| **Python 3** | **Active** (Pyodide WASM) | Python 3 scripts, stdlib, multi-file imports, `pip install` for pure-Python & prebuilt wheels (`numpy`, `pandas`, `scipy`, `sympy`, `matplotlib`, `pydantic`, `pytest`) | **Not a native Linux Python**: no raw TCP sockets, web servers (`uvicorn`, `flask.run`), `subprocess`, `multiprocessing`, GUI (`tkinter`), or native C/CUDA wheels (`torch`, `tensorflow`, `cv2`, `psycopg2`) — use Local Agent |
| **Java (JDK / Maven / Gradle)** | Local Agent Only | Monaco editing, syntax highlighting, AI assistance | Compile/run (`javac`, `java`, `mvn`) via Local Agent; planned WASM adapter: CheerpJ / TeaVM |
| **C / C++ (`gcc` / `g++` / `clang`)** | Local Agent Only | Monaco editing, syntax highlighting, AI assistance | Compile/run via Local Agent; planned WASM adapter: Clang / WASI SDK |
| **PHP / Composer** | Local Agent Only | Monaco editing, syntax highlighting, AI assistance | Run via Local Agent; planned WASM adapter: `php-wasm` |
| **Go** | Local Agent Only | Monaco editing, syntax highlighting, AI assistance | Run via Local Agent; planned WASM adapter: TinyGo / Go WASI |
| **Rust (`rustc` / `cargo`)** | Local Agent Only | Monaco editing, syntax highlighting, AI assistance | Build/run via Local Agent; planned WASM adapter: `rustc` / WASI |

---

## 6. Tech Stack & Dependencies

- **Frontend Framework**: React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `motion`
- **Editor & Terminal**: `@monaco-editor/react`, `@xterm/xterm`, `@xterm/addon-fit`, `@xterm/addon-web-links`, `diff`
- **Browser Runtimes & Storage**: `@webcontainer/api`, Pyodide (lazy CDN runtime), `idb` (IndexedDB), `jszip`
- **Optional Cloud & Auth**: `firebase` (Firebase Auth + Cloud Firestore)
- **Optional Dev/Proxy Server & Edge Worker**: Express 4, `cookie-parser`, `dotenv`, `tsx`, `@google/genai`, Cloudflare Workers (`wrangler`)
- **Optional Local Runtime Agent**: Node.js ESM (`companion/pituli-agent.mjs`), `ws`, optional `node-pty`

---

## 7. Complete Project Structure

```text
.
├── index.html                          # SPA entry HTML (COEP crossorigin-safe fonts & metadata)
├── package.json                        # Scripts & dependencies
├── vite.config.ts                      # Vite build config + dev/preview COOP/COEP headers
├── tsconfig.json                       # TypeScript compiler configuration
├── server.ts                           # Dev & optional Node server (COOP/COEP, /api/ai, /api/github)
├── firebase.json                       # Firebase Hosting static config with COOP/COEP + SPA rewrites
├── firestore.rules                     # Hardened owner-only Firestore security rules
├── firestore.rules.test.ts             # Firestore security rules test suite
├── firebase-blueprint.json             # Firestore entity schemas & collection definitions
├── security_spec.md                    # Security rules specification
├── eslint.config.js                    # ESLint config (includes Firestore rules linting)
├── .env.example                        # Environment variable template
├── public/
│   └── _headers                        # Cloudflare Pages & Netlify COOP/COEP headers
├── cloudflare-worker/
│   ├── worker.js                       # Serverless /api/* proxy for static Cloudflare Pages deploys
│   └── wrangler.toml                   # Cloudflare Worker deployment config
├── companion/
│   ├── pituli-agent.mjs                # Optional loopback-only Local Runtime Agent (WS PTY + HTTP)
│   ├── package.json                    # Agent dependencies (ws, optional node-pty)
│   └── README.md                       # Local Runtime Agent usage guide
├── docs/
│   └── ARCHITECTURE_AND_PROJECT_REPORT.md
└── src/
    ├── main.tsx                        # React root mount
    ├── App.tsx                         # Top-level routing, project state, and modals
    ├── index.css                       # Global Tailwind v4 stylesheet
    ├── firebase.ts                     # Firebase Auth + Firestore initialization & error helpers
    ├── types/
    │   └── ide.ts                      # Shared TypeScript interfaces for IDE, AI, Git, & Cloud
    ├── data/
    │   └── templates.ts                # Starter templates (HTML+JS, React, Python, React+Vite, Node)
    ├── context/
    │   ├── AuthContext.tsx             # Firebase Google Auth (popup + COOP redirect fallback)
    │   ├── SettingsContext.tsx         # Editor preferences & BYOK AI provider config
    │   └── ToastContext.tsx            # Notification toast provider
    ├── utils/
    │   ├── language.ts                 # Language detection, path normalizer, manifest & script parser
    │   └── diagnostics.ts              # Compiler/runtime error parser & localhost port detector
    ├── services/
    │   ├── webContainerRuntime.ts      # Singleton @webcontainer/api manager & live FS sync
    │   ├── environmentManager.ts       # Project analyzer, lockfile detector, lifecycle state
    │   ├── runtimeRegistry.ts          # Modular multi-language runtime adapter registry
    │   ├── pyodideRunner.ts            # Browser Python 3 engine, micropip, & compatibility checker
    │   ├── terminalEngine.ts           # Browser shell & Local Agent WS/NDJSON client
    │   ├── previewBuilder.ts           # Static HTML/CSS/JS preview & isolated JS sandbox runner
    │   ├── aiService.ts                # BYOK direct browser providers + /api/ai/assist proxy client
    │   ├── localFs.ts                  # File System Access API & fallback folder loader
    │   ├── browserDb.ts                # IndexedDB workspace CRUD via idb
    │   ├── cloudFs.ts                  # Optional Firestore project, file, profile, & AI log sync
    │   ├── githubService.ts            # Public GitHub direct importer & optional OAuth client
    │   └── zipService.ts               # JSZip project archive import/export & file downloads
    └── components/
        ├── LandingPage.tsx             # Product landing page
        ├── Dashboard.tsx               # Workspace dashboard, templates, & project importers
        ├── AuthModal.tsx               # Google sign-in modal
        ├── ErrorBoundary.tsx           # Global React error boundary
        └── ide/
            ├── IDEWorkspace.tsx        # Main IDE shell, resizable panels, runtime & FS orchestration
            ├── CodeEditor.tsx          # Monaco Editor & DiffEditor with tabs & breadcrumbs
            ├── FileExplorer.tsx        # File tree, cross-file search, & package.json script runner
            ├── SourceControlPanel.tsx  # Local Git (via Agent) & GitHub remote panel
            ├── TerminalPanel.tsx       # Bottom workbench (Problems/Output/Terminal/Preview/Ports/Agent/Runtimes)
            ├── XTermTerminal.tsx       # xterm.js terminal bound to jsh PTY, browser shell, or Agent PTY
            ├── AIAssistantPanel.tsx    # AI chat, context toggle, diff review & command approval cards
            ├── SettingsModal.tsx       # Editor, AI & API Key (BYOK), Privacy, Account, & Shortcuts
            └── GitHubModal.tsx         # Public/private repo import & authenticated file commit modal
```

---

## 8. API Endpoints & Local Agent Protocol

### 8.1 Optional Backend / Serverless Routes (`server.ts` & `cloudflare-worker/worker.js`)
Pituli's editor, browser runtimes, IndexedDB storage, Local Folder mode, ZIP tools, public GitHub imports, and BYOK AI work **without** running a custom backend. When using the built-in server or Cloudflare Worker, the following routes are exposed:

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/health` | Returns server mode and whether default AI / optional GitHub OAuth credentials are configured |
| `POST /api/ai/assist` | Rate-limited (80 req / 15 min per IP) server-side AI proxy supporting Markdown chat and structured JSON diff/command proposals |
| `GET /api/github/config` | Reports whether optional GitHub OAuth is configured and its callback URL |
| `GET /api/github/auth/url` | Generates a CSRF-protected OAuth state and GitHub authorization URL |
| `GET /auth/github/callback` | Exchanges OAuth code for token, stores session strictly in memory with `HttpOnly; Secure; SameSite=None; Partitioned` cookie, notifies opener window |
| `GET /api/github/status` | Checks authenticated GitHub session |
| `POST /api/github/logout` | Revokes in-memory GitHub session and clears cookie |
| `GET /api/github/repos` | Lists the authenticated user's repositories (including private repos) |
| `POST /api/github/import` | Imports repository tree and text files (up to 60 files, 150 KB each) |
| `POST /api/github/commit` | Commits and pushes an edited file back to GitHub (`PUT /contents/:path`) |

### 8.2 Optional Local Runtime Agent (`companion/pituli-agent.mjs`)
Runs locally on `127.0.0.1:<port>` (default `43120`) and prints a fresh random 48-character pairing token on startup:
- `GET /health` — Verifies pairing token and reports OS platform, Node version, workspace root, and PTY capability.
- `WS /ws/pty` — Authenticated interactive PTY session (token passed via `Sec-WebSocket-Protocol: pituli-token.<token>`).
- `POST /exec` & `POST /exec-stream` — Working directory updates and live NDJSON stdout/stderr/exit/port streaming (`shell: false`).
- `GET /runtimes` — Probes installed local compilers/runtimes (`node`, `tsc`, `python3`, `javac`, `gcc`, `php`, `go`, `rustc`).
- `GET /git/status`, `GET /git/diff`, `POST /git/commit` — Local Git integration scoped to the authorized workspace root.

---

## 9. Database Schema & Access Control

Optional Cloud Workspaces use Cloud Firestore (`firebase-blueprint.json` + `firestore.rules`):

- **`/users/{userId}`**: Private user profile (`uid`, `displayName`, `email`, `photoURL`, `plan`, `aiRequestsToday`, `aiRequestsDate`, `totalAiRequests`, timestamps). Readable/writable strictly by `request.auth.uid == userId`.
- **`/projects/{projectId}`**: Cloud project metadata (`id`, `ownerId`, `name`, `description`, `template`, `fileCount`, `githubRepo`, timestamps). Enforces strict owner-only read/write (`resource.data.ownerId == request.auth.uid`) and prevents ownership reassignment.
- **`/projects/{projectId}/files/{fileId}`**: Source code files (`id`, `projectId`, `ownerId`, `path`, `name`, `language`, `content` max 200 KB, timestamps) isolated to the owning user.
- **`/aiLogs/{logId}`**: Immutable per-user AI usage audit logs (`ownerId`, `action`, `model`, `filePath`, `promptChars`, `createdAt`) — `create` & `read` only by owner, no `update` or `delete`.

---

## 10. Security & Privacy Architecture

- **No Auto-Execution of Untrusted Code**: Imported projects never trigger automatic `npm install`, `preinstall`/`postinstall`, or `dev` scripts. Every install, script, or AI-suggested command requires an explicit user click.
- **Filesystem Path Confinement**: `sanitizeContainerPath` rejects `..`, `.` traversal, and null bytes before mounting or writing into WebContainers; the Local Runtime Agent enforces `path.resolve` confinement inside `--root`.
- **Cross-Origin Isolation (`COOP` / `COEP`) Compatibility**:
  - Serves `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on frontend routes while excluding `/auth/github/callback` so OAuth popups keep working.
  - External Google Fonts include `crossorigin="anonymous"`.
  - `AuthContext.tsx` catches COOP popup restrictions and falls back seamlessly to `signInWithRedirect` + `getRedirectResult`.
- **API Key & Credential Boundaries**:
  - Server-side `GEMINI_API_KEY` and optional `GITHUB_CLIENT_SECRET` never enter browser bundles.
  - User-provided BYOK API keys stay strictly on the user's device (optional memory-only mode when **Save API key in this browser** is unchecked) and are sent directly to the chosen AI provider.
  - Custom AI endpoint URLs are restricted strictly to `https://` or local loopback (`http://localhost`, `http://127.0.0.1`).
- **Local Agent Hardening**: Binds exclusively to `127.0.0.1`, verifies the 48-char random session token with `crypto.timingSafeEqual`, validates `Origin`, and spawns non-PTY commands with `shell: false`.

---

## 11. Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl / Cmd + S` | Save active file (and immediately flush to browser container for HMR) |
| `Ctrl / Cmd + Enter` | Run active file or project dev server |
| `Ctrl / Cmd + B` | Toggle File Explorer / Search / Source Control sidebar |
| `Ctrl / Cmd + J` or `` Ctrl / Cmd + ` `` | Toggle bottom workbench (Terminal / Preview / Problems / Output) |
| `Ctrl / Cmd + I` | Toggle AI Assistant panel |
| `Ctrl + C` (in terminal) | Stop active running process |
| `Ctrl + L` (in terminal) | Clear active terminal buffer |

---

## 12. Local Development & Setup

### Prerequisites
- Node.js 20+ and `npm`

### Run Locally
```bash
git clone https://github.com/shibbuxde/fb5.git
cd fb5
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:3000` in a standalone browser tab (Chrome, Edge, or Firefox).

### Environment Variables (`.env.example`)
- `GEMINI_API_KEY` — Optional; enables the built-in default AI proxy (`/api/ai/assist`). Users can also supply their own API keys via **Settings -> AI & API Key**.
- `APP_URL` — Optional; public base URL used for OAuth callbacks.
- `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` — Optional; only needed for private GitHub repo access and commit/push via OAuth. Public repo imports work without these.
- `VITE_WEBCONTAINER_API_KEY` — Optional; required only if deploying WebContainers under a commercial StackBlitz Enterprise license.

### Run Optional Local Runtime Agent (for Native Compilers & Local Git)
```bash
cd companion
npm install
node pituli-agent.mjs --root /path/to/your/project --port 43120
```
Copy the printed 48-character pairing token into **IDE -> Terminal -> Local Agent**.

---

## 13. Static-First Production Deployment Guide

Build the static frontend bundle (`dist/`):
```bash
npm run build
```
Vite automatically copies `public/_headers` into `dist/_headers`.

### Option A: Cloudflare Pages + Optional Cloudflare Worker (Recommended)
1. Connect the repository to **Cloudflare Pages** with build command `npm run build` and output directory `dist`.
2. `dist/_headers` automatically applies the `COOP: same-origin` and `COEP: require-corp` headers required for the browser Node.js runtime.
3. Optionally deploy `cloudflare-worker/worker.js` on `/api/*` for the default AI proxy:
   ```bash
   cd cloudflare-worker
   wrangler secret put GEMINI_API_KEY
   wrangler deploy
   ```

### Option B: Firebase Hosting + Firestore
1. Run `npm run build`.
2. `firebase.json` is preconfigured with `public: "dist"`, SPA rewrites, and COOP/COEP headers.
3. Deploy hosting and rules:
   ```bash
   firebase deploy
   ```

### Option C: Netlify / Vercel
- **Netlify**: Deploy `dist/` directly (`dist/_headers` configures COOP/COEP automatically).
- **GitHub Pages Note**: GitHub Pages does not natively support custom HTTP response headers (`COOP`/`COEP`) without a service-worker workaround, so Cloudflare Pages, Firebase Hosting, or Netlify is recommended for full WebContainer support.

### Option D: Full-Stack Node Server
```bash
npm run build
NODE_ENV=production npm start
```

---

## 14. Testing & Verification

```bash
# 1. TypeScript typechecking
npm run lint

# 2. Production static build
npm run build

# 3. Firestore security rules validation
npm run lint:rules
```

### Recommended End-to-End Manual Browser Verification
1. Open Pituli in a standalone HTTPS or `http://localhost:3000` browser tab.
2. Create or open the **React + Vite** project template (or import a Vite/React ZIP or GitHub repository).
3. Verify `package.json` is detected and click **Install Dependencies** (`npm install`).
4. Run `npm run dev` and confirm the live preview URL loads in the Preview pane.
5. Edit `src/App.jsx` and confirm Vite HMR updates the Live Preview without full reload.
6. Run `npm run build` and confirm the production bundle builds inside the container.
7. Run an invalid command (e.g., `npm run missing`) and confirm genuine stderr output and a non-zero exit code.

---

## 15. Licensing & Infrastructure Cost Analysis

- **Static Hosting & Core Stack**: React, Vite, Tailwind CSS, Monaco Editor, `xterm.js`, Pyodide (MPL-2.0), IndexedDB, and JSZip are open-source and run at **$0/month** on Cloudflare Pages or Firebase Hosting free tiers.
- **WebContainers (`@webcontainer/api`) Licensing**:
  - **Prototypes, Academic Projects, Personal & Open-Source Use**: Free without a commercial license.
  - **Commercial / Production SaaS**: StackBlitz requires a **paid commercial Enterprise license** (custom quote + `configureAPIKey`) when serving paying customers or commercial users in production.
  - **Budget-Friendly SaaS Migration Path**: Because Pituli isolates execution behind `src/services/runtimeRegistry.ts`, a commercial SaaS rollout can either license WebContainers Enterprise, rely on static browser preview + free Local Runtime Agent on the free tier, or attach scale-to-zero remote microVMs (e.g., Fly Machines, Cloudflare Containers, or E2B) exclusively for paid plans.

---

## 16. Future Scope & Roadmap

1. **WebAssembly Multi-Language Toolchains**: Plug real tested WASM compilers/interpreters into `runtimeRegistry.ts` for C/C++ (Clang/WASI), PHP (`php-wasm`), Go (TinyGo/WASI), Rust (`rustc`/WASI), and Java (CheerpJ/TeaVM) so more languages execute zero-setup in the browser.
2. **Additional Package Managers**: First-class `pnpm` and `yarn` execution flows alongside `npm` with automatic lockfile-aware installs and dependency caching across sessions.
3. **In-Browser Git Engine**: Integrate `isomorphic-git` for full branch switching, staging, local commits, diffs, and history graphs even without pairing the Local Runtime Agent.
4. **Interactive Visual Debugger (DAP)**: Breakpoints, call stack inspection, watch expressions, and step-over/step-into debugging inside Monaco Editor for Node.js and Python.
5. **Real-Time Collaborative Editing**: CRDT-based (`Yjs` / WebRTC or WebSockets) multi-cursor collaboration, shared terminal sessions, and team workspaces with role-based permissions.
6. **Offline Progressive Web App (PWA)**: Service-worker asset caching for offline editing of Browser and Local Folder workspaces.
7. **Plugin & Theme Ecosystem**: Custom color themes, snippet packs, linter plugins, and LSP (Language Server Protocol) integrations for richer autocomplete and refactoring across languages.
8. **SaaS Readiness**: Usage quotas, Stripe subscription billing, team project sharing, audit logs, and optional on-demand cloud container tiers for heavy backend/Docker/GPU workloads.

---

**Author**: Shibbux  
**Project**: Pituli Online Development Environment
