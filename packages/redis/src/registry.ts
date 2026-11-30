/**
 * Registro em memória dos serviços Redis por conexão.
 *
 * A configuração do plugin é viva (volatile): quando o usuário salva no painel de configurações, o
 * registro compara a impressão digital de cada conexão com a configuração anterior e recria apenas
 * os serviços que mudaram. Isso troca o pool de conexões sem reiniciar o servidor e sem vazar sockets.
 *
 * O registro é dono do ciclo de vida: um serviço criado por `sync()` já sai aquecido (pool com o
 * teste de saúde e o descarte de ociosos rodando) e com a rotina de renovação de locks ativa.
 * Sem isso, uma conexão adicionada pelo painel ficaria sem pool aquecido e sem watchdog — o
 * lock dela nunca seria renovado.
 *
 * @module mcode-redis/registry
 */
import { createHash } from 'node:crypto'
import type { ResolvedRedisConfig, ResolvedRedisConnection } from './config.js'
import { createRedis, type CreateRedisOptions, type RedisService } from './service.js'

/**
 * Impressão digital dos parâmetros que definem a identidade de um serviço.
 *
 * A senha entra como hash, nunca em claro: a impressão é recalculada a cada chamada de
 * ferramenta e não tem motivo algum para carregar o segredo em memória ou em logs.
 */
function fingerprint(config: ResolvedRedisConfig, connection: ResolvedRedisConnection): string {
  const secret = createHash('sha256').update(connection.password).digest('hex')
  return JSON.stringify({
    connection: {
      name: connection.name,
      host: connection.host,
      port: connection.port,
      db: connection.db,
      username: connection.username,
      // O segredo entra apenas como resumo: o suficiente para notar que a senha mudou.
      passwordHash: secret,
      tls: connection.tls,
      keyPrefix: connection.keyPrefix,
      readOnly: connection.readOnly,
    },
    pool: config.pool,
    executor: config.executor,
    codec: config.codec,
    lock: config.lock,
  })
}

export interface RedisRegistryOptions extends CreateRedisOptions {
  /** Chamado quando um serviço termina de conectar; usado para o log do host. */
  onServiceReady?: (service: RedisService, error?: unknown) => void
}

export class RedisRegistry {
  private readonly services = new Map<string, RedisService>()
  private readonly fingerprints = new Map<string, string>()
  /** Paradas da rotina de renovação, uma por serviço vivo. */
  private readonly watchdogStops = new Map<string, () => void>()
  private readonly options: RedisRegistryOptions

  constructor(options: RedisRegistryOptions = {}) {
    this.options = options
  }

  /**
   * Sincroniza o registro com a configuração ativa: descarta os serviços de conexões removidas ou
   * renomeadas e recria os que tiveram algum parâmetro alterado.
   */
  sync(config: ResolvedRedisConfig): void {
    const active = new Map<string, string>()
    for (const connection of config.connections) {
      active.set(connection.name.toLowerCase(), fingerprint(config, connection))
    }
    for (const [key, service] of [...this.services.entries()]) {
      const nextFp = active.get(key)
      const prevFp = this.fingerprints.get(key)
      if (nextFp === undefined || (prevFp !== undefined && prevFp !== nextFp)) {
        this.services.delete(key)
        this.fingerprints.delete(key)
        // Para a renovação antes de derrubar o pool: um lock ainda vivo não deve ser renovado
        // por um serviço que já está saindo.
        this.stopWatchdog(key)
        void service.dispose().catch(() => {})
      }
    }
    for (const connection of config.connections) {
      const key = connection.name.toLowerCase()
      if (this.services.has(key)) continue
      const service = createRedis({
        connection,
        pool: config.pool,
        executor: config.executor,
        codec: config.codec,
        lock: config.lock,
      }, this.options)
      this.services.set(key, service)
      this.fingerprints.set(key, active.get(key) ?? fingerprint(config, connection))
      // O serviço entra em funcionamento aqui: sem `start()` o pool não aquece, o teste de saúde
      // não roda e o descarte de conexões ociosas não acontece.
      void service.start().then(
        () => this.options.onServiceReady?.(service),
        (error: unknown) => this.options.onServiceReady?.(service, error),
      )
      // O watchdog é o que impede um lock de longa duração de expirar durante a região crítica.
      this.watchdogStops.set(key, service.lock.startWatchdog())
    }
  }

  /** Obtém o serviço de uma conexão pelo nome; sem nome, devolve o da conexão padrão. */
  get(name?: string): RedisService {
    if (name === undefined || name.trim() === '') return this.defaultService()
    const key = name.trim().toLowerCase()
    const service = this.services.get(key)
    if (service === undefined) {
      const available = this.names().join(', ')
      throw new Error(
        'Nenhuma conexão Redis chamada "' + name.trim() + '" foi encontrada. '
        + 'Conexões disponíveis: ' + (available !== '' ? available : '(nenhuma)') + '. '
        + 'Use redis_list para ver a lista ou adicione a conexão no arquivo de configuração do plugin (~/.mcode-suite/redis.json).',
      )
    }
    return service
  }

  /** Serviço da conexão padrão (a primeira configurada). */
  defaultService(): RedisService {
    const first = this.services.values().next()
    if (first.done === true) {
      throw new Error('Nenhuma conexão Redis está configurada.')
    }
    return first.value
  }

  /** Nomes das conexões ativas, na ordem de configuração. */
  names(): string[] {
    return [...this.services.values()].map((service) => service.connectionName)
  }

  /** Mapa nome → serviço, para as plugins que quiserem acessar todas as conexões. */
  all(): Record<string, RedisService> {
    const out: Record<string, RedisService> = {}
    for (const [key, service] of this.services.entries()) {
      out[service.connectionName] = service
    }
    return out
  }

  /** Fecha todos os serviços registrados. */
  async dispose(): Promise<void> {
    const active = [...this.services.values()]
    this.services.clear()
    this.fingerprints.clear()
    for (const key of [...this.watchdogStops.keys()]) this.stopWatchdog(key)
    await Promise.allSettled(active.map((service) => service.dispose()))
  }

  private stopWatchdog(key: string): void {
    const stop = this.watchdogStops.get(key)
    if (stop === undefined) return
    this.watchdogStops.delete(key)
    try {
      stop()
    } catch {
      // Um descarte com falha não pode impedir o restante do desligamento.
    }
  }
}
