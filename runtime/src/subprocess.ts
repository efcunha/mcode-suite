/**
 * Execucao de processo: reimplementa o servico subprocess do DSH Harness sobre o
 * node:child_process, para que os plugins herdados rodem sem o host original.
 *
 * argv e' sempre um array, sem interpretacao de shell.
 *
 * @module mcode-suite/runtime/subprocess
 */
import { spawn as spawnChild } from 'node:child_process'

export interface RunResult {
  exitCode: number | null
  signal: string | null
  stdout: string
  stderr: string
}

export interface ProcessRunner {
  run(argv: readonly string[], options?: { timeoutMs?: number; signal?: AbortSignal; cwd?: string }): Promise<RunResult>
}

export interface CollectedStream {
  readFrom(offset: number): { text: string; lossy?: boolean }
}

export interface SubprocessHandleLike {
  done: Promise<{ exitCode: number | null; signal: string | null }>
  collected: { stdout?: CollectedStream; stderr?: CollectedStream }
  terminate(): void
}

export interface SubprocessSpawnSpec {
  argv: readonly string[]
  cwd: string
  stdio: { stdin: 'ignore'; stdout: { maxBytes: number }; stderr: { maxBytes: number } }
  graceMs: number
  signal?: AbortSignal
}

export type SubprocessSpawnLike = (spec: SubprocessSpawnSpec) => SubprocessHandleLike

/** Acumula a saida de um stream respeitando o limite de bytes do host. */
class LimitedBuffer {
  private readonly chunks: Buffer[] = []
  private bytes = 0
  private lossy = false

  constructor(private readonly maxBytes: number) {}

  push(chunk: Buffer): void {
    if (this.lossy) return
    const remaining = this.maxBytes - this.bytes
    if (chunk.length >= remaining) {
      if (remaining > 0) {
        this.chunks.push(chunk.subarray(0, remaining))
        this.bytes += remaining
      }
      this.lossy = true
      return
    }
    this.chunks.push(chunk)
    this.bytes += chunk.length
  }

  readFrom(offset: number): { text: string; lossy?: boolean } {
    const text = Buffer.concat(this.chunks).toString('utf8')
    const sliced = offset > 0 ? text.slice(offset) : text
    return this.lossy ? { text: sliced, lossy: true } : { text: sliced }
  }
}

/**
 * Cria o spawn compativel com o servico subprocess do DSH Harness.
 */
export function createSpawner(): SubprocessSpawnLike {
  return (spec: SubprocessSpawnSpec): SubprocessHandleLike => {
    const stdout = new LimitedBuffer(spec.stdio.stdout.maxBytes)
    const stderr = new LimitedBuffer(spec.stdio.stderr.maxBytes)
    const [command, ...args] = spec.argv
    const child = spawnChild(command ?? '', args, {
      cwd: spec.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      ...(spec.signal ? { signal: spec.signal } : {}),
    })
    child.stdout?.on('data', (chunk: Buffer) => stdout.push(chunk))
    child.stderr?.on('data', (chunk: Buffer) => stderr.push(chunk))

    let graceTimer: NodeJS.Timeout | undefined
    const done = new Promise<{ exitCode: number | null; signal: string | null }>((resolve) => {
      child.on('error', () => resolve({ exitCode: null, signal: null }))
      child.on('close', (code, signal) => resolve({ exitCode: code, signal: signal }))
    })

    return {
      done,
      collected: { stdout: { readFrom: (offset: number) => stdout.readFrom(offset) }, stderr: { readFrom: (offset: number) => stderr.readFrom(offset) } },
      terminate(): void {
        if (graceTimer !== undefined) return
        try {
          child.kill('SIGTERM')
        } catch {
          /* processo ja encerrado */
        }
        graceTimer = setTimeout(() => {
          try {
            child.kill('SIGKILL')
          } catch {
            /* processo ja encerrado */
          }
        }, spec.graceMs)
        graceTimer.unref?.()
      },
    }
  }
}
