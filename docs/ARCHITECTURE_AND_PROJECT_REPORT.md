# Pituli — Architecture & Project Documentation

**Product:** Pituli — Static-First AI-Powered Online IDE  
**Developer:** Built by Shibbux

## 1. Executive Summary
Pituli is a static-first, AI-powered online IDE designed to prove that modern developer tooling can deliver VS Code-grade editing, an `xterm.js` integrated terminal, Gemini AI diff reviews, and browser-native execution while keeping infrastructure costs near **$0/month** and preserving developer code privacy.

---

## 2. Architecture Separation: Static Frontend vs. Cloud Services

| Layer | Components | Runtime Location | Infrastructure Cost |
| :--- | :--- | :--- | :--- |
| **Static Core** | React + Vite + Tailwind + Monaco Editor + DiffEditor + xterm.js + JSZip | User Browser (CDN static files) | $0 (Cloudflare Pages / Firebase Hosting) |
| **Local Storage** | Mode A (File System Access API + iframe fallback) & Mode B (IndexedDB) | User Device | $0 |
| **Browser Execution** | Browser Shell (`ls/cd/cat/grep/touch/rm`), Sandboxed iframe Web Preview, JS Sandbox, Pyodide Python WASM | User Browser | $0 |
| **Local Native CLI** | Optional `companion/pituli-agent.mjs` (`127.0.0.1` only, streaming NDJSON `/exec-stream`) | User Computer | $0 |
| **Managed Auth & Cloud DB** | Firebase Auth (Google) + Cloud Firestore (`users`, `projects`, `files`, `aiLogs`) | Firebase Spark Plan | $0 within free tier |
| **Thin Serverless Proxy** | `/api/ai/assist` (Gemini SDK) & optional `/api/github/*` (OAuth + REST) | Node proxy (`server.ts`) or Cloudflare Worker | $0 within free tier |

---

## 3. Integrated Terminal Architecture (`xterm.js`)
Pituli's bottom workbench implements a real multi-session terminal inspired by VS Code using `@xterm/xterm`, `@xterm/addon-fit`, and `@xterm/addon-web-links` with **zero hardcoded or fake responses**:

1. **Browser Shell Sessions (`browser-sh`)**:
   - Executes real workspace commands directly against the live `ProjectFile[]` tree (`ls`, `cd`, `pwd`, `cat`, `head`, `tail`, `wc`, `grep`, `touch`, `mkdir`, `rm`, `open`, `preview`).
   - Executes real JavaScript (`node <file.js>`, `node -e`, `js <expr>`) in an isolated sandboxed iframe and real Python 3 (`python <file.py>`, `python -c`, `py <expr>`) via lazy-loaded Pyodide CPython WebAssembly.
   - Transparently detects native OS commands (`git`, `npm`, `gcc`, `javac`, `php`, etc.) and guides the developer to pair the optional Local Runtime Agent rather than simulating fake output.
2. **Local Runtime Agent Sessions (`local-agent`)**:
   - Pairs with `companion/pituli-agent.mjs` running strictly on `127.0.0.1`.
   - Streams live `stdout`/`stderr` chunks over NDJSON (`POST /exec-stream`) straight into `xterm.js` and supports `Ctrl+C` process termination via `AbortController` (`SIGTERM` on the local child process).

---

## 4. Database Evaluation: Firebase vs. Supabase
- **Selected:** **Firebase Auth + Cloud Firestore**
- **Rationale:**
  1. **No Inactivity Pauses:** Supabase's free tier pauses projects after 7 days of inactivity; Firebase Spark projects remain available continuously for student demos and intermittent SaaS users.
  2. **Hierarchical Fit:** Cloud workspaces map naturally to `projects/{projectId}/files/{fileId}` subcollections, avoiding Firestore's 1 MB per-document limit while scaling cleanly.
  3. **Zero Backend CRUD:** Static frontends authenticate and sync directly via client SDKs gated by declarative Firestore Security Rules.

---

## 5. Execution Engine & Licensing Evaluation
- **WebContainers (StackBlitz):** Evaluated and intentionally **excluded** from the default stack because:
  1. Commercial / SaaS usage requires a commercial StackBlitz license.
  2. Cross-origin isolation headers (`COOP`/`COEP`) conflict with third-party OAuth popups and standard iframe embeds.
- **Selected Open-Source Engines:**
  - **`xterm.js` (MIT)** for VS Code-grade terminal rendering, ANSI formatting, resize fitting, and clickable links.
  - **Sandboxed `iframe` (`allow-scripts allow-modals`)** for HTML/CSS/JS/React preview.
  - **Pyodide (MPL-2.0)** for real CPython execution in WebAssembly.
  - **Optional Pituli Local Runtime Agent (MIT)** for native Node.js, npm, Git, Java, C, and C++ workflows on the developer's own hardware.

---

## 6. Security & Privacy Architecture
1. **Zero Client-Side Secret Exposure:** `GEMINI_API_KEY` and optional `GITHUB_CLIENT_SECRET` exist exclusively on the server/worker (`process.env`).
2. **Explicit AI Context Authorization:** Local and browser files are only included in AI prompts when the user enables Workspace Context Authorization.
3. **Human-in-the-Loop Diff Review:** AI cannot silently overwrite user code; every modification opens in Monaco's DiffEditor for explicit approval.
4. **Eight Pillars Firestore Security Rules:** Default-deny catch-all, verified-user write gates, owner-only PII isolation, Master Gate parent ownership checks, action-based `affectedKeys().hasOnly(...)` update gates, and server-timestamp enforcement.
5. **Local Runtime Agent Hardening:** Loopback-only (`127.0.0.1`), random 48-char pairing token verified with `crypto.timingSafeEqual`, strict Origin allowlist, `path.resolve` root confinement, and `spawn(..., { shell: false })` command allowlist.
