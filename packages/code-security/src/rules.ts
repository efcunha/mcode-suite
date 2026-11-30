/**
 * Biblioteca determinística de regras de segurança. Cada regra reporta apenas
 * padrões factuais, sem sugestões de correção.
 *
 * @module mcode-code-security/rules
 */

import type { Severity } from './config.js'

export type Language = 'javascript' | 'python' | 'go' | 'java' | 'ruby' | 'php' | 'shell' | 'yaml' | 'dockerfile' | 'json' | 'env' | 'any'

export interface SecurityRule {
  id: string
  title: string
  cwe: string
  severity: Severity
  confidence: 'high' | 'medium' | 'low'
  languages: Language[]
  patterns: RegExp[]
  message: string
  fileLevel?: boolean
}

const JS: Language[] = ['javascript']
const PY: Language[] = ['python']
const JAVA: Language[] = ['java']
const SHELL: Language[] = ['shell']
const YAML: Language[] = ['yaml']
const DOCKER: Language[] = ['dockerfile']
const ALL: Language[] = ['any']

export const RULES: readonly SecurityRule[] = Object.freeze([
  { id: 'SEC-001', title: 'Execução dinâmica de código com eval / Function em JavaScript', cwe: 'CWE-95', severity: 'critical', confidence: 'high', languages: JS, patterns: [/\beval\s*\(/, /\bnew\s+Function\s*\(/], message: 'Execução dinâmica de código via eval ou new Function foi encontrada.' },
  { id: 'SEC-002', title: 'Comandos executados via shell com exec do Node.js', cwe: 'CWE-78', severity: 'high', confidence: 'high', languages: JS, patterns: [/\bexecSync\s*\(/, /child_process\s*\.\s*exec(?:Sync)?\s*\(/], message: 'child_process exec/execSync interpreta a string de comando por meio do shell.' },
  { id: 'SEC-003', title: 'spawn do Node.js com shell: true', cwe: 'CWE-78', severity: 'high', confidence: 'high', languages: JS, patterns: [/\bspawn(?:Sync)?\s*\([^)]*\{\s*shell\s*:\s*true/], message: 'spawn habilitou explicitamente a interpretação pelo shell.' },
  { id: 'SEC-004', title: 'Python subprocess com shell=True', cwe: 'CWE-78', severity: 'critical', confidence: 'high', languages: PY, patterns: [/\bsubprocess\.(?:run|call|Popen|check_output|check_call)\s*\([^)]*shell\s*=\s*True/], message: 'Chamada de subprocess com shell=True habilitada.' },
  { id: 'SEC-005', title: 'Python os.system / popen', cwe: 'CWE-78', severity: 'high', confidence: 'high', languages: PY, patterns: [/\bos\.(?:system|popen)\s*\(/], message: 'Comandos shell executados com os.system/os.popen.' },
  { id: 'SEC-006', title: 'Download e execução via pipe no shell', cwe: 'CWE-78', severity: 'critical', confidence: 'high', languages: SHELL, patterns: [/\bcurl\b[^|\n]*\|\s*(?:sudo\s+)?(?:ba|z|k|da)?sh\b/i, /\bwget\b[^|\n]*\|\s*(?:sudo\s+)?(?:ba|z|k|da)?sh\b/i], message: 'O conteúdo baixado é entregue ao shell para execução diretamente pelo pipe.' },
  { id: 'SEC-007', title: 'Concatenação de strings SQL em JavaScript', cwe: 'CWE-89', severity: 'high', confidence: 'medium', languages: JS, patterns: [/['"](?:SELECT|INSERT|UPDATE|DELETE)\b[^'"]*['"]\s*\+/i, /\bquery\s*=\s*['"][^'"]*['"]\s*\+/i], message: 'Instrução SQL montada por concatenação com variáveis, possivelmente vulnerável a injeção.' },
  { id: 'SEC-008', title: 'Formatação de strings SQL em Python', cwe: 'CWE-89', severity: 'high', confidence: 'medium', languages: PY, patterns: [/\.execute\s*\([^)]*(?:%\s*\(|%\s*[a-z_]|\bf\s*['"]|\+\s*str\()/i], message: 'Instrução SQL executada com formatação ou concatenação de strings.' },
  { id: 'SEC-009', title: 'Ponto de escrita em HTML exige revisão da origem da entrada', cwe: 'CWE-79', severity: 'medium', confidence: 'low', languages: JS, patterns: [/\.innerHTML\s*=/, /\bdangerouslySetInnerHTML\b/], message: 'Foi encontrado um ponto de escrita em HTML. Isto é uma indicação de padrão e ainda não prova que a entrada não foi sanitizada; chamadas verificadas de DOMPurify.sanitize não são reportadas.' },
  { id: 'SEC-010', title: 'Redirecionamento aberto', cwe: 'CWE-601', severity: 'medium', confidence: 'medium', languages: JS, patterns: [/\bredirect\s*\(\s*(?:req|request)\.(?:query|params|body)/i, /\blocation\s*=\s*(?:req|request)\.(?:query|params|body)/i], message: 'O destino do redirecionamento vem diretamente dos parâmetros da requisição.' },

  { id: 'SEC-101', title: 'Desserialização com pickle em Python', cwe: 'CWE-502', severity: 'critical', confidence: 'high', languages: PY, patterns: [/\bpickle\.(?:loads?)\s*\(/], message: 'pickle desserializa dados não confiáveis.' },
  { id: 'SEC-102', title: 'Análise insegura com yaml.load em Python', cwe: 'CWE-502', severity: 'high', confidence: 'medium', languages: PY, patterns: [/\byaml\.load\s*\(/], message: 'yaml.load foi usado sem SafeLoader.' },
  { id: 'SEC-103', title: 'Desserialização nativa do Java', cwe: 'CWE-502', severity: 'high', confidence: 'medium', languages: JAVA, patterns: [/\bObjectInputStream\b/, /\.readObject\s*\(/], message: 'Desserialização nativa de objetos Java foi usada.' },
  { id: 'SEC-104', title: 'Desserialização perigosa em Ruby', cwe: 'CWE-502', severity: 'high', confidence: 'medium', languages: ['ruby'], patterns: [/\bMarshal\.load\s*\(/, /\bYAML\.load\s*\(/], message: 'Ruby desserializa objetos não confiáveis.' },
  { id: 'SEC-105', title: 'Desserialização em PHP', cwe: 'CWE-502', severity: 'high', confidence: 'medium', languages: ['php'], patterns: [/\bunserialize\s*\(/], message: 'unserialize processa entrada não confiável.' },

  { id: 'SEC-201', title: 'Hash fraco usado em contexto de segurança', cwe: 'CWE-328', severity: 'high', confidence: 'medium', languages: ALL, patterns: [/\bcreateHash\s*\(\s*['"]?(?:md5|sha1)['"]?/i, /\bhashlib\.(?:md5|sha1)\s*\(/i, /\b(?:md5|sha1)(?:sum)?\s+/i], message: 'Hash fraco MD5 / SHA1 em uso.' },
  { id: 'SEC-202', title: 'Modo de criptografia de blocos ECB', cwe: 'CWE-327', severity: 'high', confidence: 'medium', languages: ALL, patterns: [/aes[-_/]?\d*[-_/]?ecb/i, /['"]AES\/ECB/i], message: 'Modo de criptografia ECB em uso.' },
  { id: 'SEC-203', title: 'IV / chave codificados no código-fonte', cwe: 'CWE-321', severity: 'high', confidence: 'medium', languages: ALL, patterns: [/\.createCipher(?:iv)?\s*\([^)]*['"][A-Za-z0-9+/=]{12,}['"]/, /\b(?:iv|key|secret)\s*[:=]\s*['"][A-Za-z0-9+/=]{16,}['"]/i], message: 'Chave de criptografia ou IV codificados literalmente no código-fonte.' },
  { id: 'SEC-204', title: 'JWT com alg none / sem validação de assinatura', cwe: 'CWE-347', severity: 'critical', confidence: 'high', languages: JS, patterns: [/['"]?alg['"]?\s*[:=]\s*['"]?none['"]?/i, /\bjwt\.verify\s*\([^)]*\{\s*algorithms\s*:\s*\[\s*['"]none/i], message: 'O JWT aceita o algoritmo none ou não valida a assinatura.' },
  { id: 'SEC-205', title: 'Validação de TLS desativada', cwe: 'CWE-295', severity: 'high', confidence: 'high', languages: ALL, patterns: [/rejectUnauthorized\s*:\s*false/, /\bverify\s*=\s*False/, /InsecureSkipVerify\s*:\s*true/], message: 'A validação do certificado TLS foi desativada explicitamente.' },
  { id: 'SEC-206', title: 'Math.random usado em lógica sensível à segurança', cwe: 'CWE-330', severity: 'low', confidence: 'low', languages: JS, patterns: [/\bMath\.random\s*\(/], message: 'Math.random, que não é seguro para fins criptográficos, está em uso.' },
  { id: 'SEC-207', title: 'Shell desativa a validação do certificado TLS', cwe: 'CWE-295', severity: 'high', confidence: 'high', languages: SHELL, patterns: [/\bcurl\b[^\n]*(?:-k\b|--insecure\b)/, /\bwget\b[^\n]*--no-check-certificate\b/, /\bgit\b[^\n]*-c\s+http\.sslVerify\s*=\s*false\b/i, /\bnpm\b[^\n]*--strict-ssl\s*=\s*false\b/i], message: 'Ferramentas de linha de comando para download e acesso desativaram a validação do certificado TLS.' },

  { id: 'SEC-301', title: 'Senha codificada no código-fonte', cwe: 'CWE-798', severity: 'critical', confidence: 'high', languages: ALL, patterns: [/(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{4,}['"]/i], message: 'Senha codificada em texto claro no código-fonte.' },
  { id: 'SEC-302', title: 'Token / chave de API codificados no código-fonte', cwe: 'CWE-798', severity: 'high', confidence: 'medium', languages: ALL, patterns: [/(?:api[_-]?key|secret[_-]?key|access[_-]?key|auth[_-]?token)\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}['"]/i], message: 'Token de acesso ou chave de API codificados literalmente no código-fonte.' },
  { id: 'SEC-303', title: 'Material de chave privada', cwe: 'CWE-798', severity: 'critical', confidence: 'high', languages: ALL, patterns: [/-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/], message: 'Conteúdo de arquivo de chave privada detectado.', fileLevel: true },
  { id: 'SEC-304', title: 'Possível chave de alta entropia', cwe: 'CWE-798', severity: 'medium', confidence: 'medium', languages: ALL, patterns: [], message: 'String de alta entropia detectada; pode ser uma chave ou um token.' },

  { id: 'SEC-401', title: 'chmod 777', cwe: 'CWE-732', severity: 'high', confidence: 'high', languages: ALL, patterns: [/(?:chmod|os\.chmod|fs\.chmod)\b[^\n;]*(?:777|0o777|0o?0777)/, /chmod\s+(?:-R\s+)?777/], message: 'Permissões do arquivo definidas como 777.' },
  { id: 'SEC-402', title: 'Docker no modo privileged', cwe: 'CWE-250', severity: 'high', confidence: 'high', languages: DOCKER, patterns: [/--privileged/], message: 'O contêiner é executado no modo privilegiado (privileged).' },
  { id: 'SEC-403', title: 'CORS com curinga', cwe: 'CWE-942', severity: 'medium', confidence: 'medium', languages: JS, patterns: [/(?:origin|allowedOrigins?)\s*[:=]\s*['"]?\*['"]?/i], message: 'O CORS permite qualquer origem.' },
  { id: 'SEC-404', title: 'npm com auditoria de segurança desativada', cwe: 'CWE-693', severity: 'medium', confidence: 'high', languages: ['json', 'any'], patterns: [/"audit"\s*:\s*false/i, /^audit\s*=\s*false\b/im], message: 'A auditoria de dependências foi desativada explicitamente.', fileLevel: true },
  { id: 'SEC-405', title: 'Instalação de dependências com force / legacy-peer-deps', cwe: 'CWE-693', severity: 'medium', confidence: 'high', languages: SHELL, patterns: [/--force\b/, /--legacy-peer-deps\b/], message: 'A instalação de pacotes usou flags que contornam os gates de segurança e compatibilidade.' },
  { id: 'SEC-406', title: 'Docker usando a tag latest', cwe: 'CWE-1104', severity: 'low', confidence: 'high', languages: DOCKER, patterns: [/\bFROM\s+\S+:latest\b/i], message: 'A imagem base usa a tag flutuante latest.' },

  { id: 'SEC-501', title: 'Log de variável sensível', cwe: 'CWE-532', severity: 'medium', confidence: 'medium', languages: ALL, patterns: [/(?:console\.log|log\.(?:info|debug)|print|printf|log\b)\s*\([^)]*(?:password|secret|token|api[_-]?key)/i], message: 'A saída de log contém uma variável potencialmente sensível.' },
  { id: 'SEC-502', title: 'Mensagem de erro expõe detalhes internos', cwe: 'CWE-209', severity: 'low', confidence: 'medium', languages: JS, patterns: [/\.send\s*\(\s*(?:err|error)\.stack/i, /\bres\.(?:json|send)\s*\(\s*(?:err|error)\.message/i], message: 'A resposta de erro retorna diretamente o stack trace ou a mensagem interna do erro.' },

  { id: 'SEC-601', title: 'Concatenação de caminho a partir de parâmetros da requisição', cwe: 'CWE-22', severity: 'high', confidence: 'medium', languages: JS, patterns: [/(?:path\.join|readFile(?:Sync)?|writeFile(?:Sync)?|open(?:Sync)?)\s*\([^)]*(?:req|request)\.(?:query|params|body)/i], message: 'O caminho do arquivo é montado com parâmetros da requisição.' },
  { id: 'SEC-602', title: 'SSRF: destino da requisição vem da entrada do usuário', cwe: 'CWE-918', severity: 'high', confidence: 'medium', languages: JS, patterns: [/(?:fetch|axios\.get|axios\(|request\()\s*\(\s*(?:req|request)\.(?:query|params|body)/i], message: 'A URL da requisição vem diretamente da entrada do usuário.' },

  { id: 'SEC-011', title: 'Função de execução de comandos do PHP', cwe: 'CWE-78', severity: 'critical', confidence: 'high', languages: ['php'], patterns: [/\b(?:system|exec|shell_exec|passthru|proc_open)\s*\(/], message: 'Função de execução de comandos do PHP em uso.' },
  { id: 'SEC-012', title: 'Função de execução de comandos do Ruby', cwe: 'CWE-78', severity: 'high', confidence: 'high', languages: ['ruby'], patterns: [/\bsystem\s*\(/, /\bexec\s*\(/, /\bIO\.popen\s*\(/], message: 'Interface de execução de comandos do Ruby em uso.' },
  { id: 'SEC-013', title: 'Java Runtime.exec / ProcessBuilder', cwe: 'CWE-78', severity: 'high', confidence: 'medium', languages: JAVA, patterns: [/Runtime\.getRuntime\(\)\.exec\s*\(/, /\bnew\s+ProcessBuilder\s*\(/], message: 'Interface de execução de processos do Java em uso.' },
  { id: 'SEC-014', title: 'Python eval / exec', cwe: 'CWE-95', severity: 'critical', confidence: 'high', languages: PY, patterns: [/\beval\s*\(/, /\bexec\s*\(/], message: 'Execução dinâmica de código do Python em uso.' },
  { id: 'SEC-015', title: 'Path traversal em tarfile.extractall', cwe: 'CWE-22', severity: 'high', confidence: 'medium', languages: PY, patterns: [/\.extractall\s*\(/], message: 'A extração do pacote compactado não valida o caminho dos membros.' },
  { id: 'SEC-016', title: 'document.write em JavaScript', cwe: 'CWE-79', severity: 'high', confidence: 'medium', languages: JS, patterns: [/\bdocument\.write\s*\(/], message: 'Conteúdo dinâmico é escrito com document.write.' },
  { id: 'SEC-017', title: 'Destino da requisição em Python vem da entrada do usuário', cwe: 'CWE-918', severity: 'high', confidence: 'medium', languages: PY, patterns: [/\brequests\.(?:get|post|request)\s*\([^)]*(?:request|params|form|data|input)/i], message: 'O destino da requisição HTTP pode vir da entrada do usuário.' },
  { id: 'SEC-305', title: '.env contém itens sensíveis', cwe: 'CWE-312', severity: 'high', confidence: 'medium', languages: ['env'], patterns: [/^(?:[A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASS)[A-Z0-9_]*)\s*=\s*.+/im], message: 'O arquivo .env contém itens de configuração sensíveis.', fileLevel: true },
  { id: 'SEC-306', title: 'crypto.createCipher do Node está obsoleto', cwe: 'CWE-327', severity: 'high', confidence: 'high', languages: JS, patterns: [/\bcrypto\.createCipher\s*\(/], message: 'Interface de criptografia não autenticada e obsoleta em uso.' },
  { id: 'SEC-407', title: 'GitHub Actions usando branch flutuante', cwe: 'CWE-1104', severity: 'low', confidence: 'high', languages: YAML, patterns: [/\buses\s*:\s*\S+@(?:main|master)\b/i], message: 'A Action não está fixada em um SHA de commit ou em uma tag de versão.' },
  { id: 'SEC-408', title: 'Docker com USER root', cwe: 'CWE-250', severity: 'low', confidence: 'high', languages: DOCKER, patterns: [/^\s*USER\s+root\b/im], message: 'O contêiner é executado por padrão com o usuário root.' },
  { id: 'SEC-603', title: 'Caminho de arquivo em Python vem da entrada do usuário', cwe: 'CWE-22', severity: 'high', confidence: 'medium', languages: PY, patterns: [/\bopen\s*\([^)]*(?:request|params|form|input|filename)/i, /\bos\.path\.join\s*\([^)]*(?:request|params|form|input)/i], message: 'O caminho do arquivo pode receber participação da entrada do usuário.' },
]);

/** Categorias de regra: usadas na agregação e na ordenação do relatório. */
export function ruleCategory(ruleId: string): string {
  const group = ruleId.slice(4, 5)
  const map: Record<string, string> = {
    '0': 'Injeção',
    '1': 'Desserialização',
    '2': 'Criptografia e chaves',
    '3': 'Exposição de credenciais',
    '4': 'Configuração e permissões',
    '5': 'Logs e exposição de informação',
    '6': 'Caminhos e rede',
  }
  return map[group] ?? 'Outras'
}

export function languageForFile(file: string): Language {
  const name = file.toLowerCase()
  if (/\.(?:js|mjs|cjs|jsx|ts|tsx)$/.test(name)) return 'javascript'
  if (/\.py$/.test(name)) return 'python'
  if (/\.go$/.test(name)) return 'go'
  if (/\.java$/.test(name)) return 'java'
  if (/\.rb$/.test(name)) return 'ruby'
  if (/\.php$/.test(name)) return 'php'
  if (/\.(?:sh|bash|zsh)$/.test(name) || name.endsWith('.bashrc') || name.endsWith('.zshrc')) return 'shell'
  if (/\.(?:ya?ml)$/.test(name)) return 'yaml'
  if (name.endsWith('dockerfile')) return 'dockerfile'
  if (/\.json$/.test(name)) return 'json'
  if (/\.env(?:\..*)?$/.test(name)) return 'env'
  return 'any'
}
