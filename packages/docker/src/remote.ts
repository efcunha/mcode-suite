/**
 * Camada de execução remota: converte os comandos locais de contêiner em `ssh <host> '<comando remoto>'`.
 *
 * O runtime de contêineres da host remota costuma ser Podman rootless e pertence a outro usuário: o stackctl usa
 * runuser para trocar para deploy e só assim enxerga os contêineres de verdade. Por isso o prefixo do comando remoto é
 * configurável (remoteCommand) e o executável do engine remoto também (remoteBinary, padrão podman); o dockerPath
 * só ocupa argv[0] no modo local e é substituído pelo remoteBinary no modo remoto.
 *
 * argv é sempre um array, sem shell: apenas a string de comando montada para o shell remoto passa por escape POSIX.
 *
 * @module mcode-docker/remote
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { ProcessRunner } from './exec.js'

/** Configuração da conexão remota (já resolvida, sem defaults faltando). */
export interface RemoteConfig {
  /** Destino do ssh, no formato admin@86.48.21.112. */
  host: string
  /** Executável do engine remoto, padrão podman. */
  binary: string
  /** Prefixo do comando remoto, padrão sudo -n stackctl shell --. */
  command: string[]
  /** Caminho da chave privada (vazio usa a identidade padrão do ssh). */
  keyPath?: string
  /** Porta do ssh, padrão 22. */
  port?: number
  /** Caminho do cliente ssh. */
  sshPath: string
  /** Opções extras do ssh -o. */
  sshOptions: string[]
}

/** Argumentos com só caracteres seguros não precisam de aspas; os demais vão sempre entre aspas simples. */
const SAFE_ARG = /^[A-Za-z0-9_@%+=:,./-]+$/

/** Expande o prefixo ~ (no Windows usa USERPROFILE). */
export function expandHome(value: string): string {
  if (value === '~') return os.homedir()
  if (value.startsWith('~/') || value.startsWith('~\\')) return path.join(os.homedir(), value.slice(2))
  return value
}

/**
 * Escape POSIX de aspas simples: transforma qualquer string em uma única palavra que o shell remoto consegue restaurar com segurança.
 *
 * Aspas simples internas são tratadas como fechar-escapar-reabrir; string vazia usa '' para representar o argumento vazio.
 */
export function shellQuote(value: string): string {
  if (value === '') return "''"
  if (SAFE_ARG.test(value)) return value
  return "'" + value.replace(/'/g, "'\\''") + "'"
}

/**
 * Monta a string de comando que o host remota vai executar.
 *
 * O item 0 de localArgv é o caminho do engine local (dockerPath no modo local); no modo remoto ele é
 * substituído pelo remoteBinary e os demais argumentos são mantidos como estão.
 */
export function buildRemoteCommand(remote: RemoteConfig, localArgv: readonly string[]): string {
  const parts = [...remote.command, remote.binary, ...localArgv.slice(1)]
  return parts.map(shellQuote).join(' ')
}

/**
 * Monta o argv completo do ssh.
 *
 * A string do comando remoto vai inteira como último argumento entregue ao ssh: o OpenSSH a repassa ao shell
 * remoto como está, e como o escape de aspas já foi feito aqui, o lado remoto não expande nada de novo.
 */
export function buildSshArgv(remote: RemoteConfig, localArgv: readonly string[]): string[] {
  const argv = [remote.sshPath]
  if (remote.keyPath) argv.push('-i', remote.keyPath)
  argv.push('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=8')
  if (remote.port !== undefined && remote.port !== 22) argv.push('-p', String(remote.port))
  for (const option of remote.sshOptions) argv.push('-o', option)
  argv.push(remote.host, buildRemoteCommand(remote, localArgv))
  return argv
}

/**
 * Embrulha o runner local: reescreve os comandos de contêiner como chamada remota via ssh.
 *
 * A semântica da saída é preservada: no Podman os logs do contêiner vão para stderr, e a ferramenta docker_logs
 * já combina stdout/stderr, então não há tratamento duplicado aqui.
 */
export function createRemoteRunner(base: ProcessRunner, remote: RemoteConfig): ProcessRunner {
  return {
    async run(argv, options) {
      return base.run(buildSshArgv(remote, argv), options)
    },
  }
}

/** Cliente ssh padrão: no Windows prefere o OpenSSH que já vem com o sistema. */
export function defaultSshPath(): string {
  if (process.platform !== 'win32') return 'ssh'
  const windir = process.env.WINDIR ?? 'C:\\Windows'
  const bundled = path.join(windir, 'System32', 'OpenSSH', 'ssh.exe')
  return fs.existsSync(bundled) ? bundled : 'ssh'
}
