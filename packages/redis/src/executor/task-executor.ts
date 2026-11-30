/**
 * Executor de tarefas do mcode-redis: controla o número de operações Redis em voo, aplica tempo
 * limite por comando e repete apenas comandos idempotentes.
 *
 * Como o JavaScript roda em um único thread, "pool" aqui significa limitar a quantidade de
 * operações assíncronas simultâneas, para proteger o pool de conexões e criar contrapressão.
 *
 * O escalonamento espelha o `java.util.concurrent.ThreadPoolExecutor`:
 *   1. ativas < coreSize          -> executa imediatamente
 *   2. fila com espaço            -> enfileira
 *   3. ativas < maxSize           -> executa imediatamente (cresce além do núcleo)
 *   4. caso contrário             -> aplica a política de rejeição
 *
 * @module mcode-redis/executor/task-executor
 */
import type { RedisExecutorConfig } from '../config.js'
import { RedisPluginError, type ExecutorMetrics } from '../types.js'

export interface SubmitOptions {
  /** Sobrescreve o tempo limite do executor para esta tarefa. */
  timeoutMs?: number
  /**
   * Indica que a tarefa pode ser repetida em erros transitórios. Só comandos idempotentes
   * (GET/SET/HGET/EXISTS...) devem marcar isto; INCR/LPUSH não são idempotentes.
   */
  retryable?: boolean
  /** Sobrescreve o número de tentativas desta tarefa. */
  maxAttempts?: number
}

interface QueueItem {
  run: () => void
  reject: (err: Error) => void
}

/** Executor limitado, baseado em promessas, que comanda todas as operações Redis. */
export class TaskExecutor {
  private readonly cfg: RedisExecutorConfig
  private active = 0
  private readonly queue: QueueItem[] = []
  private disposed = false
  private readonly counters: ExecutorMetrics = {
    active: 0,
    queued: 0,
    completed: 0,
    rejected: 0,
    timedOut: 0,
    retried: 0,
  }

  constructor(cfg: RedisExecutorConfig) {
    this.cfg = cfg
  }

