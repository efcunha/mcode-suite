/**
 * Análise da saída do engine de contêineres: ps / images / inspect.
 *
 * Compatível com as duas formas:
 *   - Docker: `--format json` imprime um JSON por linha (JSON Lines).
 *   - Podman: `--format json` imprime um array JSON (um único objeto também é JSON válido).
 *
 * @module mcode-docker/parse
 */

/** Resumo do contêiner. */
export interface ContainerInfo {
  id: string
  name: string
  image: string
  status: string
  state: string
}

function parseJsonLines(text: string, command: string): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = []
  let lineNumber = 0
  for (const line of text.split(/\r?\n/)) {
    lineNumber += 1
    const trimmed = line.trim()
    if (trimmed === '') continue
    let raw: unknown
    try {
      raw = JSON.parse(trimmed)
    } catch (error) {
      throw new Error('A saída de docker ' + command + ' na linha ' + lineNumber + ' não é um JSON válido.', { cause: error })
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new Error('A saída de docker ' + command + ' na linha ' + lineNumber + ' não é um objeto JSON.')
    }
    rows.push(raw as Record<string, unknown>)
  }
  return rows
}

/**
 * Analisa a saída JSON do engine de contêineres, compatível com JSON Lines (Docker) e array JSON (Podman).
 *
 * Tenta o parse completo primeiro: se der certo e for um array, pega os objetos um a um; se der certo e for um objeto, usa um único elemento; se falhar, cai para o parse linha a linha.
 * Assim a saída multilinha do Docker e o array do Podman seguem o mesmo caminho.
 */
export function parseJsonRecords(text: string, command: string): Record<string, unknown>[] {
  const trimmed = text.trim()
  if (trimmed === '') return []
  let whole: unknown
  try {
    whole = JSON.parse(trimmed)
  } catch {
    return parseJsonLines(text, command)
  }
  if (Array.isArray(whole)) {
    return whole.map((row, index) => {
      if (typeof row !== 'object' || row === null || Array.isArray(row)) {
        throw new Error('A saída de docker ' + command + ' no item ' + String(index + 1) + ' não é um objeto JSON.')
      }
      return row as Record<string, unknown>
    })
  }
  if (typeof whole !== 'object' || whole === null) {
    throw new Error('A saída de docker ' + command + ' na linha 1 não é um objeto JSON.')
  }
  return [whole as Record<string, unknown>]
}

/** Pega o primeiro campo string não vazio (Docker usa ID, Podman usa Id). */
function textField(raw: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = raw[key]
    if (typeof value === 'string' && value !== '') return value
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
  const first = raw[keys[0] ?? '']
  return typeof first === 'string' || typeof first === 'number' ? String(first) : ''
}

/** Nome do contêiner: no Docker é string, no Podman é array de strings. */
function namesField(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    const names = value.filter((item): item is string => typeof item === 'string' && item !== '')
    return names.length > 0 ? names[0]! : ''
  }
  return typeof value === 'number' ? String(value) : ''
}

/** Analisa cada linha do docker ps --format json; qualquer linha ruim é tratada como resultado incompleto. */
export function parsePsJson(text: string): ContainerInfo[] {
  return parseJsonRecords(text, 'ps').map((raw) => ({
    id: textField(raw, 'ID', 'Id'),
    name: namesField(raw.Names),
    image: textField(raw, 'Image'),
    status: textField(raw, 'Status'),
    state: textField(raw, 'State'),
  }))
}

/** Resumo da imagem. */
export interface ImageInfo {
  id: string
  repository: string
  tag: string
  size: string
  createdSince: string
}

/** Converte bytes em tamanho legível (no estilo HumanSize do Docker). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  const units = ['B', 'kB', 'MB', 'GB', 'TB', 'PB']
  if (bytes < 1000) return String(Math.round(bytes)) + 'B'
  let value = bytes
  let index = 0
  while (value >= 1000 && index < units.length - 1) {
    value /= 1000
    index += 1
  }
  const decimals = value >= 100 ? 0 : value >= 10 ? 1 : 3
  return value.toFixed(decimals) + units[index]
}

/** Converte timestamp no estilo "x minutos atrás" (igual ao CreatedSince do Docker). */
export function relativeTime(timestampMs: number, now: number = Date.now()): string {
  if (!Number.isFinite(timestampMs)) return ''
  const seconds = Math.max(0, Math.round((now - timestampMs) / 1000))
  if (seconds < 60) return seconds + (seconds === 1 ? ' second ago' : ' seconds ago')
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return minutes + (minutes === 1 ? ' minute ago' : ' minutes ago')
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago')
  const days = Math.round(hours / 24)
  if (days < 30) return days + (days === 1 ? ' day ago' : ' days ago')
  const months = Math.round(days / 30)
  if (months < 12) return months + (months === 1 ? ' month ago' : ' months ago')
  const years = Math.round(months / 12)
  return years + (years === 1 ? ' year ago' : ' years ago')
}

