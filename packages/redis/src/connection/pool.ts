/**
 * Pool de conexões do mcode-redis.
 *
 * O pool separa o tráfego comum do tráfego bloqueante e pub/sub em segmentos independentes: um
 * `BLPOP` em andamento nunca bloqueia os comandos comuns nem outro `BLPOP`. Cada segmento faz
 * PING de saúde nas conexões ociosas e descarta o excedente que passou do tempo ocioso, para que o
 * número de clientes conectados no Redis não Cresça indefinidamente em um processo de longa duração.
 *
 * @module mcode-redis/connection/pool
 */
import type { RedisPoolConfig } from '../config.js'
import { RedisPluginError, type ConnKind, type PoolStats } from '../types.js'
import type { ConnectionFactory, RedisClient } from './factory.js'

/** Uma conexão emprestada, com a alça de devolução. */
export interface Lease {
  readonly client: RedisClient
  readonly kind: ConnKind
  /** Devolve a conexão ao pool para reuso. */
  release(): void
  /**
   * Descarta a conexão à força. Usado quando um comando é abortado ou estoura o tempo limite:
   * a conexão é derrubada na hora (o comando em voo rejeita) e nunca volta ao pool, evitando que
   * uma conexão travada esgote o pool. Idempotente e seguro em concorrência com {@link release}.
   */
  destroy(): void
}

interface Waiter {
  resolve: (lease: Lease) => void
  reject: (err: Error) => void
  /** Solta o listener do AbortSignal para que um waiter resolvido não vaze o listener. */
  cleanup?: () => void
}

/** Uma conexão ociosa junto com o instante (epoch ms) em que voltou ao pool. */
interface IdleEntry {
  readonly client: RedisClient
  idleSince: number
}

/** Logger usado pelo pool; o host injeta o seu. */
export interface PoolLogger {
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

/**
 * Um conjunto delimitado de conexões para um papel (`ConnKind`). O segmento `default` é aquecido
 * até `min`; os segmentos dedicados começam vazios e crescem sob demanda.
 */
class Segment {
  readonly idle: IdleEntry[] = []
  readonly leased = new Set<RedisClient>()
  /**
   * Conexões ociosas retiradas momentaneamente para o teste de saúde. Elas não estão ociosas nem
   * emprestadas durante o PING, por isso são contadas aqui: caso contrário um acquire() simultâneo
   * veria o segmento subcontado e provisionaria além do `max` a cada varredura.
   */
  readonly checking = new Set<RedisClient>()
  readonly waiters: Waiter[] = []

  constructor(
    readonly kind: ConnKind,
    readonly min: number,
  ) {}

  total(): number {
    return this.idle.length + this.leased.size + this.checking.size
  }
}

/** Pool de conexões do Redis, limitado por `min`/`max` e com teste de saúde periódico. */
export class ConnectionPool {
  private readonly factory: ConnectionFactory
  private readonly cfg: RedisPoolConfig
  private readonly logger?: PoolLogger

  private readonly segments = new Map<ConnKind, Segment>()

  private created = 0
  private destroyed = 0
  private closed = false
  private healthTimer?: NodeJS.Timeout

  constructor(factory: ConnectionFactory, cfg: RedisPoolConfig, logger?: PoolLogger) {
    this.factory = factory
    this.cfg = cfg
    this.logger = logger
    this.segments.set('default', new Segment('default', cfg.min))
  }

  /** Obtém (ou cria sob demanda) o segmento de um papel; os dedicados aquecem até 0. */
  private segment(kind: ConnKind): Segment {
    let seg = this.segments.get(kind)
    if (!seg) {
      seg = new Segment(kind, 0)
      this.segments.set(kind, seg)
    }
    return seg
  }

  /** Aquece o número mínimo de conexões e inicia as varreduras de saúde. */
  async start(): Promise<void> {
    this.logger?.info('conectando ao Redis...')
    const seg = this.segment('default')
    const connectPromises: Promise<void>[] = []
    for (let i = 0; i < seg.min; i++) {
      const client = this.newClient()
      seg.idle.push({ client, idleSince: Date.now() })
      connectPromises.push(
        client.ping().then(
          () => {
            this.logger?.info(`conexão ${i + 1}/${seg.min} estabelecida`)
          },
          (err: Error) => {
            this.logger?.error(`conexão ${i + 1}/${seg.min} falhou: ${err.message}`)
          },
        ),
      )
    }
    await Promise.allSettled(connectPromises)
    // O dispose() pode ter corrido em paralelo com o aquecimento (por exemplo, um unload durante
    // um hot reload). Nesse caso, descarta o que foi criado e não rearma o timer de varredura em
    // um pool já fechado: o intervalo vazaria e sobreviveria à instância do plugin.
    if (this.closed) {
      const warmed = seg.idle.splice(0).map((e) => e.client)
      await Promise.all(warmed.map((c) => this.destroy(c)))
      return
    }
    const alive = seg.idle.filter((e) => e.client.status === 'ready').length
    this.logger?.info(`pool aquecido: ${alive}/${seg.min} conexões prontas`)

    // Um único timer varre o pool: testa a saúde das conexões ociosas e descarta o excedente que
    // passou do tempo ocioso. Sem o teste de saúde, mas com descarte ocioso, o timer continua
    // rodando para que o pool possa voltar ao tamanho mínimo.
    const sweepMs =
      this.cfg.healthCheckMs > 0
        ? this.cfg.healthCheckMs
        : this.cfg.idleTimeoutMs > 0
          ? Math.max(1_000, this.cfg.idleTimeoutMs)
          : 0
    if (sweepMs > 0) {
      this.healthTimer = setInterval(
        () => void (this.cfg.healthCheckMs > 0 ? this.healthCheck() : Promise.resolve(this.evictIdle())),
        sweepMs,
      )
      if (typeof this.healthTimer.unref === 'function') this.healthTimer.unref()
    }
  }