  /** Enfileira uma tarefa sob o controle de admissão do executor. */
  submit<T>(task: (signal: AbortSignal) => Promise<T>, opts: SubmitOptions = {}): Promise<T> {
    if (this.disposed) {
      return Promise.reject(new RedisPluginError('O executor de tarefas já foi encerrado.'))
    }
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        this.active++
        this.counters.active = this.active
        const { result, done } = this.execute(task, opts)
        result.then(resolve, reject)
        // Libera a vaga de concorrência apenas quando a tarefa realmente terminou — não quando um
        // tempo limite a abandonou. Uma tarefa estourada continua rodando (esperando conexão ou
        // comando em voo); se a vaga fosse liberada no timeout, o executor admitiria tarefas
        // demais e empilharia órfãos sobre o pool de conexões.
        void done.then(() => {
          this.active--
          this.counters.active = this.active
          this.counters.completed++
          this.pump()
        })
      }
      this.schedule({ run, reject })
    })
  }

  /** Executa várias tarefas com o mesmo controle de admissão; preserva a ordem. */
  async submitBatch<T>(
    tasks: Array<(signal: AbortSignal) => Promise<T>>,
    opts: SubmitOptions = {},
  ): Promise<T[]> {
    return Promise.all(tasks.map((t) => this.submit(t, opts)))
  }

  /** Fotografia das métricas do executor. */
  metrics(): ExecutorMetrics {
    return { ...this.counters, queued: this.queue.length }
  }

  /** Para de admitir trabalho, recusa a fila e espera as tarefas em voo terminarem. */
  async dispose(graceMs = 5_000): Promise<void> {
    this.disposed = true
    while (this.queue.length > 0) {
      const item = this.queue.shift()
      item?.reject(new RedisPluginError('O executor de tarefas foi encerrado antes da tarefa rodar.'))
    }
    const deadline = Date.now() + graceMs
    while (this.active > 0 && Date.now() < deadline) {
      await sleep(20)
    }
  }

  private schedule(item: QueueItem): void {
    if (this.active < this.cfg.coreSize) {
      item.run()
      return
    }
    if (this.queue.length < this.cfg.queueCapacity) {
      this.queue.push(item)
      this.counters.queued = this.queue.length
      return
    }
    if (this.active < this.cfg.maxSize) {
      item.run()
      return
    }
    this.applyRejectPolicy(item)
  }

  private applyRejectPolicy(item: QueueItem): void {
    this.counters.rejected++
    switch (this.cfg.rejectPolicy) {
      case 'discardOldest': {
        const oldest = this.queue.shift()
        oldest?.reject(new RedisPluginError('Tarefa recusada: fila saturada (discardOldest).'))
        this.queue.push(item)
        this.counters.queued = this.queue.length
        return
      }
      case 'callerRuns':
        // Contrapressão: executa no contexto do chamador, furando o limite.
        item.run()
        return
      case 'abort':
      default:
        item.reject(new RedisPluginError('Tarefa recusada: a fila do executor está saturada.'))
        return
    }
  }

  private pump(): void {
    this.counters.queued = this.queue.length
    while (this.queue.length > 0 && this.active < Math.max(this.cfg.coreSize, this.cfg.maxSize)) {
      if (this.active >= this.cfg.maxSize) break
      const next = this.queue.shift()
      if (!next) break
      this.counters.queued = this.queue.length
      next.run()
    }
  }

  /**
   * Executa uma tarefa sob controle de tempo limite e repetição.
   *
   * Devolve duas promessas:
   *  - `result` settle no resultado visto pelo chamador (sucesso, ou o primeiro erro não
   *    repetível / o tempo limite estourado);
   *  - `done` settle só depois que TODA tentativa realmente terminou, inclusive a tentativa que
   *    um timeout abandonou e que ainda está rodando. O chamador usa `done` para segurar a vaga
   *    de concorrência pela vida real da tarefa, de modo que uma tarefa abandonada não provoque
   *    admissão em excesso.
   */
  private execute<T>(
    task: (signal: AbortSignal) => Promise<T>,
    opts: SubmitOptions,
  ): { result: Promise<T>; done: Promise<void> } {
    const maxAttempts = opts.retryable ? (opts.maxAttempts ?? this.cfg.retry.maxAttempts) : 1
    const timeoutMs = opts.timeoutMs ?? this.cfg.timeoutMs
    const inflight: Array<Promise<void>> = []
    let lastErr: unknown

    const result = (async (): Promise<T> => {
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const controller = new AbortController()
        let timer: NodeJS.Timeout | undefined
        const taskPromise = task(controller.signal)
        // Acompanha a conclusão real de cada tentativa (erros engolidos aqui: a corrida abaixo é
        // dona do resultado) para que `done` espere as tentativas abandonadas.
        const settled = taskPromise.then(
          () => undefined,
          () => undefined,
        )
        inflight.push(settled)
        try {
          return await new Promise<T>((resolve, reject) => {
            if (timeoutMs > 0) {
              timer = setTimeout(() => {
                controller.abort()
                reject(new RedisPluginError('A operação no Redis estourou o tempo limite de ' + timeoutMs + 'ms.'))
              }, timeoutMs)
              if (typeof timer.unref === 'function') timer.unref()
            }
            taskPromise.then(resolve, reject)
          })
        } catch (err) {
          lastErr = err
          // Desarma o tempo limite antes de qualquer espera: durante a espera de nova tentativa,
          // o temporizador da tentativa anterior ainda dispararia e abortaria um controlador já
          // encerrado.
          if (timer) {
            clearTimeout(timer)
            timer = undefined
          }
          if (isTimeout(err)) this.counters.timedOut++
          const canRetry = attempt < maxAttempts && isRetryable(err)
          if (!canRetry) break
          this.counters.retried++
          // Espera a tentativa abandonada terminar antes de tentar de novo. O `abort()` do tempo
          // limite só é um pedido: se a tarefa não o observa, ela continua rodando. Repetir em
          // cima dela colocaria duas cópias do mesmo comando em voo ao mesmo tempo.
          await settled
          await sleep(this.cfg.retry.backoffMs * Math.pow(2, attempt - 1))
        } finally {
          if (timer) clearTimeout(timer)
        }
      }
      throw lastErr instanceof Error ? lastErr : new RedisPluginError('A operação no Redis falhou.')
    })()

    const done = (async (): Promise<void> => {
      await result.catch(() => void 0)
      await Promise.all(inflight)
    })()

    return { result, done }
  }
}

/** Indica se o erro foi causado pelo tempo limite do executor. */
function isTimeout(err: unknown): boolean {
  return err instanceof RedisPluginError && err.message.includes('estourou o tempo limite')
}

/**
 * Condições transitórias e repetíveis: os próprios tempos limite, conexões fechadas e erros de
 * socket do tipo ECONNRESET / ETIMEDOUT.
 *
 * O padrão exige a forma do erro do driver ("connect ECONNREFUSED", "Connection is closed").
 * Uma palavra solta como "reconnect" casaria com mensagens de erro do servidor, que não são
 * necessariamente transitórias.
 */
export function isRetryable(err: unknown): boolean {
  if (isTimeout(err)) return true
  const msg = err instanceof Error ? err.message : String(err)
  return /connection is closed|connect econnrefused|econnreset|etimedout|connection is ending|socket hang up/i.test(msg)
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => {
    const t = setTimeout(r, ms)
    if (typeof t.unref === 'function') t.unref()
  })
}