/** Tamanho da imagem: o Docker devolve string, o Podman devolve bytes. */
function sizeField(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return formatBytes(value)
  return ''
}

/** Data de criação: o Docker devolve CreatedSince, o Podman devolve Created(epoch) ou CreatedAt(ISO). */
function createdSinceField(raw: Record<string, unknown>): string {
  const since = raw.CreatedSince
  if (typeof since === 'string' && since !== '') return since
  const created = raw.Created
  const epoch = typeof created === 'number' ? created : typeof created === 'string' && created.trim() !== '' ? Number(created) : Number.NaN
  if (Number.isFinite(epoch) && epoch > 0) return relativeTime(epoch * 1000)
  const createdAt = raw.CreatedAt
  if (typeof createdAt === 'string' && createdAt !== '') {
    const parsed = Date.parse(createdAt)
    if (Number.isFinite(parsed)) return relativeTime(parsed)
  }
  return ''
}

/** Analisa cada linha do docker images --format json; qualquer linha ruim é tratada como resultado incompleto. */
export function parseImagesJson(text: string): ImageInfo[] {
  return parseJsonRecords(text, 'images').map((raw) => ({
    id: textField(raw, 'ID', 'Id'),
    repository: textField(raw, 'Repository'),
    tag: textField(raw, 'Tag'),
    size: sizeField(raw.Size),
    createdSince: createdSinceField(raw),
  }))
}

/** Resumo JSON do docker inspect. */
export function parseInspectJson(text: string): Record<string, unknown> {
  const raw = JSON.parse(text) as unknown
  if (!Array.isArray(raw) || raw.length === 0) return {}
  const first = raw[0] as Record<string, unknown>
  const config = (typeof first.Config === 'object' && first.Config !== null ? first.Config : {}) as Record<string, unknown>
  const networkSettings = (typeof first.NetworkSettings === 'object' && first.NetworkSettings !== null ? first.NetworkSettings : {}) as Record<string, unknown>
  const ports = Array.isArray(networkSettings.Ports) ? networkSettings.Ports as Array<Record<string, unknown>> : []
  const portList = ports.filter((port) => port.PublicPort !== undefined && port.PublicPort !== null)
  const bindings = typeof networkSettings.Ports === 'object' && networkSettings.Ports !== null && !Array.isArray(networkSettings.Ports)
    ? Object.entries(networkSettings.Ports as Record<string, unknown>).flatMap(([target, values]) => {
      if (!Array.isArray(values)) return []
      return values.flatMap(value => {
        if (typeof value !== 'object' || value === null || typeof value.HostPort !== 'string' || value.HostPort === '') return []
        const host = typeof value.HostIp === 'string' ? value.HostIp : ''
        return [(host ? (host.includes(':') ? '[' + host + ']' : host) + ':' : '') + value.HostPort + '->' + target]
      })
    }) : portList.map((port) => String(port.PublicPort) + '/' + String(port.Type ?? 'tcp'))
  return {
    id: typeof first.Id === 'string' ? first.Id.slice(0, 12) : String(first.Id ?? '').slice(0, 12),
    name: typeof first.Name === 'string' ? first.Name.replace(/^\//, '') : '',
    image: typeof config.Image === 'string' ? config.Image : '',
    state: (typeof first.State === 'object' && first.State !== null ? (first.State as Record<string, unknown>).Status : '') ?? '',
    running: (typeof first.State === 'object' && first.State !== null ? (first.State as Record<string, unknown>).Running : false) === true,
    startedAt: (typeof first.State === 'object' && first.State !== null ? (first.State as Record<string, unknown>).StartedAt : '') ?? '',
    ports: bindings,
  }
}