  /**
   * Total de conexões vivas no pool inteiro (todos os segmentos).
   *
   * O teto `max` é do POOL, não de cada segmento: com os segmentos `default`, `blocking` e
   * `pubsub`, um limite por segmento abriria até três vezes o número de sockets documentado
   * contra a mesma instância do Redis.
   */
  private poolTotal(): number {
    let total = 0
    for (const seg of this.segments.values()) total += seg.total()
    return total
  }

  /** Empresta uma conexão do pool, criando uma nova quando ainda há folga no limite. */
  async acquire(kind: ConnKind = 'default', signal?: AbortSignal): Promise<Lease> {
    if (this.closed) throw new RedisPluginError('O pool de conexões está fechado.')
    if (signal?.aborted) throw new RedisPluginError('A aquisição de conexão foi cancelada.')

    const seg = this.segment(kind)

    const idleEntry = seg.idle.pop()
    if (idleEntry) return this.makeLease(seg, idleEntry.client)

    if (this.poolTotal() < this.cfg.max) return this.makeLease(seg, this.newClient())

    return new Promise<Lease>((resolve, reject) => {
      const waiter: Waiter = { resolve, reject }
      if (signal) {
        // Honra o cancelamento enquanto o chamador está na fila: sem isso, uma tarefa que estoura
        // o tempo limite deixa o waiter parado aqui para sempre, e o segmento continua handing
        // conexões novas para chamadores já cancelados.
        const onAbort = () => {
          const idx = seg.waiters.indexOf(waiter)
          if (idx !== -1) seg.waiters.splice(idx, 1)
          reject(new RedisPluginError('A aquisição de conexão foi cancelada.'))
        }
        waiter.cleanup = () => signal.removeEventListener('abort', onAbort)
        signal.addEventListener('abort', onAbort, { once: true })
      }
      seg.waiters.push(waiter)
    })
  }

  private makeLease(seg: Segment, client: RedisClient): Lease {
    seg.leased.add(client)
    let settled = false
    // Reivindica a conexão exatamente uma vez, seja por release ou por destroy.
    const claim = (): boolean => {
      if (settled) return false
      settled = true
      seg.leased.delete(client)
      return true
    }
    return {
      client,
      kind: seg.kind,
      release: () => {
        if (!claim()) return
        if (this.closed) {
          void this.destroy(client)
          return
        }
        this.returnToPool(seg, client, Date.now())
      },
      destroy: () => {
        if (!claim()) return
        this.forceDestroy(client)
      },
    }
  }

  /**
   * Devolve uma conexão saudável ao pool: entrega direto a um waiter parado, senão a mantém
   * ociosa. Tanto o release() quanto a varredura de saúde usam este caminho, para que uma conexão
   * liberada enquanto alguém está na fila nunca fique presa em `idle` com o waiter esperando.
   *
   * A fila é procurada em **todos** os segmentos: com o teto valendo para o pool inteiro, uma
   * conexão liberada no segmento padrão tem de poder atender a fila de um segmento dedicado (por
   * exemplo, uma requisição bloqueante esperando enquanto o segmento padrão está cheio). A
   * conexão muda de segmento ao ser entregue: quem a recebe passa a ser o dono exclusivo dela,
   * para que um comando bloqueante nunca divida a conexão com um comando comum.
   */
  private returnToPool(seg: Segment, client: RedisClient, idleSince: number): void {
    for (const other of this.segments.values()) {
      const waiter = other.waiters.shift()
      if (waiter === undefined) continue
      waiter.cleanup?.()
      waiter.resolve(this.makeLease(other, client))
      return
    }
    seg.idle.push({ client, idleSince })
  }

  private newClient(): RedisClient {
    this.created++
    return this.factory.create()
  }

