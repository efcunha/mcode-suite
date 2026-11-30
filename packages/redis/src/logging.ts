/**
 * Logs com limitação de frequência.
 *
 * O ioredis emite um evento `error` a cada tentativa de conexão falha. Sem limitação, uma
 * instância do Redis fora do ar transformaria o log do host em Thousands of identical lines —
 * o que esconde as mensagens que importam. Aqui, mensagens repetidas do mesmo tipo são
 * reported uma vez por janela de tempo.
 *
 * @module mcode-redis/logging
 */

/** Logger com a mesma forma do logger do pool e da rotina de renovação. */
export interface ThrottleableLogger {
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

function messageKey(args: unknown[]): string {
  return args.map((arg) => (typeof arg === 'string' ? arg : String(arg))).join(' ')
}

/**
 * Envolve um logger e limita a frequência das mensagens repetidas.
 *
 * A chave da janela é o texto da mensagem: mensagens diferentes (por exemplo, conexões que
 * falham em instâncias diferentes) continuam aparecendo todas.
 */
export function createThrottledLogger(logger: ThrottleableLogger, intervalMs = 15_000): ThrottleableLogger {
  const lastSeen = new Map<string, number>()
  const throttled = (level: 'info' | 'warn' | 'error', args: unknown[]): void => {
    const key = level + '|' + messageKey(args)
    const now = Date.now()
    const previous = lastSeen.get(key)
    if (previous !== undefined && now - previous < intervalMs) return
    lastSeen.set(key, now)
    logger[level](...args)
  }
  return {
    info: (...args) => throttled('info', args),
    warn: (...args) => throttled('warn', args),
    error: (...args) => throttled('error', args),
  }
}
