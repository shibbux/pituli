import type { ProjectFile } from '../types/ide';

const CONSOLE_BRIDGE_SCRIPT = `<script>
(function() {
  const send = (level, args) => {
    try {
      const formatted = args.map((arg) => {
        if (typeof arg === 'string') return arg;
        try { return JSON.stringify(arg, null, 2); } catch { return String(arg); }
      }).join(' ');
      window.parent.postMessage({ source: 'pituli-sandbox', level, text: formatted }, '*');
    } catch {}
  };
  const origLog = console.log;
  const origWarn = console.warn;
  const origError = console.error;
  console.log = (...a) => { origLog.apply(console, a); send('stdout', a); };
  console.warn = (...a) => { origWarn.apply(console, a); send('info', a); };
  console.error = (...a) => { origError.apply(console, a); send('stderr', a); };
  window.addEventListener('error', (e) => {
    send('stderr', [e.message + (e.lineno ? ' (line ' + e.lineno + ')' : '')]);
  });
  window.addEventListener('unhandledrejection', (e) => {
    send('stderr', ['Unhandled Promise Rejection: ' + (e.reason?.message || String(e.reason))]);
  });
})();
</script>`;

/**
 * Bundles project HTML/CSS/JS files into a single self-contained srcdoc string
 * for safe sandboxed iframe execution without any remote server.
 */
export function buildSandboxedPreviewHtml(files: ProjectFile[]): string {
  const htmlFile =
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('.html'));

  const fileMap = new Map<string, ProjectFile>();
  for (const f of files) {
    fileMap.set(f.path.replace(/^\.\//, ''), f);
    fileMap.set(f.name, f);
  }

  if (!htmlFile) {
    const css = files.filter((f) => f.language === 'css').map((f) => f.content).join('\n');
    const js = files.filter((f) => f.language === 'javascript').map((f) => f.content).join('\n');
    return `<!doctype html><html><head><meta charset="utf-8">${CONSOLE_BRIDGE_SCRIPT}<style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;padding:24px;}${css}</style></head><body><div id="root"><h3>JavaScript Sandbox Output</h3><p style="color:#94a3b8;font-size:13px;">Console logs appear in the Pituli Terminal panel below.</p></div><script>${js}</script></body></html>`;
  }

  let html = htmlFile.content;

  // Inline local <link rel="stylesheet" href="...">
  html = html.replace(
    /<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
    (match, href: string) => {
      if (/^https?:\/\//i.test(href)) return match;
      const clean = href.replace(/^\.\//, '');
      const target = fileMap.get(clean);
      return target ? `<style>\n${target.content}\n</style>` : match;
    }
  );

  // Inline local <script ... src="..."> (preserving type="text/babel" if present)
  html = html.replace(
    /<script([^>]*)\ssrc=["']([^"']+)["']([^>]*)><\/script>/gi,
    (match, before: string, src: string, after: string) => {
      if (/^https?:\/\//i.test(src)) return match;
      const clean = src.replace(/^\.\//, '');
      const target = fileMap.get(clean);
      if (!target) return match;
      const attrs = `${before}${after}`;
      return `<script${attrs}>\n${target.content}\n</script>`;
    }
  );

  // Inject console bridge into <head> or top of document
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${CONSOLE_BRIDGE_SCRIPT}`);
  } else {
    html = `${CONSOLE_BRIDGE_SCRIPT}\n${html}`;
  }

  return html;
}

/**
 * Runs standalone JavaScript inside an ephemeral sandboxed iframe and resolves console output.
 */
export function runJavaScriptInSandbox(code: string): Promise<{ logs: Array<{ level: 'stdout' | 'stderr' | 'info'; text: string }> }> {
  return new Promise((resolve) => {
    const logs: Array<{ level: 'stdout' | 'stderr' | 'info'; text: string }> = [];
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.style.display = 'none';

    const runId = `jsrun_${Math.random().toString(36).slice(2, 10)}`;
    const cleanup = () => {
      window.removeEventListener('message', onMsg);
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    };

    const timer = setTimeout(() => {
      cleanup();
      resolve({ logs });
    }, 1200);

    const onMsg = (event: MessageEvent) => {
      if (event.data?.runId !== runId) return;
      if (event.data.done) {
        clearTimeout(timer);
        cleanup();
        resolve({ logs });
        return;
      }
      logs.push({ level: event.data.level || 'stdout', text: String(event.data.text ?? '') });
    };

    window.addEventListener('message', onMsg);
    const escapedCode = code.replace(/<\/script>/gi, '<\\/script>');
    iframe.srcdoc = `<!doctype html><html><body><script>
      (async function() {
        const post = (level, text) => parent.postMessage({ runId: ${JSON.stringify(runId)}, level, text }, '*');
        const fmt = (args) => args.map(a => typeof a === 'string' ? a : (function(){ try { return JSON.stringify(a, null, 2); } catch { return String(a); } })()).join(' ');
        console.log = (...a) => post('stdout', fmt(a));
        console.warn = (...a) => post('info', fmt(a));
        console.error = (...a) => post('stderr', fmt(a));
        try {
          const fn = new Function(${JSON.stringify(escapedCode)});
          const ret = await fn();
          if (ret !== undefined) post('stdout', fmt([ret]));
        } catch (err) {
          post('stderr', err && err.stack ? err.stack : String(err));
        } finally {
          parent.postMessage({ runId: ${JSON.stringify(runId)}, done: true }, '*');
        }
      })();
    </script></body></html>`;

    document.body.appendChild(iframe);
  });
}
