import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Cloud,
  Code2,
  Download,
  FileCode2,
  FolderOpen,
  GitBranch,
  Globe,
  HardDrive,
  Keyboard,
  Laptop,
  Moon,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  Zap,
} from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { canUseDirectFileSystemAccess, isRunningInCrossOriginIframe } from '../services/localFs';

interface LandingPageProps {
  onOpenDashboard: () => void;
  onOpenLocalFolder: () => void;
  onLaunchStarter: (template: 'html-js' | 'python' | 'react') => void;
}

const HERO_TABS = [
  { id: 'ide', label: 'Code & Preview' },
  { id: 'diff', label: 'AI Diff Review' },
  { id: 'terminal', label: 'Integrated Terminal' },
] as const;

const TERMINAL_SCREEN_TABS = [
  { id: 'shell', label: 'Workspace Shell' },
  { id: 'python', label: 'Run Python & JS' },
  { id: 'agent', label: 'Local CLI Agent' },
] as const;

const SUPPORTED_LANGUAGES = [
  'HTML', 'CSS', 'JavaScript', 'TypeScript', 'React JSX', 'Python',
  'JSON', 'Markdown', 'Java', 'C', 'C++', 'PHP', 'SQL', 'YAML', 'Shell',
];

export function LandingPage({
  onOpenDashboard,
  onOpenLocalFolder,
  onLaunchStarter,
}: LandingPageProps) {
  const { settings, toggleTheme } = useSettings();
  const [heroScreen, setHeroScreen] = useState<'ide' | 'diff' | 'terminal'>('ide');
  const [diffApplied, setDiffApplied] = useState(false);
  const [terminalScreen, setTerminalScreen] = useState<'shell' | 'python' | 'agent'>('shell');

  const directFsReady = canUseDirectFileSystemAccess();
  const inEmbeddedIframe = isRunningInCrossOriginIframe();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/90 bg-slate-50/90 dark:bg-[#0B0F17]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            Pituli
          </a>

          {/* Zone 2: 4 Single-line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400">
            <a href="#features" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#ai-diffs" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              AI Assistant
            </a>
            <a href="#terminal" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Terminal
            </a>
            <a href="#workspaces" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Workspaces
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenDashboard}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              Open Workspace
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-4">
                Built by Shibbux · Browser Code Editor, Terminal &amp; AI Diff Review
              </p>

              <h1
                style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.45rem)' }}
                className="font-display font-bold tracking-tight leading-[1.08] text-balance text-slate-900 dark:text-white mb-5"
              >
                Write, run, and ship code right in your browser.
              </h1>

              <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed mb-8">
                Pituli gives you a full desktop-grade coding workspace wherever you open a tab. Edit local folders on your PC, run JavaScript and Python in the integrated terminal, preview web apps live, review AI code edits line by line, and push to GitHub.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap"
                >
                  Launch Pituli IDE
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onOpenLocalFolder}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-4 h-4" />
                  Open Local Folder
                </button>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle color theme"
                  className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400"
                >
                  {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>

              <div className="mt-7 pt-5 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                <span>No account required</span>
                <span aria-hidden="true">·</span>
                <span>
                  {directFsReady
                    ? 'Direct local folder editing ready'
                    : inEmbeddedIframe
                      ? 'Safe local folder reader ready'
                      : 'Local folder & ZIP import ready'}
                </span>
                <span aria-hidden="true">·</span>
                <span>15+ languages</span>
              </div>
            </div>

            {/* Dominant Visual Anchor: Interactive Pituli Workspace Screenshot */}
            <div className="lg:col-span-7 flex">
              <div className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0B0F17] text-slate-100 overflow-hidden flex flex-col">
                {/* Authentic Pituli IDE Top Bar */}
                <div className="px-3.5 py-2.5 border-b border-slate-800 bg-[#0D121D] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <span className="font-display font-bold text-white">Pituli</span>
                    <span className="text-slate-600">/</span>
                    <span className="font-mono text-slate-300 truncate">focus-sprint-app</span>
                  </div>
                  <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#090D14] border border-slate-800 text-[11px]">
                    {HERO_TABS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setHeroScreen(t.id)}
                        className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                          heroScreen === t.id
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Screenshot Viewport */}
                <div className="flex-1 min-h-[340px] flex overflow-hidden font-mono text-xs">
                  {/* Mini File Explorer */}
                  <div className="w-40 hidden sm:flex flex-col border-r border-slate-800 bg-[#0E1420] p-2.5 text-[11px] shrink-0">
                    <p className="text-slate-500 font-sans font-medium mb-2 px-1">Explorer</p>
                    <div className="space-y-1">
                      <div className={`px-2 py-1 rounded ${heroScreen === 'ide' ? 'bg-blue-600/20 text-blue-300' : 'text-slate-400'}`}>
                        index.html
                      </div>
                      <div className="px-2 py-1 rounded text-slate-400">styles.css</div>
                      <div className={`px-2 py-1 rounded ${heroScreen === 'diff' ? 'bg-blue-600/20 text-blue-300' : 'text-slate-400'}`}>
                        src/latency.ts
                      </div>
                      <div className={`px-2 py-1 rounded ${heroScreen === 'terminal' ? 'bg-blue-600/20 text-blue-300' : 'text-slate-400'}`}>
                        analytics.py
                      </div>
                      <div className="px-2 py-1 rounded text-slate-500">README.md</div>
                    </div>
                  </div>

                  {/* Active Screenshot Screen */}
                  {heroScreen === 'ide' && (
                    <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-w-0">
                      <div className="md:col-span-7 p-4 leading-6 overflow-x-auto border-b md:border-b-0 md:border-r border-slate-800">
                        <div className="flex items-center justify-between text-[11px] text-slate-400 pb-2 mb-3 border-b border-slate-800/80">
                          <span>index.html</span>
                          <span className="text-emerald-400">Saved</span>
                        </div>
                        <div className="space-y-0.5 text-[11.5px]">
                          <div><span className="inline-block w-6 text-slate-600 select-none">1</span><span className="text-blue-400">&lt;main</span> <span className="text-cyan-300">class</span>=<span className="text-amber-300">&quot;timer-card&quot;</span><span className="text-blue-400">&gt;</span></div>
                          <div><span className="inline-block w-6 text-slate-600 select-none">2</span>  <span className="text-blue-400">&lt;h1&gt;</span>Focus Sprint<span className="text-blue-400">&lt;/h1&gt;</span></div>
                          <div><span className="inline-block w-6 text-slate-600 select-none">3</span>  <span className="text-blue-400">&lt;div</span> <span className="text-cyan-300">id</span>=<span className="text-amber-300">&quot;clock&quot;</span><span className="text-blue-400">&gt;</span>25:00<span className="text-blue-400">&lt;/div&gt;</span></div>
                          <div><span className="inline-block w-6 text-slate-600 select-none">4</span>  <span className="text-blue-400">&lt;div</span> <span className="text-cyan-300">class</span>=<span className="text-amber-300">&quot;controls&quot;</span><span className="text-blue-400">&gt;</span></div>
                          <div><span className="inline-block w-6 text-slate-600 select-none">5</span>    <span className="text-blue-400">&lt;button</span> <span className="text-cyan-300">id</span>=<span className="text-amber-300">&quot;start&quot;</span><span className="text-blue-400">&gt;</span>Start<span className="text-blue-400">&lt;/button&gt;</span></div>
                          <div><span className="inline-block w-6 text-slate-600 select-none">6</span>    <span className="text-blue-400">&lt;button</span> <span className="text-cyan-300">id</span>=<span className="text-amber-300">&quot;reset&quot;</span><span className="text-blue-400">&gt;</span>Reset<span className="text-blue-400">&lt;/button&gt;</span></div>
                          <div><span className="inline-block w-6 text-slate-600 select-none">7</span>  <span className="text-blue-400">&lt;/div&gt;</span></div>
                          <div><span className="inline-block w-6 text-slate-600 select-none">8</span><span className="text-blue-400">&lt;/main&gt;</span></div>
                        </div>
                      </div>
                      <div className="md:col-span-5 p-4 bg-[#0F172A] flex flex-col justify-between font-sans">
                        <div className="flex items-center justify-between text-[11px] text-slate-400 pb-2 border-b border-slate-800">
                          <span className="inline-flex items-center gap-1"><Globe className="w-3 h-3 text-blue-400" /> Live Preview</span>
                          <span className="font-mono text-[10px]">Desktop</span>
                        </div>
                        <div className="my-auto py-4 text-center space-y-3">
                          <p className="text-xs text-slate-400">Focus Sprint</p>
                          <p className="font-mono text-3xl font-bold tracking-wider text-white tabular-nums">25:00</p>
                          <div className="flex items-center justify-center gap-2">
                            <span className="px-3 py-1 rounded bg-blue-600 text-white text-[11px] font-medium">Start</span>
                            <span className="px-3 py-1 rounded bg-slate-800 text-slate-300 text-[11px]">Reset</span>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-emerald-400">
                          [preview] Focus Timer initialized.
                        </div>
                      </div>
                    </div>
                  )}

                  {heroScreen === 'diff' && (
                    <div className="flex-1 p-4 flex flex-col justify-between overflow-x-auto">
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 pb-2 mb-3 border-b border-slate-800">
                          <span>src/latency.ts — AI Diff Review</span>
                          <span className="text-emerald-400">+3 / -2 lines</span>
                        </div>
                        <div className="space-y-1 text-[11.5px] leading-6">
                          <div className="text-slate-400"><span className="inline-block w-5 text-slate-600">1</span>export function calcP95(samples: number[]): number {'{'}</div>
                          <div className="bg-emerald-500/15 text-emerald-300 px-1 rounded"><span className="inline-block w-5 text-emerald-500">+</span>  if (samples.length === 0) return 0;</div>
                          <div className="bg-rose-500/15 text-rose-300 px-1 rounded line-through opacity-80"><span className="inline-block w-5 text-rose-500">-</span>  const sorted = samples.sort();</div>
                          <div className="bg-emerald-500/15 text-emerald-300 px-1 rounded"><span className="inline-block w-5 text-emerald-500">+</span>  const sorted = [...samples].sort((a, b) =&gt; a - b);</div>
                          <div className="bg-rose-500/15 text-rose-300 px-1 rounded line-through opacity-80"><span className="inline-block w-5 text-rose-500">-</span>  return sorted[Math.floor(sorted.length * 0.95)];</div>
                          <div className="bg-emerald-500/15 text-emerald-300 px-1 rounded"><span className="inline-block w-5 text-emerald-500">+</span>  const i = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);</div>
                          <div className="bg-emerald-500/15 text-emerald-300 px-1 rounded"><span className="inline-block w-5 text-emerald-500">+</span>  return sorted[i];</div>
                          <div className="text-slate-400"><span className="inline-block w-5 text-slate-600">7</span>{'}'}</div>
                        </div>
                      </div>
                      <div className="pt-3 mt-3 border-t border-slate-800 flex items-center justify-between gap-2 font-sans text-xs">
                        <span className="text-slate-400">Fixes numeric sort bug and empty input guard.</span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-medium shrink-0">
                          <Check className="w-3 h-3" /> Approve &amp; Apply
                        </span>
                      </div>
                    </div>
                  )}

                  {heroScreen === 'terminal' && (
                    <div className="flex-1 p-4 flex flex-col justify-between overflow-x-auto bg-[#090D14]">
                      <div className="space-y-1.5 text-[11.5px] leading-relaxed">
                        <div className="text-cyan-400 font-semibold">Pituli Integrated Terminal <span className="text-slate-500 font-normal">— Built by Shibbux</span></div>
                        <div><span className="text-blue-400 font-semibold">pituli</span>:<span className="text-cyan-300">~</span>$ ls</div>
                        <div className="text-slate-300"><span className="text-blue-400 font-semibold">src/</span>   index.html   styles.css   analytics.py   README.md</div>
                        <div><span className="text-blue-400 font-semibold">pituli</span>:<span className="text-cyan-300">~</span>$ python analytics.py</div>
                        <div className="text-slate-300">API Latency Summary (ms):</div>
                        <div className="text-emerald-300">  mean: 21.388 | median: 19.65 | std_dev: 4.19</div>
                        <div className="text-slate-500">Completed in 14ms</div>
                        <div><span className="text-blue-400 font-semibold">pituli</span>:<span className="text-cyan-300">~</span>$ grep &quot;calcP95&quot; src/latency.ts</div>
                        <div><span className="text-purple-400">src/latency.ts</span>:<span className="text-emerald-400">1</span>: export function calcP95(samples: number[])</div>
                        <div><span className="text-blue-400 font-semibold">pituli</span>:<span className="text-cyan-300">~</span>$ <span className="inline-block w-1.5 h-3.5 bg-blue-400 align-middle" /></div>
                      </div>
                      <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] font-sans text-slate-500">
                        <span>Multi-session terminal · Tab autocomplete · History</span>
                        <span className="font-mono text-emerald-400">browser-sh</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Strip inside Hero Preview */}
                <div className="px-4 py-2.5 border-t border-slate-800 bg-[#111827] flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="text-slate-400">
                    Try a live workspace in one click — no setup needed.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onLaunchStarter('html-js')}
                      className="px-2.5 py-1 rounded border border-slate-700 hover:bg-slate-800 text-slate-200 font-medium whitespace-nowrap"
                    >
                      Try HTML/JS
                    </button>
                    <button
                      type="button"
                      onClick={() => onLaunchStarter('python')}
                      className="px-2.5 py-1 rounded border border-slate-700 hover:bg-slate-800 text-slate-200 font-medium whitespace-nowrap"
                    >
                      Try Python
                    </button>
                    <button
                      type="button"
                      onClick={() => onLaunchStarter('react')}
                      className="px-2.5 py-1 rounded border border-slate-700 hover:bg-slate-800 text-slate-200 font-medium whitespace-nowrap"
                    >
                      Try React
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Core Powers Snapshot Strip */}
          <div className="mt-14 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-xs text-slate-500 mb-1">Instant Editing</p>
              <p className="text-xl font-display font-bold">15+ Languages</p>
              <p className="text-xs text-slate-500 mt-1">Syntax highlighting, code folding, minimap, and cross-file search</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Run Code Live</p>
              <p className="text-xl font-display font-bold">Web, JS &amp; Python</p>
              <p className="text-xs text-slate-500 mt-1">Instant HTML/React preview, JavaScript sandbox, and Python runner</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Safe AI Workflow</p>
              <p className="text-xl font-display font-bold">Visual Diff Review</p>
              <p className="text-xs text-slate-500 mt-1">Every AI suggestion opens side-by-side before touching your code</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Real Terminal</p>
              <p className="text-xl font-display font-bold">Shell + Local Agent</p>
              <p className="text-xs text-slate-500 mt-1">Multi-tab terminal with workspace shell and optional native CLI bridge</p>
            </div>
          </div>
        </section>

        {/* Section 1: Pro Code Editor + Cross-File Search Screenshot */}
        <section id="features" className="border-t border-slate-200 dark:border-slate-800/80 py-20 bg-white dark:bg-[#0D131F]">
          <div className="max-w-7xl mx-auto px-6 space-y-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-5 space-y-5">
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">01. Professional Code Editor</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                  Everything you expect from a desktop IDE, right inside your tab.
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                  Switch between open files in tabs, fold blocks, jump straight to matches across your entire workspace, format messy code in one click, and customize font size, tab size, word wrap, minimap, and Light/Dark themes.
                </p>
                <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>Multi-tab editing, breadcrumb navigation, and full file tree management</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>Instant search across every file in your project with line jump</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>One-click code formatting, auto-save, and keyboard shortcuts</span>
                  </li>
                </ul>
              </div>

              {/* Editor + Search Screenshot */}
              <div className="lg:col-span-7">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0B0F17] text-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#0E1420] border-b border-slate-800 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-1.5 overflow-x-auto">
                      <span className="px-2.5 py-1 rounded bg-[#0B0F17] text-white font-mono text-[11px] border border-slate-800">
                        App.jsx
                      </span>
                      <span className="px-2.5 py-1 text-slate-400 font-mono text-[11px]">styles.css</span>
                      <span className="px-2.5 py-1 text-slate-400 font-mono text-[11px]">index.html</span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 shrink-0">
                      <span>Format</span>
                      <span>·</span>
                      <span>Explain</span>
                      <span>·</span>
                      <span className="text-emerald-400">Run</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12">
                    <div className="sm:col-span-4 border-b sm:border-b-0 sm:border-r border-slate-800 p-3 bg-[#0D131F] space-y-2.5 text-[11px]">
                      <div className="flex items-center gap-1.5 px-2 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-slate-300 font-mono">
                        <Search className="w-3 h-3 text-slate-500" />
                        <span>toggleTask</span>
                      </div>
                      <p className="text-slate-500">2 matches in App.jsx</p>
                      <div className="space-y-1.5 font-mono text-[10.5px]">
                        <div className="p-1.5 rounded bg-blue-600/15 border border-blue-500/30">
                          <p className="text-blue-300">App.jsx : 18</p>
                          <p className="text-slate-300 truncate">const toggleTask = (id) =&gt;</p>
                        </div>
                        <div className="p-1.5 rounded bg-[#0B0F17] border border-slate-800">
                          <p className="text-slate-400">App.jsx : 34</p>
                          <p className="text-slate-400 truncate">onClick=&#123;() =&gt; toggleTask(t.id)&#125;</p>
                        </div>
                      </div>
                    </div>
                    <div className="sm:col-span-8 p-4 font-mono text-[11.5px] leading-6 overflow-x-auto">
                      <div><span className="inline-block w-6 text-slate-600 select-none">16</span><span className="text-purple-400">const</span> [tasks, setTasks] = <span className="text-blue-300">useState</span>(initialTasks);</div>
                      <div><span className="inline-block w-6 text-slate-600 select-none">17</span></div>
                      <div className="bg-blue-500/10 -mx-2 px-2 rounded"><span className="inline-block w-6 text-blue-400 select-none">18</span><span className="text-purple-400">const</span> <span className="text-amber-300">toggleTask</span> = (id) =&gt; {'{'}</div>
                      <div><span className="inline-block w-6 text-slate-600 select-none">19</span>  setTasks((prev) =&gt;</div>
                      <div><span className="inline-block w-6 text-slate-600 select-none">20</span>    prev.map((t) =&gt; (t.id === id ? {'{'} ...t, done: !t.done {'}'} : t))</div>
                      <div><span className="inline-block w-6 text-slate-600 select-none">21</span>  );</div>
                      <div><span className="inline-block w-6 text-slate-600 select-none">22</span>{'}'};</div>
                      <div><span className="inline-block w-6 text-slate-600 select-none">23</span></div>
                      <div><span className="inline-block w-6 text-slate-600 select-none">24</span><span className="text-purple-400">return</span> <span className="text-blue-400">&lt;SprintBoard</span> tasks=&#123;tasks&#125; onToggle=&#123;toggleTask&#125; <span className="text-blue-400">/&gt;</span>;</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 02. AI Coding Assistant with Visual Diff Review */}
            <div id="ai-diffs" className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center pt-10 border-t border-slate-200 dark:border-slate-800/80">
              <div className="lg:col-span-7 order-2 lg:order-1">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0B0F17] text-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#0E1420] border-b border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span className="font-medium text-white truncate">AI Coding Assistant &amp; Diff Review</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDiffApplied((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium whitespace-nowrap"
                    >
                      <Check className="w-3 h-3" />
                      {diffApplied ? 'View Diff Again' : 'Approve & Apply'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12">
                    {/* AI Side Panel Preview */}
                    <div className="sm:col-span-5 border-b sm:border-b-0 sm:border-r border-slate-800 p-3.5 bg-[#0E1420] space-y-3 text-[11px]">
                      <div className="flex items-center justify-between text-emerald-400">
                        <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Context Authorized</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {['Explain', 'Fix Bugs', 'Refactor', 'Optimize', 'Docs'].map((act) => (
                          <span key={act} className="px-2 py-0.5 rounded border border-slate-700 bg-[#111827] text-slate-300">
                            {act}
                          </span>
                        ))}
                      </div>
                      <div className="p-2.5 rounded-lg bg-blue-600 text-white ml-4">
                        Fix sorting bug and handle empty arrays in calcP95.
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#111827] border border-slate-800 text-slate-300 space-y-1.5">
                        <p>Found two bugs: default <span className="font-mono text-amber-300">sort()</span> sorts strings lexicographically, and empty inputs return <span className="font-mono text-amber-300">undefined</span>.</p>
                        <p className="text-emerald-400 font-medium">
                          {diffApplied ? 'Approved & applied to editor.' : 'Diff ready for your review →'}
                        </p>
                      </div>
                    </div>

                    {/* Diff Editor Preview */}
                    <div className="sm:col-span-7 p-4 font-mono text-[11.5px] leading-6 overflow-x-auto">
                      {!diffApplied ? (
                        <div className="space-y-1">
                          <div className="text-slate-400">export function calcP95(nums: number[]) {'{'}</div>
                          <div className="bg-emerald-500/15 text-emerald-300 px-1 rounded">+  if (nums.length === 0) return 0;</div>
                          <div className="bg-rose-500/15 text-rose-300 px-1 rounded line-through opacity-75">-  const s = nums.sort();</div>
                          <div className="bg-emerald-500/15 text-emerald-300 px-1 rounded">+  const s = [...nums].sort((a, b) =&gt; a - b);</div>
                          <div className="bg-rose-500/15 text-rose-300 px-1 rounded line-through opacity-75">-  return s[Math.floor(s.length * 0.95)];</div>
                          <div className="bg-emerald-500/15 text-emerald-300 px-1 rounded">+  return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)];</div>
                          <div className="text-slate-400">{'}'}</div>
                        </div>
                      ) : (
                        <div className="space-y-1 text-emerald-200">
                          <div>export function calcP95(nums: number[]) {'{'}</div>
                          <div>  if (nums.length === 0) return 0;</div>
                          <div>  const s = [...nums].sort((a, b) =&gt; a - b);</div>
                          <div>  return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)];</div>
                          <div>{'}'}</div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 order-1 lg:order-2 space-y-5">
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">02. AI Assistant with Full Control</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                  Fix bugs, refactor, and document code — without blind overwrites.
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                  Ask Pituli&apos;s AI assistant to explain unfamiliar files, track down edge cases, optimize performance, convert between languages, or generate new modules. Every code edit opens in a visual diff view so you approve or reject changes before they touch your file.
                </p>
                <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>One-click actions: Explain, Fix Bugs, Refactor, Optimize, Docs, and Architecture</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>Side-by-side Diff Review with exact + / - line counts</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>Bring your own API key (Gemini, OpenAI, OpenRouter, Groq, or custom endpoints)</span>
                  </li>
                </ul>
              </div>
            </div>

            {/* 03. Integrated Terminal + Instant Execution */}
            <div id="terminal" className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center pt-10 border-t border-slate-200 dark:border-slate-800/80">
              <div className="lg:col-span-5 space-y-5">
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">03. Integrated Terminal &amp; Live Runtimes</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                  A real multi-session terminal and instant preview built right below your code.
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                  Navigate project folders, search files, create or remove files, run JavaScript and Python scripts straight from the command prompt, and inspect live HTML/CSS/React previews across desktop, tablet, and mobile viewports. Need native <span className="font-mono text-xs">git</span>, <span className="font-mono text-xs">npm</span>, <span className="font-mono text-xs">gcc</span>, or <span className="font-mono text-xs">javac</span>? Pair the optional Local Runtime Agent to stream real commands from your machine.
                </p>
                <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>Multiple terminal tabs, command history, Tab autocomplete, and Ctrl+C interrupt</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>Real workspace commands: <span className="font-mono text-xs">ls, cd, cat, grep, wc, touch, mkdir, rm, open</span></span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>Optional Local Agent pairs locally for real native CLI execution with live streaming</span>
                  </li>
                </ul>
              </div>

              {/* Interactive Terminal Screenshot */}
              <div className="lg:col-span-7">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0B0F17] text-slate-200 overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#0E1420] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1">
                      {TERMINAL_SCREEN_TABS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTerminalScreen(t.id)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                            terminalScreen === t.id
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">Ctrl/Cmd + `</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 min-h-[250px] font-mono text-[11.5px]">
                    <div className="sm:col-span-9 p-4 space-y-1.5 leading-relaxed overflow-x-auto">
                      {terminalScreen === 'shell' && (
                        <>
                          <div><span className="text-blue-400 font-semibold">pituli</span>:<span className="text-cyan-300">~</span>$ ls -l</div>
                          <div className="text-slate-400">drwxr-xr-x       -  dir         <span className="text-blue-400 font-semibold">src/</span></div>
                          <div className="text-slate-300">-rw-r--r--   1420B  html        index.html</div>
                          <div className="text-slate-300">-rw-r--r--   2184B  javascript  app.js</div>
                          <div className="text-slate-300">-rw-r--r--   1156B  python      main.py</div>
                          <div><span className="text-blue-400 font-semibold">pituli</span>:<span className="text-cyan-300">~</span>$ touch utils/format.js</div>
                          <div className="text-emerald-400">Created utils/format.js</div>
                          <div><span className="text-blue-400 font-semibold">pituli</span>:<span className="text-cyan-300">~</span>$ open utils/format.js</div>
                          <div className="text-cyan-300">Opened utils/format.js in editor.</div>
                        </>
                      )}

                      {terminalScreen === 'python' && (
                        <>
                          <div><span className="text-blue-400 font-semibold">pituli</span>:<span className="text-cyan-300">~</span>$ python main.py</div>
                          <div className="text-slate-300">API Latency Summary (ms):</div>
                          <div className="text-slate-300">  count   : 8</div>
                          <div className="text-slate-300">  median  : 19.65</div>
                          <div className="text-emerald-300">Primes up to 60 (17 found): [2, 3, 5, 7, 11, 13...]</div>
                          <div className="text-slate-500">Completed in 12ms</div>
                          <div><span className="text-blue-400 font-semibold">pituli</span>:<span className="text-cyan-300">~</span>$ js [10, 20, 30].reduce((a, b) =&gt; a + b)</div>
                          <div className="text-emerald-300">60</div>
                        </>
                      )}

                      {terminalScreen === 'agent' && (
                        <>
                          <div className="text-emerald-400 font-semibold">Pituli Local Runtime Agent — Connected to 127.0.0.1:43120</div>
                          <div><span className="text-emerald-400 font-semibold">pituli-agent</span>:<span className="text-cyan-300">~</span>$ git status -s</div>
                          <div className="text-amber-300"> M src/App.tsx</div>
                          <div className="text-emerald-300">?? src/utils/format.js</div>
                          <div><span className="text-emerald-400 font-semibold">pituli-agent</span>:<span className="text-cyan-300">~</span>$ npm run build</div>
                          <div className="text-slate-300">vite v8.3.0 building for production...</div>
                          <div className="text-emerald-400">✓ built in 1.42s</div>
                        </>
                      )}
                    </div>

                    <div className="sm:col-span-3 border-t sm:border-t-0 sm:border-l border-slate-800 bg-[#0D131F] p-2.5 font-sans text-[11px] flex flex-col justify-between">
                      <div className="space-y-1">
                        <p className="text-slate-500 font-medium px-1.5 mb-1.5">Sessions (2)</p>
                        <div className={`px-2 py-1.5 rounded flex items-center gap-1.5 font-mono ${terminalScreen !== 'agent' ? 'bg-blue-600/20 text-blue-300' : 'text-slate-400'}`}>
                          <Terminal className="w-3 h-3" /> browser-sh
                        </div>
                        <div className={`px-2 py-1.5 rounded flex items-center gap-1.5 font-mono ${terminalScreen === 'agent' ? 'bg-emerald-600/20 text-emerald-300' : 'text-slate-400'}`}>
                          <Laptop className="w-3 h-3" /> local-agent
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-500 pt-3">
                        Live output &amp; preview console logs unified here.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Three Flexible Workspaces + GitHub & ZIP */}
        <section id="workspaces" className="border-t border-slate-200 dark:border-slate-800/80 py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-2">Flexible Workspaces</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mb-3 text-balance">
                Code on your hard drive, in your browser, or synced across devices.
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                Start coding instantly with zero sign-up barriers, and move projects freely between your computer, ZIP archives, GitHub, and private cloud storage whenever you need.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-6 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-semibold flex items-center gap-2.5">
                    <Laptop className="w-4 h-4 text-blue-500" />
                    Direct Local Folders
                  </h3>
                  <span className="text-xs text-slate-500">On your PC</span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Pick any folder on your computer to read, edit, create, rename, and save files straight back to disk—with full cross-browser fallback when direct disk access is restricted.
                </p>
              </div>

              <div className="md:col-span-6 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-semibold flex items-center gap-2.5">
                    <HardDrive className="w-4 h-4 text-emerald-500" />
                    Persistent Browser Projects
                  </h3>
                  <span className="text-xs text-slate-500">Auto-saved locally</span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Create unlimited projects from ready-to-use starters (<span className="font-medium text-slate-800 dark:text-slate-200">HTML + JS, React, Python, Vite + TS, Node.js</span>). Your work stays saved locally even after you close the browser.
                </p>
              </div>

              <div className="md:col-span-4 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
                <h3 className="font-display text-base font-semibold flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-amber-500" />
                  Optional Cloud Sync
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Sign in with Google only when you want private cloud copies accessible from any laptop or browser.
                </p>
              </div>

              <div className="md:col-span-4 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
                <h3 className="font-display text-base font-semibold flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-blue-500" />
                  GitHub Import &amp; Commits
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Paste any public GitHub URL to open and edit it immediately, or connect your GitHub account to push commits directly.
                </p>
              </div>

              <div className="md:col-span-4 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
                <h3 className="font-display text-base font-semibold flex items-center gap-2">
                  <Download className="w-4 h-4 text-emerald-500" />
                  One-Click ZIP &amp; File Export
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Import existing projects from any <span className="font-mono text-xs">.zip</span> archive and download single files or full project ZIPs anytime.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Complete Power Overview & Languages + Final CTA */}
        <section className="border-t border-slate-200 dark:border-slate-800/80 py-20 bg-white dark:bg-[#0D131F]">
          <div className="max-w-7xl mx-auto px-6 space-y-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-5 space-y-3">
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Built for Speed</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                  Every detail tuned for real daily coding.
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Jump straight into writing code with familiar keyboard shortcuts, responsive live previews, and broad language support out of the box.
                </p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <FileCode2 className="w-4 h-4 text-blue-500" />
                    Supported Languages
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {SUPPORTED_LANGUAGES.join(' · ')}
                  </p>
                </div>

                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <Keyboard className="w-4 h-4 text-emerald-500" />
                    Keyboard Shortcuts
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    <span className="font-mono">Ctrl+S</span> Save · <span className="font-mono">Ctrl+Enter</span> Run · <span className="font-mono">Ctrl+B</span> Explorer · <span className="font-mono">Ctrl+`</span> Terminal · <span className="font-mono">Ctrl+I</span> AI
                  </p>
                </div>

                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <Play className="w-4 h-4 text-amber-500" />
                    Responsive Live Preview
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Test your HTML, CSS, JavaScript, and React apps across Full, Tablet, and Mobile widths with live console logs streamed to the terminal.
                  </p>
                </div>

                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <Zap className="w-4 h-4 text-blue-500" />
                    Privacy-First Control
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Your local folders stay on your device, AI context is strictly opt-in, and every edit requires your explicit approval.
                  </p>
                </div>
              </div>
            </div>

            {/* Clean Closing Action Block */}
            <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="space-y-1.5 max-w-xl">
                <h3 className="font-display text-xl font-bold">Ready to start coding in Pituli?</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Open your dashboard to launch a starter template, load a folder from your PC, or import a GitHub repository in seconds.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Open Pituli Dashboard
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenLocalFolder}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-sm font-medium transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-4 h-4" />
                  Open Local Folder
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-display font-semibold text-slate-900 dark:text-slate-200">Pituli</span>
            <span className="mx-2">·</span>
            <span className="text-slate-700 dark:text-slate-300">Built by Shibbux</span>
            <span className="mx-2">·</span>
            <span>Code, run, preview, and ship from your browser</span>
          </div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={onOpenDashboard} className="hover:text-slate-900 dark:hover:text-slate-200">
              Dashboard
            </button>
            <button type="button" onClick={onOpenLocalFolder} className="hover:text-slate-900 dark:hover:text-slate-200">
              Open Local Folder
            </button>
            <button
              type="button"
              onClick={() => onLaunchStarter('python')}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Python Starter
            </button>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
            >
              <Code2 className="w-3.5 h-3.5" />
              Start Coding
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
