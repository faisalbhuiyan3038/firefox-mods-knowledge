// Launching a test Firefox without disturbing the person at the keyboard. Shared by incognifox
// (server.mjs) and the kit test harnesses (mods/kits/*/test/fx.mjs). Node 20+, no dependencies.
//
// Modes:
//   hidden    Windows: on a separate, never-shown desktop. No window, no taskbar icon, can't take focus.
//             Real GPU and a normal window, so sites see an ordinary desktop Firefox. Needs the user's
//             interactive session (not SSH or a service).
//   headless  --headless. Works anywhere, including SSH and CI. Software rendering; no native menus.
//   offscreen A normal window moved off every monitor. Takes focus once while it starts.
//   visible   A normal window, for when the user wants to see it or act in it (sign in, solve a challenge).
//
//   node launch.mjs reaper <browserPid> <ownerPid|0> <leaseFile|-> <idleMinutes>
//     Runs detached next to a browser: kills its process tree when the owner process is gone, or when
//     the lease file hasn't been touched for idleMinutes. Exits when the browser is gone.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP_PS1 = path.join(HERE, 'desktop.ps1');
export const MODES = ['hidden', 'headless', 'offscreen', 'visible'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Whether this process runs in a session with a desktop the user sees. */
export function hasDesktop() {
  if (process.platform === 'win32') return !!process.env.SESSIONNAME; // set for Console and RDP sessions, not for SSH or services
  if (process.platform === 'linux') return !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  return true;
}

/** The least disruptive mode that works here. */
export function defaultMode() {
  if (!hasDesktop()) return 'headless';
  return process.platform === 'win32' ? 'hidden' : 'headless';
}

export function checkMode(mode) {
  if (!MODES.includes(mode)) throw new Error(`mode must be one of ${MODES.join(', ')}`);
  if (mode === 'hidden' && process.platform !== 'win32') throw new Error('hidden mode is Windows only; use headless');
  if (mode === 'hidden' && !hasDesktop()) throw new Error('hidden mode needs an interactive Windows session (this one has no desktop, e.g. SSH); use headless');
  if (mode === 'offscreen' && process.platform !== 'win32') throw new Error('offscreen mode is Windows only; use headless');
  return mode;
}

const ps = (...args) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', DESKTOP_PS1, ...args],
  { encoding: 'utf8', windowsHide: true }).trim();
const quote = (a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);

/**
 * Start Firefox. Returns { pid, child } (child only when spawned directly). The pid is the process to
 * watch and to kill with its tree; with --wait-for-browser it lives as long as the browser.
 */
export async function launchFirefox({ binary, args, mode, env = process.env, stdio = 'ignore' }) {
  checkMode(mode);
  const childEnv = { ...env };
  if (mode === 'headless') childEnv.MOZ_HEADLESS = '1';
  else delete childEnv.MOZ_HEADLESS;
  if (mode === 'hidden') {
    // CreateProcess on the hidden desktop inherits this environment through PowerShell.
    const pid = Number(execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', DESKTOP_PS1,
      '-Launch', '-Exe', binary, '-ArgLine', args.map(quote).join(' ')], { encoding: 'utf8', windowsHide: true, env: childEnv }).trim().split(/\s+/).pop());
    if (!pid) throw new Error('hidden launch returned no process id');
    return { pid, child: null };
  }
  const child = spawn(binary, mode === 'headless' ? [...args, '--headless'] : args, { stdio, env: childEnv, detached: true, windowsHide: mode === 'headless' });
  child.once('error', () => {});
  child.unref();
  if (mode === 'offscreen') {
    for (let i = 0; i < 100; i++) {
      await sleep(100);
      if (Number(ps('-Park', '-ProcessId', String(child.pid))) > 0) break;
    }
  }
  return { pid: child.pid, child };
}

/** Visible windows of the browser's process tree on the hidden desktop and on the user's desktop (Windows). */
export function windowCounts(pid) {
  const m = /hidden=(\d+) user=(\d+)/.exec(ps('-Windows', '-ProcessId', String(pid)));
  return m ? { hidden: +m[1], user: +m[2] } : null;
}

export function alive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

export function killTree(pid) {
  if (!alive(pid)) return;
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else process.kill(-pid, 'SIGKILL');
  } catch { try { process.kill(pid, 'SIGKILL'); } catch {} }
}

export async function waitGone(pid, ms = 10000) {
  const end = Date.now() + ms;
  while (alive(pid) && Date.now() < end) await sleep(150);
  return !alive(pid);
}

/** The lease file of a kit test browser, by its Marionette port (the Marionette client touches it). */
export const harnessLease = (port) => path.join(os.tmpdir(), `fmk-fx-${port}.lease`);

/** Touch a lease file (throttled), so a reaper knows the browser is still in use. */
let lastTouch = 0;
export function touch(lease) {
  if (!lease || Date.now() - lastTouch < 5000) return;
  lastTouch = Date.now();
  try { fs.writeFileSync(lease, String(lastTouch)); } catch {}
}

/** Start a detached reaper for this browser. ownerPid 0 = no owner check; idleMinutes 0 = no idle check. */
export function startReaper({ browserPid, ownerPid = 0, lease = null, idleMinutes = 0 }) {
  if (lease) { lastTouch = 0; touch(lease); }
  spawn(process.execPath, [fileURLToPath(import.meta.url), 'reaper', String(browserPid), String(ownerPid), lease || '-', String(idleMinutes)],
    { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

async function reaper(browserPid, ownerPid, lease, idleMinutes) {
  while (alive(browserPid)) {
    await sleep(5000);
    const ownerGone = ownerPid && !alive(ownerPid);
    let idle = false;
    if (lease && idleMinutes > 0) {
      try { idle = Date.now() - fs.statSync(lease).mtimeMs > idleMinutes * 60000; } catch { idle = true; }
    }
    if (ownerGone || idle) { killTree(browserPid); break; }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === 'reaper') {
  const [, , , b, o, l, i] = process.argv;
  await reaper(Number(b), Number(o), l === '-' ? null : l, Number(i));
}
