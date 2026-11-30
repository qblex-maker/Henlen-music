import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createConnection, type Socket } from 'node:net';
import { randomBytes } from 'node:crypto';
import type { DesktopPlayerEvent } from '../src/types';

interface MpvMessage {
  event?: string;
  name?: string;
  data?: unknown;
  reason?: string;
  request_id?: number;
  error?: string;
}

export class MpvPlayer {
  private process: ChildProcess | null = null;
  private socket: Socket | null = null;
  private starting: Promise<void> | null = null;
  private buffer = '';
  private sequence = 0;
  private loadSequence = 0;
  private desiredPause = true;
  private loadOperations: Promise<void> = Promise.resolve();
  private pending = new Map<number, { resolve: () => void; reject: (error: Error) => void }>();
  private pendingLoad: { position: number; paused: boolean } | null = null;

  constructor(private binary: string, private emit: (event: DesktopPlayerEvent) => void) {}

  available(): boolean { return process.platform === 'win32' && existsSync(this.binary); }

  private start(): Promise<void> {
    if (this.socket && !this.socket.destroyed) return Promise.resolve();
    if (this.starting) return this.starting;
    if (!this.available()) return Promise.reject(new Error('Bundled player not available'));
    this.starting = this.connect().finally(() => { this.starting = null; });
    return this.starting;
  }

  private async connect(): Promise<void> {
    const pipe = `\\\\.\\pipe\\hen-${process.pid}-${randomBytes(8).toString('hex')}`;
    this.process = spawn(this.binary, [
      '--idle=yes', '--no-terminal', '--no-config', '--load-scripts=no', '--ytdl=no',
      '--video=no', '--audio-display=no', '--pause=yes', '--demuxer-lavf-o=protocol_whitelist=file',
      `--input-ipc-server=${pipe}`,
    ], { windowsHide: true, stdio: 'ignore' });
    this.process.on('error', () => this.emit({ type: 'error' }));
    this.process.on('exit', () => { this.socket?.destroy(); this.socket = null; this.process = null; });
    const socket = await new Promise<Socket>((resolve, reject) => {
      let attempts = 0;
      const tryConnect = () => {
        if (!this.process || attempts++ > 80) { reject(new Error('Could not start local player')); return; }
        const candidate = createConnection(pipe);
        candidate.once('connect', () => resolve(candidate));
        candidate.once('error', () => { candidate.destroy(); setTimeout(tryConnect, 100); });
      };
      tryConnect();
    });
    this.socket = socket;
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => this.receive(String(chunk)));
    socket.on('error', () => this.emit({ type: 'error' }));
    socket.on('close', () => {
      for (const item of this.pending.values()) item.reject(new Error('Player connection closed'));
      this.pending.clear();
    });
    await this.command(['observe_property', 1, 'time-pos']);
    await this.command(['observe_property', 2, 'duration']);
  }

  private receive(chunk: string): void {
    this.buffer += chunk;
    let newline = this.buffer.indexOf('\n');
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      try { this.handleMessage(JSON.parse(line) as MpvMessage); } catch { /* Ignore malformed player messages. */ }
      newline = this.buffer.indexOf('\n');
    }
  }

  private handleMessage(message: MpvMessage): void {
    if (message.request_id) {
      const waiting = this.pending.get(message.request_id);
      this.pending.delete(message.request_id);
      if (waiting) message.error === 'success' ? waiting.resolve() : waiting.reject(new Error(message.error || 'Player error'));
    }
    if (message.event === 'property-change' && typeof message.data === 'number') {
      if (message.name === 'time-pos') this.emit({ type: 'time', value: message.data });
      if (message.name === 'duration') this.emit({ type: 'duration', value: message.data });
    }
    if (message.event === 'file-loaded' && this.pendingLoad) {
      const load = this.pendingLoad;
      this.pendingLoad = null;
      void (async () => {
        if (load.position > 0) await this.command(['seek', load.position, 'absolute+exact']);
        await this.command(['set_property', 'pause', this.desiredPause]);
      })().catch(() => this.emit({ type: 'error' }));
    }
    if (message.event === 'end-file' && message.reason === 'eof') this.emit({ type: 'ended' });
    if (message.event === 'end-file' && message.reason === 'error') this.emit({ type: 'error' });
  }

  private command(command: (string | number | boolean)[]): Promise<void> {
    if (!this.socket || this.socket.destroyed) return Promise.reject(new Error('Player is not connected'));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket!.write(`${JSON.stringify({ command, request_id: id })}\n`, (error) => {
        if (error) { this.pending.delete(id); reject(error); }
      });
    });
  }

  async load(file: string, position: number, paused: boolean, volume: number): Promise<void> {
    const sequence = ++this.loadSequence;
    this.desiredPause = paused;
    this.loadOperations = this.loadOperations.catch(() => undefined).then(async () => {
      await this.start();
      if (sequence !== this.loadSequence) return;
      await this.command(['set_property', 'pause', true]);
      await this.command(['set_property', 'volume', volume * 100]);
      if (sequence !== this.loadSequence) return;
      this.pendingLoad = { position, paused: this.desiredPause };
      await this.command(['loadfile', file, 'replace']);
    });
    return this.loadOperations;
  }

  async pause(paused: boolean): Promise<void> {
    this.desiredPause = paused;
    if (this.pendingLoad) this.pendingLoad.paused = paused;
    if (this.socket) await this.command(['set_property', 'pause', paused]);
  }

  async seek(position: number): Promise<void> { if (this.pendingLoad) this.pendingLoad.position = position; else if (this.socket) await this.command(['seek', position, 'absolute+exact']); }
  async volume(volume: number): Promise<void> { if (this.socket) await this.command(['set_property', 'volume', volume * 100]); }
  async stop(): Promise<void> { this.loadSequence += 1; this.pendingLoad = null; if (this.socket) await this.command(['stop']); }
  close(): void { this.socket?.destroy(); this.process?.kill(); this.socket = null; this.process = null; }
}