  private async destroy(client: RedisClient): Promise<void> {
    this.destroyed++
    try {
      await client.quit()
    } catch {
      try {
        client.disconnect()
      } catch {
        /* ignora */
      }
    }
  }

  /**
   * Descarta na hora uma conexão cujo comando foi abortado ou esgotou o tempo limite.
   * `disconnect()` (ao contrário de `quit()`) não espera o comando em voo: derruba o socket
   * imediatamente e rejeita as respostas pendentes.
   */
  private forceDestroy(client: RedisClient): void {
    this.destroyed++
    try {
      client.disconnect()
    } catch {
      /* ignora */
    }
  }

  /**
   * Descarta as conexões ociosas em excesso (em todos os segmentos) que ficaram paradas por mais
   * tempo que `idleTimeoutMs`, sem descer abaixo do `min` do segmento. Sem isso o pool só
   * cresceria: qualquer conexão criada durante um pico de carga ficaria aberta para sempre, e é
   * isso que empurra o `connected_clients` do Redis para cima em um processo de longa duração.
   */
  private evictIdle(): void {
    if (this.closed || this.cfg.idleTimeoutMs <= 0) return
    const now = Date.now()
    for (const seg of this.segments.values()) {
      let budget = seg.idle.length - seg.min
      if (budget <= 0) continue
      const retained: IdleEntry[] = []
      // `idle` é uma pilha (o acquire remove do fim, o release empilha no fim), então as entradas
      // da frente são as menos usadas recentemente: descarta essas primeiro.
      for (const entry of seg.idle) {
        if (budget > 0 && now - entry.idleSince >= this.cfg.idleTimeoutMs) {
          budget--
          void this.destroy(entry.client)
        } else {
          retained.push(entry)
        }
      }
      seg.idle.length = 0
      for (const entry of retained) seg.idle.push(entry)
    }
  }

  /**
   * Executa uma passada de teste de saúde agora.
   *
   * O pool agenda essa rotina pelo timer; o método é público para que o diagnóstico (e os
   * testes) possam forçar uma passada sem esperar o intervalo.
   */
  async healthCheckNow(): Promise<void> {
    await this.healthCheck()
  }

  /** Uma passada de teste de saúde: faz PING nas ociosas e descarta as que falharam. */
  private async healthCheck(): Promise<void> {
    for (const seg of this.segments.values()) {
      // Retira as conexões ociosas do caminho, mas mantém elas contadas (em `checking`) durante
      // toda a varredura, para que o acquire() não provisione além do `max` com os PINGs em voo.
      const snapshot = seg.idle.splice(0, seg.idle.length)
      for (const entry of snapshot) seg.checking.add(entry.client)
      // Os PINGs rodam em paralelo: em um Redis remoto, uma sequência de latências somaria.
      const healthies = await Promise.all(snapshot.map(async (entry) => {
        try {
          await entry.client.ping()
          return true
        } catch {
          return false
        }
      }))
      for (const [index, entry] of snapshot.entries()) {
        seg.checking.delete(entry.client)
        // O pool foi fechado enquanto o PING rodava: o descarte já levou esta conexão, e
        // destruí-la de novo contaria o descarte duas vezes e chamaria `quit()` num cliente já
        // fechado.
        if (this.closed) continue
        if (!healthies[index]) {
          await this.destroy(entry.client)
          continue
        }
        // Preserva o idleSince original para que o descarte meça a idade ociosa real.
        this.returnToPool(seg, entry.client, entry.idleSince)
      }
    }
    this.evictIdle()
  }

  stats(): PoolStats {
    let active = 0
    let idle = 0
    let waiting = 0
    let checking = 0
    for (const seg of this.segments.values()) {
      active += seg.leased.size
      idle += seg.idle.length
      waiting += seg.waiters.length
      checking += seg.checking.size
    }
    return {
      active,
      idle,
      waiting,
      total: active + idle + checking,
      created: this.created,
      destroyed: this.destroyed,
    }
  }

  /** Fecha todas as conexões, recusa os waiters pendentes e para a varredura. */
  async dispose(): Promise<void> {
    this.closed = true
    if (this.healthTimer) clearInterval(this.healthTimer)

    const all: RedisClient[] = []
    for (const seg of this.segments.values()) {
      while (seg.waiters.length > 0) {
        const waiter = seg.waiters.shift()
        waiter?.cleanup?.()
        waiter?.reject(new RedisPluginError('O pool de conexões foi fechado enquanto a aquisição estava pendente.'))
      }
      all.push(
        ...seg.idle.splice(0).map((e) => e.client),
        ...seg.leased,
        ...seg.checking,
      )
      seg.idle.length = 0
      seg.leased.clear()
      seg.checking.clear()
    }
    await Promise.all(all.map((c) => this.destroy(c)))
  }
}
