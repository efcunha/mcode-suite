/**
 * Sete ferramentas de contêiner voltadas ao modelo: docker_ps / docker_logs / docker_images / docker_inspect /
 * docker_exec / docker_manage / docker_health.
 *
 * @module dsh-docker/tools
 */
import { existsSync } from 'node:fs'
import { imagesArgs, inspectArgs, logsArgs, manageArgs, execArgs, psArgs, splitCommand } from './args.js'
import { assertContainerRef, type ResolvedDockerConfig } from './config.js'
import { type ProcessRunner, type RunResult } from './exec.js'
import { parseImagesJson, parseInspectJson, parsePsJson } from './parse.js'
import { dockerApprovalCheck, type DockerApprovalPolicy } from './approval.js'

export interface ContentBlock {
  type: 'text'
  text: string
}

export interface DockerToolDefinition {
  name: string
  description: string
  parameters: { type: 'object'; properties: Record<string, unknown>; required?: string[] }
  output: {
    schema: Record<string, unknown>
    render(args: unknown, value: unknown): ContentBlock[]
  }
  isConcurrencySafe?(args?: unknown): boolean
  execute(args: unknown, exec: unknown): Promise<unknown>
  timeoutMs?: number
}

function compileParameters(spec: Record<string, any>): { type: 'object'; properties: Record<string, unknown>; required?: string[] } {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const [key, prop] of Object.entries(spec)) {
    if (prop?.required === true) required.push(key)
    const node: Record<string, unknown> = {}
    if (typeof prop?.type === 'string') node.type = prop.type
    if (typeof prop?.description === 'string') node.description = prop.description
    if (prop?.items) node.items = prop.items
    properties[key] = node
  }
  return { type: 'object', properties, ...(required.length > 0 ? { required } : {}) }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}

function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function requiredString(args: Record<string, unknown>, key: string, label: string): string {
  const value = optionalString(args, key)
  if (value === undefined) throw new Error(label + ' (argumento ' + key + ') é obrigatório; forneça uma string não vazia.')
  return value
}

function executionSignal(exec: unknown): AbortSignal | undefined {
  if (typeof exec !== 'object' || exec === null) return undefined
  const signal = (exec as { signal?: unknown }).signal
  return signal instanceof AbortSignal ? signal : undefined
}

/**
 * Traduz o stderr original do docker em uma linha de «próximo passo» executável.
 *
 * Antes, uma saída não zero só avisava «confirme se o docker está disponível (docker version)»: daemon parado,
 * permissão insuficiente, nome de contêiner errado e porta em conflito ficavam idênticos, e o usuário só podia tentar de novo.
 * A saída original é preservada; aqui acrescentamos apenas a causa e a ação mais prováveis.
 */
