/**
 * Scripts Lua do lock distribuído.
 *
 * O script de liberação compara o valor guardado na chave com o token do dono antes de apagar, e o
 * de renovação faz o mesmo antes de estender o TTL. Assim, um dono nunca apaga nem estende um lock
 * que já foi adquirido por outra pessoa.
 *
 * @module mcode-redis/lock/scripts
 */

/** KEYS[1] = chave do lock, ARGV[1] = token. Devolve 1 em caso de sucesso, 0 caso contrário. */
export const UNLOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1]
then
  return redis.call("del", KEYS[1])
else
  return 0
end`

/** KEYS[1] = chave do lock, ARGV[1] = token, ARGV[2] = ttl em ms. Devolve 1 ou 0. */
export const RENEW_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1]
then
  return redis.call("pexpire", KEYS[1], ARGV[2])
else
  return 0
end`
