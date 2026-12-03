/**
 * Asks the person at the computer before a phone test starts, with a dialog
 * on top of every window (the chat may be scrolled away or the IDE hidden).
 * Windows: a Windows Forms message box; macOS: osascript; Linux: zenity.
 * The texts go through environment variables, never into a command line.
 */
import { spawn } from 'node:child_process';

export type ConsentAnswer = 'yes' | 'no' | 'timeout' | 'unavailable';

const WINDOWS_SCRIPT = [
  'Add-Type -AssemblyName System.Windows.Forms',
  "$r = [System.Windows.Forms.MessageBox]::Show($env:HK_TEXT, $env:HK_TITLE, 'YesNo', 'Question', 'Button1', 'DefaultDesktopOnly')",
  'if ($r -eq [System.Windows.Forms.DialogResult]::Yes) { exit 0 } else { exit 1 }',
].join('; ');

const MAC_SCRIPT =
  'display dialog (system attribute "HK_TEXT") with title (system attribute "HK_TITLE") buttons {"No", "Sí"} default button 2';

function command(platform: NodeJS.Platform): { file: string; args: string[] } | undefined {
  if (platform === 'win32')
    return {
      file: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-STA', '-Command', WINDOWS_SCRIPT],
    };
  if (platform === 'darwin') return { file: 'osascript', args: ['-e', MAC_SCRIPT] };
  // zenity takes the texts as arguments; there is no shell in between (spawn).
  if (platform === 'linux') return { file: 'zenity', args: ['--question', '--width=520'] };
  return undefined;
}

/** Shows a yes/no dialog and waits for the answer, at most `timeoutS`. */
export function askAtComputer(title: string, text: string, timeoutS = 300): Promise<ConsentAnswer> {
  const cmd = command(process.platform);
  if (!cmd) return Promise.resolve('unavailable');
  const args =
    process.platform === 'linux' ? [...cmd.args, `--title=${title}`, `--text=${text}`] : cmd.args;
  return new Promise((resolve) => {
    let settled = false;
    const done = (a: ConsentAnswer): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(a);
    };
    const child = spawn(cmd.file, args, {
      env: { ...process.env, HK_TITLE: title, HK_TEXT: text },
      stdio: 'ignore',
      windowsHide: false,
    });
    const timer = setTimeout(() => {
      child.kill();
      done('timeout');
    }, timeoutS * 1000);
    child.on('error', () => done('unavailable'));
    child.on('exit', (code) => done(code === 0 ? 'yes' : 'no'));
  });
}
