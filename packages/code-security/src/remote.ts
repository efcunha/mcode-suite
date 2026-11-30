/**
 * Camada de varredura remota: lê um snapshot do código-fonte a partir de
 * contêineres em um host remoto, via SSH.
 *
 * O código de aplicações deployadas em um VPS só é visível dentro do
 * contêiner (no host ficam apenas a imagem e os arquivos de orquestração),
 * por isso a varredura remota usa `podman exec <container> python3`: um
 * script de biblioteca padrão dentro do contêiner percorre os diretórios,
 * filtra binários e arquivos muito grandes e devolve o conteúdo em texto
 * como um manifesto JSON; localmente aplicamos exatamente o mesmo motor de
 * regras da varredura local.
 *
 * A transferência é inteiramente em texto (JSON), sem canal binário e sem
 * precisar descompactar tar localmente.
 *
 * @module mcode-code-security/remote
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Configuração da varredura remota (já resolvida). */
export interface RemoteScanConfig {
  /** Destino ssh, no formato admin@86.48.21.112. */
  host: string
  /** Caminho da chave privada (vazio usa a identidade padrão do ssh). */
  keyPath?: string
  /** Porta ssh, por padrão 22. */
  port?: number
  /** Caminho do cliente ssh. */
  sshPath: string
  /** Prefixo do comando remoto, por padrão sudo -n stackctl shell --. */
  command: string[]
  /** Nome de contêiner padrão. */
  container: string
  /** Caminho padrão dentro do contêiner. */
  path: string
  /** Opções extras do ssh -o. */
  sshOptions: string[]
}

/** Argumentos com apenas caracteres seguros não precisam de aspas; os demais são sempre envolvidos por aspas simples. */
const SAFE_ARG = /^[A-Za-z0-9_@%+=:,./-]+$/

/** Escape de aspas simples POSIX: transforma qualquer string em uma única palavra que o shell remoto pode restaurar com segurança. */
export function shellQuote(value: string): string {
  if (value === '') return "''"
  if (SAFE_ARG.test(value)) return value
  return "'" + value.replace(/'/g, "'\\''") + "'"
}

/** Expande o prefixo ~. */
export function expandHome(value: string): string {
  if (value === '~') return os.homedir()
  if (value.startsWith('~/') || value.startsWith('~\\')) return path.join(os.homedir(), value.slice(2))
  return value
}

/** Cliente ssh padrão: no Windows, prefere o OpenSSH que já vem com o sistema. */
export function defaultSshPath(): string {
  if (process.platform !== 'win32') return 'ssh'
  const bundled = path.join(process.env.WINDIR ?? 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe')
  return fs.existsSync(bundled) ? bundled : 'ssh'
}

/**
 * Script de coleta executado dentro do contêiner.
 *
 * Usa apenas a biblioteca padrão: percorre diretórios, ignora links
 * simbólicos e binários, limita o tamanho de cada arquivo e a quantidade de
 * arquivos e, por fim, imprime um manifesto JSON. O script é transmitido em
 * base64, evitando qualquer problema de escape de aspas.
 */
export const REMOTE_SCAN_SCRIPT = [
  'import json, os, sys',
  'root = sys.argv[1]',
  'max_files = int(sys.argv[2])',
  'max_bytes = int(sys.argv[3])',
  'skip = set(x for x in sys.argv[4].split(",") if x)',
  'files = []',
  'skipped = 0',
  'truncated = False',
  'for dirpath, dirnames, filenames in os.walk(root, followlinks=False):',
  '    dirnames[:] = sorted(d for d in dirnames if d not in skip)',
  '    for name in sorted(filenames):',
  '        if len(files) >= max_files:',
  '            truncated = True',
  '            break',
  '        full = os.path.join(dirpath, name)',
  '        rel = os.path.relpath(full, root).replace(os.sep, "/")',
  '        if any(p in skip for p in rel.split("/")):',
  '            skipped += 1',
  '            continue',
  '        try:',
  '            st = os.lstat(full)',
  '        except OSError:',
  '            skipped += 1',
  '            continue',
  '        if os.path.islink(full) or not os.path.isfile(full):',
  '            skipped += 1',
  '            continue',
  '        if st.st_size > max_bytes:',
  '            skipped += 1',
  '            continue',
  '        try:',
  '            handle = open(full, "rb")',
  '            try:',
  '                data = handle.read(max_bytes + 1)',
  '            finally:',
  '                handle.close()',
  '        except OSError:',
  '            skipped += 1',
  '            continue',
  '        if len(data) > max_bytes or b"\\x00" in data[:8192]:',
  '            skipped += 1',
  '            continue',
  '        try:',
  '            text = data.decode("utf-8")',
  '        except UnicodeDecodeError:',
  '            skipped += 1',
  '            continue',
  '        files.append({"path": rel, "text": text})',
  '    if truncated:',
  '        break',
  'sys.stdout.write(json.dumps({"files": files, "skipped": skipped, "truncated": truncated}))',
].join('\n')

/** Manifesto remoto: conteúdo dos arquivos coletados dentro do contêiner. */
export interface RemoteManifest {
  files: Array<{ path: string; text: string }>
  skipped: number
  truncated: boolean
}

/**
 * Monta o argv completo do ssh.
 *
 * O comando remoto tem esta forma:
 *   sudo -n stackctl shell -- podman exec <container> python3 -c '<script base64>' <root> <maxFiles> <maxBytes> <skip>
 */
export function buildRemoteScanArgv(
  remote: RemoteScanConfig,
  options: { container: string; path: string; maxFiles: number; maxBytes: number; skip: string[] },
): string[] {
  const script = Buffer.from(REMOTE_SCAN_SCRIPT, 'utf8').toString('base64')
  const python = 'import base64;exec(base64.b64decode("' + script + '"))'
  const remoteParts = [
    ...remote.command,
    'podman',
    'exec',
    options.container,
    'python3',
    '-c',
    python,
    options.path,
    String(options.maxFiles),
    String(options.maxBytes),
    options.skip.join(','),
  ]
  const argv = [remote.sshPath]
  if (remote.keyPath) argv.push('-i', remote.keyPath)
  argv.push('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=8')
  if (remote.port !== undefined && remote.port !== 22) argv.push('-p', String(remote.port))
  for (const option of remote.sshOptions) argv.push('-o', option)
  argv.push(remote.host, remoteParts.map(shellQuote).join(' '))
  return argv
}

/** Analisa o manifesto JSON devolvido pelo script dentro do contêiner. */
export function parseRemoteManifest(text: string): RemoteManifest {
  const trimmed = text.trim()
  if (trimmed === '') throw new Error('A coleta remota não retornou nada; confirme se o nome do contêiner, o caminho dentro do contêiner e o prefixo do comando remoto estão corretos.')
  let raw: unknown
  try {
    raw = JSON.parse(trimmed)
  } catch (error) {
    throw new Error('O resultado da coleta remota não é um JSON válido: ' + trimmed.slice(0, 200), { cause: error })
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('O resultado da coleta remota não é um objeto JSON.')
  const record = raw as Record<string, unknown>
  const files = Array.isArray(record.files) ? record.files : []
  return {
    files: files.flatMap((item) => {
      if (typeof item !== 'object' || item === null) return []
      const entry = item as Record<string, unknown>
      if (typeof entry.path !== 'string' || typeof entry.text !== 'string') return []
      return [{ path: entry.path, text: entry.text }]
    }),
    skipped: typeof record.skipped === 'number' && Number.isFinite(record.skipped) ? record.skipped : 0,
    truncated: record.truncated === true,
  }
}