export function dockerErrorHint(text: string): string | undefined {
  if (/Permission denied \(publickey/i.test(text)) return 'Falha na autenticação SSH: verifique a chave privada apontada por remoteKeyPath na configuração do plugin e se o usuário em remoteHost corresponde a essa chave.'
  if (/Could not resolve hostname|Name or service not known|node .* is not known/i.test(text)) return 'Não foi possível resolver o hostname SSH: verifique se o remoteHost da configuração do plugin está correto.'
  if (/Connection refused|No route to host|Connection timed out|Operation timed out/i.test(text)) return 'Não foi possível conectar via SSH à host remota: confirme se o VPS está online, se o firewall libera a porta SSH e se o remotePort está correto.'
  if (/sudo:.*password is required|user is not in the sudoers|NOPASSWD/i.test(text)) return 'O sudo remoto foi negado: o prefixo do comando precisa de sudo sem senha (sudo -n), ou ajuste o prefixo com remoteCommand.'
  if (/stackctl: not found|command not found.*stackctl/i.test(text)) return 'A host remota não tem stackctl: use remoteCommand para configurar o prefixo de comando correto (por exemplo sudo -n stackctl shell --).'
  if (/Cannot connect to the Docker daemon|Is the docker daemon running|docker\.sock: connect|open .*docker\.sock/i.test(text)) return 'O daemon está inacessível: inicie o Docker Desktop / dockerd (no Windows é preciso o backend WSL2 ou Hyper-V) e execute docker_health de novo.'
  if (/permission denied/i.test(text)) return 'Permissão insuficiente: no Linux/macOS adicione o usuário ao grupo docker e entre novamente; no Windows, inicie o Docker Desktop como administrador e tente de novo.'
  if (/command not found|not recognized as the name|ENOENT|no such file or directory/i.test(text)) return 'Comando docker não encontrado: instale a Docker CLI ou informe o caminho completo do executável em dockerPath na configuração do plugin.'
  if (/[Nn]o such container/i.test(text)) return 'Contêiner inexistente: use docker_ps all=true para descobrir o nome ou o ID real do contêiner (atenção ao caixa das letras) e tente de novo.'
  if (/[Nn]o such image/i.test(text)) return 'Imagem inexistente: use docker_images para ver as imagens locais ou rode docker pull para essa imagem antes.'
  if (/context deadline exceeded|i\/o timeout|timed out|timeout/i.test(text)) return 'Tempo limite do comando excedido: confirme o estado da máquina alvo e do contêiner e, se preciso, aumente o timeoutMs na configuração do plugin antes de tentar de novo.'
  if (/port is already allocated|address already in use/i.test(text)) return 'Porta já está em uso: use docker_ps para achar o contêiner que ocupa a porta e pare-o, ou use outra porta.'
  if (/Conflict\. The container name/i.test(text)) return 'Conflito de nome de contêiner: já existe um contêiner com esse nome; renomeie ou use docker_ps para achar o contêiner existente e parar/remover ele primeiro.'
  return undefined
}

async function runChecked(runner: ProcessRunner, argv: string[], timeoutMs: number, label: string, signal?: AbortSignal): Promise<RunResult> {
  signal?.throwIfAborted()
  const result = await runner.run(argv, { timeoutMs, ...(signal === undefined ? {} : { signal }) })
  signal?.throwIfAborted()
  if (result.exitCode !== 0) {
    const tail = result.stderr.trim().split(/\r?\n/).slice(-6).join(' | ')
    const next = dockerErrorHint(result.stderr) ?? 'Confirme se o docker está disponível (docker version).'
    throw new Error(label + ' falhou (código de saída ' + String(result.exitCode ?? 'null') + '): ' + (tail || 'sem saída de erro') + '. ' + next)
  }
  return result
}

const containerSchema = {
  type: 'object',
  properties: { id: { type: 'string' }, name: { type: 'string' }, image: { type: 'string' }, status: { type: 'string' }, state: { type: 'string' } },
  additionalProperties: true,
}

const psSchema = {
  type: 'object',
  properties: { count: { type: 'integer' }, all: { type: 'boolean' }, containers: { type: 'array', items: containerSchema } },
  additionalProperties: true,
}

const logsSchema = {
  type: 'object',
  properties: { container: { type: 'string' }, tail: { type: 'integer' }, text: { type: 'string' } },
  additionalProperties: true,
}

const inspectSchema = {
  type: 'object',
  properties: { container: { type: 'string' }, info: { type: 'object', additionalProperties: true } },
  additionalProperties: true,
}

const execSchema = {
  type: 'object',
  properties: { container: { type: 'string' }, exitCode: { type: 'integer' }, stdout: { type: 'string' } },
  additionalProperties: true,
}

const imagesSchema = {
  type: 'object',
  properties: { count: { type: 'integer' }, dangling: { type: 'boolean' }, images: { type: 'array', items: { type: 'object', additionalProperties: true } } },
  additionalProperties: true,
}

const manageSchema = {
  type: 'object',
  properties: { container: { type: 'string' }, action: { type: 'string' }, output: { type: 'string' } },
  additionalProperties: true,
}

/** Monta as sete definições de ferramenta. */
export function buildDockerTools(config: ResolvedDockerConfig, runner: ProcessRunner, policyOf: (execution: unknown) => DockerApprovalPolicy = () => 'unknown'): DockerToolDefinition[] {
  const cfg = config
  const timeout = cfg.timeoutMs

  const dockerPs: DockerToolDefinition = {
    name: 'docker_ps',
    isConcurrencySafe: () => true,
    description: 'Lista os contêineres Docker (com estado/imagem/situação de execução). Com all=true inclui os contêineres parados; name filtra pelo nome do contêiner.',
    parameters: compileParameters({
      all: { type: 'boolean', description: 'Se deve incluir os contêineres parados (padrão false).' },
      name: { type: 'string', description: 'Filtra pelo nome do contêiner (opcional, correspondência por substring).' },
    }),
    output: {
      schema: psSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const containers = Array.isArray(rec.containers) ? rec.containers : []
        if (containers.length === 0) {
          const onlyRunning = rec.all !== true
          return [{ type: 'text', text: onlyRunning
            ? 'Nenhum contêiner em execução. Próximo passo: use docker_ps all=true para ver os contêineres parados; se o Docker já estiver iniciado, também pode rodar docker_health.'
            : 'Nenhum contêiner (nem os parados). Próximo passo: use docker_images para confirmar se as imagens já foram baixadas localmente, ou docker_health para checar o daemon.' }]
        }
        const lines = ['Total de ' + containers.length + ' contêineres:']
        for (const item of containers) {
          const c = asRecord(item)
          const detail = typeof c.status === 'string' && c.status !== '' ? c.status : c.state
          lines.push('- ' + c.name + ' (' + c.image + ', ' + detail + ')')
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const args = asRecord(rawArgs)
      const all = args.all === true
      const result = await runChecked(runner, psArgs(cfg.dockerPath, all, optionalString(args, 'name')), timeout, 'docker ps', executionSignal(exec))
      const containers = parsePsJson(result.stdout)
      return { count: containers.length, all, containers }
    },
    timeoutMs: timeout,
  }

  const dockerLogs: DockerToolDefinition = {
    name: 'docker_logs',
    isConcurrencySafe: () => true,
    description: 'Mostra o final dos logs do contêiner. container é obrigatório; tail é o número de linhas (1-2000, padrão 100); com follow=true acompanha continuamente (sujeito ao tempo limite, em geral para observações curtas).',
    parameters: compileParameters({
      container: { type: 'string', required: true, description: 'Nome ou ID do contêiner (obrigatório).' },
      tail: { type: 'integer', description: 'Número de linhas de log, de 1 a 2000 (padrão 100).' },
      follow: { type: 'boolean', description: 'Se deve acompanhar continuamente (padrão false, sujeito ao tempo limite).' },
    }),
    output: {
      schema: logsSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const text = typeof rec.text === 'string' ? rec.text : ''
        if (text.trim() === '') {
          return [{ type: 'text', text: 'Os logs das últimas ' + String(rec.tail ?? '') + ' linhas do contêiner ' + rec.container + ' estão vazios: o processo talvez ainda não tenha escrito nada, o driver de log pode não ser o json-file, ou não houve gravação nesse período. Próximo passo: use docker_inspect para ver o estado e o horário de início, ou aumente o tail e busque de novo.' }]
        }
        return [{ type: 'text', text: 'Logs recentes do contêiner ' + rec.container + ':\n' + text }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const args = asRecord(rawArgs)
      const container = assertContainerRef(requiredString(args, 'container', 'Nome do contêiner'))
      const tailRaw = args.tail
      const tail = typeof tailRaw === 'number' && Number.isInteger(tailRaw) ? Math.min(2000, Math.max(1, tailRaw)) : 100
      const follow = args.follow === true
      const result = await runChecked(runner, logsArgs(cfg.dockerPath, container, tail, follow), follow ? Math.min(timeout, 30000) : timeout, 'docker logs', executionSignal(exec))
      // Successful docker logs forwards the container's stderr separately too.
      // Both buffers are preserved; their original interleaving is unavailable.
      const separator = result.stdout && result.stderr && !result.stdout.endsWith('\n') ? '\n' : ''
      return { container, tail, text: result.stdout + separator + result.stderr }
    },
    timeoutMs: timeout,
  }

  const dockerImages: DockerToolDefinition = {
    name: 'docker_images',
    isConcurrencySafe: () => true,
    description: 'Lista as imagens Docker locais (repositório/tag/tamanho/data de criação). Com dangling=true lista apenas as imagens pendentes que não são referenciadas por nenhuma tag.',
    parameters: compileParameters({
      dangling: { type: 'boolean', description: 'Se deve listar apenas as imagens pendentes (padrão false).' },
    }),
    output: {
      schema: imagesSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const images = Array.isArray(rec.images) ? rec.images : []
        const lines = ['Total de ' + images.length + ' imagens:']
        for (const item of images) {
          const image = asRecord(item)
          lines.push('- ' + image.repository + ':' + image.tag + ' (' + image.size + ', ' + image.createdSince + ')')
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const args = asRecord(rawArgs)
      const dangling = args.dangling === true
      const result = await runChecked(runner, imagesArgs(cfg.dockerPath, dangling), timeout, 'docker images', executionSignal(exec))
      const images = parseImagesJson(result.stdout)
      return { count: images.length, dangling, images }
    },
    timeoutMs: timeout,
  }

  const dockerInspect: DockerToolDefinition = {
    name: 'docker_inspect',
    isConcurrencySafe: () => true,
    description: 'Mostra os detalhes do contêiner: imagem, situação de execução, horário de início e mapeamento de portas.',
    parameters: compileParameters({
      container: { type: 'string', required: true, description: 'Nome ou ID do contêiner (obrigatório).' },
    }),
    output: {
      schema: inspectSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const info = asRecord(rec.info)
        const ports = Array.isArray(info.ports) && info.ports.length > 0 ? info.ports.join(', ') : 'sem mapeamento de portas'
        const started = typeof info.startedAt === 'string' && info.startedAt !== '' ? ', iniciado em ' + info.startedAt : ''
        const state = typeof info.state === 'string' && info.state !== '' ? info.state : (info.running === true ? 'running' : 'exited')
        return [{ type: 'text', text: 'Contêiner ' + info.name + ' (' + info.image + '): ' + state + started + ', portas: ' + ports + '. Próximo passo: docker_logs para ver os logs, docker_exec para entrar no contêiner e investigar.' }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const args = asRecord(rawArgs)
      const container = assertContainerRef(requiredString(args, 'container', 'Nome do contêiner'))
      const result = await runChecked(runner, inspectArgs(cfg.dockerPath, container), timeout, 'docker inspect', executionSignal(exec))
      return { container, info: parseInspectJson(result.stdout) }
    },
    timeoutMs: timeout,
  }

  const dockerExec: DockerToolDefinition = {
    name: 'docker_exec',
    description: 'Executa um comando dentro do contêiner (por padrão passa pela porta de aprovação). Informe exatamente um entre command e argv. Prefira o array de argumentos argv, que preserva espaços, aspas e argumentos vazios com precisão; command aceita aspas e escapes. O host não faz expansão de shell. Retorna o código de saída e o stdout.',
    parameters: compileParameters({
      container: { type: 'string', required: true, description: 'Nome ou ID do contêiner (obrigatório).' },
      command: { type: 'string', description: 'String de comando, como ls -la; escolha entre command e argv.' },
      argv: { type: 'array', items: { type: 'string' }, description: 'Argumentos exatos do comando, no máximo 128 itens, como ["sh", "-c", "cat /etc/hosts"]; escolha entre argv e command.' },
    }),
    output: {
      schema: execSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        return [{ type: 'text', text: 'Execução no contêiner ' + rec.container + ' concluída (código de saída ' + rec.exitCode + '):\n' + rec.stdout }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const args = asRecord(rawArgs)
      const container = assertContainerRef(requiredString(args, 'container', 'Nome do contêiner'))
      if ((args.command !== undefined) === (args.argv !== undefined)) throw new Error('Informe exatamente um entre command e argv.')
      const command = args.argv !== undefined ? args.argv : splitCommand(requiredString(args, 'command', 'Comando'))
      if (!Array.isArray(command) || command.length === 0 || command.length > 128 || command.some(part => typeof part !== 'string' || part.includes('\0')) || typeof command[0] !== 'string' || !command[0].trim() || command.reduce((size, part) => size + part.length, 0) > 32768) throw new Error('Argumentos de comando inválidos: argv precisa conter de 1–128 strings, o primeiro item não vazio, tamanho total de no máximo 32768 caracteres e sem NUL.')
      const result = await runChecked(runner, execArgs(cfg.dockerPath, container, command), timeout, 'docker exec', executionSignal(exec))
      return { container, exitCode: result.exitCode, stdout: result.stdout }
    },
    timeoutMs: timeout,
  }

  const dockerManage: DockerToolDefinition = {
    name: 'docker_manage',
    description: 'Gerenciamento do ciclo de vida do contêiner: start / stop / restart / rm (o rm força a remoção). stop/restart/rm passam pela porta de aprovação por padrão e só são executados após a aprovação.',
    parameters: compileParameters({
      container: { type: 'string', required: true, description: 'Nome ou ID do contêiner (obrigatório).' },
      action: { type: 'string', required: true, description: 'Ação: start / stop / restart / rm (obrigatório).' },
    }),
    output: {
      schema: manageSchema,
      render: (_args, value) => {
        const rec = asRecord(value)
        const output = typeof rec.output === 'string' && rec.output.trim() !== '' ? '\n' + rec.output : ''
        return [{ type: 'text', text: 'A ação ' + rec.action + ' foi executada no contêiner ' + rec.container + '. Próximo passo: use docker_ps para confirmar o estado atual.' + output }]
      },
    },
    async execute(rawArgs: unknown, exec: unknown) {
      const args = asRecord(rawArgs)
      const container = assertContainerRef(requiredString(args, 'container', 'Nome do contêiner'))
      const action = requiredString(args, 'action', 'Ação')
      if (!['start', 'stop', 'restart', 'rm'].includes(action)) throw new Error('A action deve ser start / stop / restart / rm (atual: ' + action + ').')
      const result = await runChecked(runner, manageArgs(cfg.dockerPath, action as 'start' | 'stop' | 'restart' | 'rm', container), timeout, 'docker ' + action, executionSignal(exec))
      return { container, action, output: result.stdout.trim() }
    },
    timeoutMs: timeout,
  }

  const dockerHealth: DockerToolDefinition = {
    name: 'docker_health',
    isConcurrencySafe: () => true,
    description: 'Auto-verificação do dsh-docker: confere se a docker CLI e o daemon estão disponíveis (executa docker version) e resume as configurações de segurança (porta de aprovação do exec e do manage destrutivo, tempo limite). Em caso de problema, rode esta ferramenta primeiro para localizar a causa.',
    parameters: compileParameters({}),
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => {
        const rec = asRecord(value)
        const checks = Array.isArray(rec.checks) ? rec.checks : []
        const lines = ['Auto-verificação do dsh-docker' + (rec.ok === true ? ': tudo certo.' : ': problemas encontrados.')]
        const failed: string[] = []
        for (const item of checks) {
          const c = asRecord(item)
          lines.push('- ' + c.name + ': ' + (c.ok === true ? '✅ ' : '❌ ') + String(c.detail ?? ''))
          if (c.ok !== true) failed.push(String(c.name))
        }
        if (failed.length > 0) {
          lines.push('', 'Próximo passo:')
          if (failed.some((name) => name.includes('daemon'))) {
            lines.push(cfg.remote
              ? '  · Quando a host remota estiver inacessível, verifique primeiro o SSH (remoteHost / remoteKeyPath / porta / firewall) e depois confirme se o prefixo remoteCommand (padrão sudo -n stackctl shell --) e o remoteBinary (padrão podman) estão corretos.'
              : '  · Depois de iniciar o Docker Desktop / dockerd, rode docker_health de novo; se o comando não for encontrado, informe o caminho completo em dockerPath na configuração do plugin.')
          }
          if (failed.some(name => name.includes('porta de aprovação'))) lines.push('  · Quando a porta de aprovação não estiver disponível, mude a política de aprovação da sessão para um modo que permita perguntar (ask), ou peça ao usuário para definir explicitamente execApproval / manageApproval = false (depois disso não há mais perguntas, use com cuidado).')
          if (!failed.some(name => name.includes('porta de aprovação')) && !failed.some(name => name.includes('daemon'))) lines.push('  · Depois de tratar os itens ❌ acima conforme a explicação, rode docker_health de novo para conferir.')
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(_rawArgs: unknown, exec: unknown) {
      const checks: Array<Record<string, unknown>> = []
      let ok = true
      const remote = cfg.remote
      const engineName = remote ? 'remote daemon' : 'docker daemon'
      try {
        const result = await runChecked(runner, [cfg.dockerPath, 'version', '--format', '{{.Server.Version}}'], 15000, 'docker version', executionSignal(exec))
        checks.push({ name: engineName, ok: true, detail: 'server ' + result.stdout.trim() + (remote ? ' via ssh ' + remote.host : '') })
      } catch (error) {
        if (executionSignal(exec)?.aborted === true) throw error
        ok = false
        checks.push({ name: engineName, ok: false, detail: error instanceof Error ? error.message : String(error) })
      }
      const policy = policyOf(exec)
      checks.push({ name: 'porta de aprovação de exec', ...dockerApprovalCheck(cfg.execApproval, policy, 'execApproval') })
      checks.push({ name: 'porta de aprovação de manage', ...dockerApprovalCheck(cfg.manageApproval, policy, 'manageApproval') })
      checks.push({ name: 'configuração de tempo limite', ok: true, detail: 'timeoutMs=' + cfg.timeoutMs + ', graceMs=' + cfg.graceMs })
      if (remote) {
        const keyPresent = remote.keyPath === undefined || remote.keyPath === '' ? true : existsSync(remote.keyPath)
        checks.push({
          name: 'chave SSH',
          ok: keyPresent,
          detail: remote.keyPath === undefined || remote.keyPath === '' ? 'não especificado, usando a identidade padrão do ssh' : remote.keyPath + (keyPresent ? ' (existe)' : ' (não existe)'),
        })
        checks.push({ name: 'alvo SSH', ok: true, detail: remote.host + (remote.port && remote.port !== 22 ? ':' + String(remote.port) : '') })
      }
      checks.push({ name: 'comando docker', ok: true, detail: remote ? remote.binary + ' via ssh ' + remote.host + ' (' + remote.command.join(' ') + ')' : cfg.dockerPath + ' (pode ser sobrescrito pela configuração dockerPath)' })
      return { ok: ok && checks.every(check => check.ok === true), plugin: 'dsh-docker', approvalPolicy: policy, checks }
    },
    timeoutMs: 20000,
  }

  return [dockerPs, dockerLogs, dockerImages, dockerInspect, dockerExec, dockerManage, dockerHealth]
}
