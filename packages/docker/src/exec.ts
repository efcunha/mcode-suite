/**
 * Camada de execução de processo: empacota o serviço subprocess oficial do DSH em um ProcessRunner no estilo Promise (igual ao dsh-ffmpeg).
 * argv é sempre um array, sem interpretação de shell.
 *
 * @module mcode-docker/exec
 */

export interface RunResult {
  exitCode: number | null
  signal: string | null
  stdout: string
  stderr: string
}

export interface ProcessRunner {
  run(argv: readonly string[], options?: { timeoutMs?: number; signal?: AbortSignal; cwd?: string }): Promise<RunResult>
}

export interface SubprocessHandleLike {
  done: Promise<{ exitCode: number | null; signal: string | null }>
  collected: {
    stdout?: { readFrom(offset: number): { text: string; lossy?: boolean } }
    stderr?: { readFrom(offset: number): { text: string; lossy?: boolean } }
  }
  terminate(): void
}

export interface SubprocessSpawnLike {
  (spec: {
    argv: readonly string[]
    cwd: string
    stdio: { stdin: 'ignore'; stdout: { maxBytes: number }; stderr: { maxBytes: number } }
    graceMs: number
    signal?: AbortSignal
  }): SubprocessHandleLike
}

const COLLECT_BYTES = 4 * 1024 * 1024

/** Constrói um ProcessRunner com o serviço subprocess do DSH. */
export function createSubprocessRunner(spawn: SubprocessSpawnLike, graceMs: number, defaultTimeoutMs: number): ProcessRunner {
  return {
    async run(argv, options) {
      const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(new Error('docker operation timed out')), timeoutMs)
      const signal = options?.signal === undefined
        ? controller.signal
        : AbortSignal.any([options.signal, controller.signal])
      let handle: SubprocessHandleLike
      try {
        signal.throwIfAborted()
        handle = spawn({
          argv,
          cwd: options?.cwd ?? process.cwd(),
          stdio: {
            stdin: 'ignore',
            stdout: { maxBytes: COLLECT_BYTES },
            stderr: { maxBytes: COLLECT_BYTES },
          },
          graceMs,
          signal,
        })
        const outcome = await handle.done
        signal.throwIfAborted()
        const stdout = handle.collected.stdout?.readFrom(0)
        const stderr = handle.collected.stderr?.readFrom(0)
        const lossyStreams = [
          stdout?.lossy ? 'stdout' : undefined,
          stderr?.lossy ? 'stderr' : undefined,
        ].filter((stream): stream is string => stream !== undefined)
        if (lossyStreams.length > 0) {
          throw new Error('A saída do comando docker excedeu 4 MiB; o host truncou ' + lossyStreams.join(' e ') + '; o resultado está incompleto, reduza o escopo da consulta e tente novamente.')
        }
        return { exitCode: outcome.exitCode, signal: outcome.signal, stdout: stdout?.text ?? '', stderr: stderr?.text ?? '' }
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
