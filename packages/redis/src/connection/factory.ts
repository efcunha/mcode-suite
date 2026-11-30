/**
 * Fábrica de conexões: transforma uma conexão resolvida em um cliente ioredis pronto para uso.
 *
 * @module mcode-redis/connection/factory
 */
// A ponte de require entra antes do ioredis: no bundle ESM, e' ela que permite ao driver
// (CommonJS) resolver os modulos nativos do Node.
import '../node-require.js'
import { Redis, type RedisOptions } from 'ioredis'
import type { ResolvedRedisConnection } from '../config.js'
import { RedisPluginError, type Topology } from '../types.js'

/** O tipo concreto de cliente usado em todo o plugin. */
export type RedisClient = Redis

/** Fábrica que cria conexões cruas para uma topologia. */
export interface ConnectionFactory {
  readonly topology: Topology
  /** Cria um cliente (e já inicia a conexão). */
  create(): RedisClient
}

/** Construtor de cliente opcional — usado pelos testes (ioredis-mock ou dublê em memória). */
export type ClientCtor = new (options: RedisOptions | string) => RedisClient

/**
 * Monta as opções do ioredis para a conexão resolvida.
 *
 * As opções são SEMPRE montadas a partir dos campos já resolvidos (host, porta, banco, usuário,
 * senha, TLS). A URI original não é repassada ao ioredis: a precedência documentada é "os campos
 * explícitos têm prioridade sobre a URI", e devolver a URI crua faria o cliente ignorar a senha
 * explícita, a senha da variável de ambiente e o `tls: false` — conectando de um jeito diferente
 * do que a configuração (e o painel) dizem.
 */
export function buildClientOptions(connection: ResolvedRedisConnection): RedisOptions {
  const options: RedisOptions = {
    host: connection.host,
    port: connection.port,
    db: connection.db,
    // O executor é dono do tempo limite e da repetição; o cliente fica previsível.
    lazyConnect: false,
    enableOfflineQueue: true,
    maxRetriesPerRequest: null,
    keepAlive: 10_000,
    // Falha a tentativa de conexão em vez de ficar pendurado no estado `connecting`, para que uma
    // conexão que nunca chega ao Redis seja exposta (e descartada) rapidamente.
    connectTimeout: 10_000,
    // Limita o recuo da reconexão. O disconnect()/quit() explícito do pool encerra a reconexão de
    // vez; isto apenas molda quedas inesperadas.
    retryStrategy: (times: number) => Math.min(times * 200, 5_000),
  }
  if (connection.username !== '') options.username = connection.username
  if (connection.password !== '') options.password = connection.password
  if (connection.tls === true) options.tls = {}
  else if (connection.tls !== false) options.tls = connection.tls
  return options
}

/**
 * Cria a fábrica de conexões para a configuração resolvida.
 *
 * `errorIntervalMs` limita a frequência com que a mesma falha de conexão é registrada: o ioredis
 * emite um `error` a cada tentativa, e uma instância fora do ar geraria uma linha a cada poucos
 * segundos, escondendo as mensagens que importam.
 */
export function createConnectionFactory(
  connection: ResolvedRedisConnection,
  ctor?: ClientCtor,
  logger?: { error(...args: unknown[]): void },
  errorIntervalMs = 300_000,
): ConnectionFactory {
  const RedisCtor: ClientCtor = ctor ?? (Redis as unknown as ClientCtor)
  const lastErrorAt = new Map<string, number>()
  return {
    topology: 'standalone',
    create: () => {
      const client = new RedisCtor(buildClientOptions(connection))
      // O ioredis emite `error` a cada tentativa de conexão falha. Sem um listener, o Node
      // transforma o evento em "Unhandled error event" e derruba o processo; com o listener
      // limitado, a falha aparece no log sem virar enxurrada.
      if (typeof client.on === 'function') {
        client.on('error', (error: unknown) => {
          const message = error instanceof Error ? error.message : String(error)
          const now = Date.now()
          const previous = lastErrorAt.get(message)
          if (previous !== undefined && now - previous < errorIntervalMs) return
          lastErrorAt.set(message, now)
          logger?.error('[mcode-redis] erro de conexão com o Redis: ' + message)
        })
      }
      return client
    },
  }
}

/**
 * Valida a topologia pedida. Somente `standalone` existe nesta versão; `sentinel` e `cluster` são
 * pontos de extensão reservados e falham de forma explícita em vez de conectarem errado.
 */
export function assertTopology(topology: Topology): void {
  if (topology === 'standalone') return
  throw new RedisPluginError(
    'A topologia "' + topology + '" ainda não é implementada; somente "standalone" é suportada. '
    + 'Abra issue no repositório do plugin para solicitar o suporte a sentinela ou cluster.',
  )
}
