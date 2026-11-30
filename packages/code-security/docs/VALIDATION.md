# Registro de validação do dsh-code-security

## 2026-10-28: 0.7.4

[Corrigendas e limites de aceitação desta rodada](validation-0.7.4.md).

## 2026-10-26: 0.6.1

[Corrigidas, regressão e escopo não verificado desta rodada](validation-0.6.1.md).

Esta página reúne o histórico de validação do README original, preservando as versões, datas e escopos da época. Testes automatizados, verificações de inicialização, operações no navegador e aceitação em serviços reais são registrados separadamente e não se substituem. Os arquivos mais detalhados de aceitação por versão continuam no repositório.

## Instalação do bundle

As validações registradas nesta página foram feitas nos perfis **desktop** e **web** do DSH. As instruções abaixo correspondem à forma de instalação usada ao montar o bundle de validação.

### Instalar no DSH

Este plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add dsh-code-security
```

**Perfil web:**

```bash
dsh plugin --profile web add dsh-code-security
```

Pelo painel, o caminho equivalente é **Plugins → Add plugin** e informar o nome do pacote. Depois de instalar, é preciso **reiniciar o DSH**: a composição do perfil é remontada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

### Versão do npm × versão deste repositório

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste repositório — confira `npm view dsh-code-security version` e compare com a `version` do `package.json` deste pacote. Para rodar exatamente o código daqui, instale a pasta local por `link:`, que cria um link simbólico para a pasta e carrega o código de lá, sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/absolute/path/dsh-suite/packages/code-security
dsh plugin --profile web    add link:/absolute/path/dsh-suite/packages/code-security
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

### Verificação da instalação

- `pnpm install` e `pnpm test` reproduzem a suíte de testes deste pacote em um checkout local; quando o caminho dos programas nativos não é informado, os três testes de integração dos motores nativos são explicitamente ignorados.
- `dsh --profile desktop --dump-config` permite conferir se o plugin já entrou na composição e mostra o `config` aplicado pelo `cordis.patch.yml`.
- Depois da verificação, para remover o plugin da composição:

```bash
dsh plugin --profile desktop remove dsh-code-security
dsh plugin --profile web    remove dsh-code-security
```

Depois de remover, reinicie o DSH; a matriz de versões, o fluxo de atualização e as instruções completas de instalação/remoção estão no guia da suíte acima.

## 0.4.1 (2026-10-15)

Todos os 79 testes do Windows passaram, incluindo os três motores nativos reais a seguir. A nova regressão para uma mesma linha que acerta tanto a detecção de injeção quanto a chave de alta entropia confirma que a evidência das outras regras, os valores de retorno, o histórico, as baselines e as exportações também não carregam mais o valor original; strings truncadas usam o mesmo critério. O restante das funções e do cliente mantém o escopo de aceitação da versão 0.4.0.

## 0.4.0 (2026-10-15)

Ambiente local: Windows, Node 24.16.0, DSH oficial do npm 0.2.1-alpha.3. Tudo usou diretórios isolados na unidade E e dados sintéticos, sem copiar chaves do usuário nem mexer na janela de desktop em primeiro plano.

- **78 testes do Windows passaram, sem pulos**, incluindo Betterleaks 1.9.0, Semgrep CE 1.181.0 e OSV-Scanner 2.7.0 reais. Uma execução normal sem os motores nativos instalados deixa esses três testes explicitamente ignorados, o que não equivale à aceitação nativa.
- **Motores nativos reais**: tokens/placeholders sintéticos e mascaramento, propagação de variáveis locais, SQL parametrizado, importação do DOMPurify e parâmetros com o mesmo nome, avisos offline e versões de correção de dependências transitivas, biblioteca ausente e lock file corrompido. O OSV ainda cobriu um repositório real com diretórios temporários ignorados pelo Git, para evitar um resultado vazio depois do snapshot ignorado.
- **Operação real no DSH web oficial**: registro de projeto e estado vazio, ferramentas de verificação, varredura reforçada, evidências mascaradas, download de SARIF, identificadores de vulnerabilidade e versões de correção offline, programas ausentes, cancelamento, reverificação de correções, troca de idioma e tela estreita de 390px. O plugin de controle do navegador não estava disponível, então foram usados um Chrome headless do sistema e o Playwright; erros de console/página: 0, sem estouro horizontal.
- **Regressão das verificações automáticas**: desligadas por padrão, arquivos não rastreados, isolamento dos resultados manuais, filtragem de baselines já aceitas, cancelamento de uma nova rodada, corrida de eventos vencidos e registro passivo de contexto; sem iniciar modelo nem aceitar baseline por conta própria.
- **Instalação do pacote publicado**: com a CLI oficial, o tarball local final foi instalado em um perfil isolado novo e conferido em versão, dez ferramentas, PEP 621, mascaramento, SARIF, cliente e os três arquivos de regras. A consistência entre o registry público e os artefatos de CI é verificada por um processo de publicação independente.

**Limites de aceitação**: nesta rodada não se operou a janela nativa de desktop; os resultados do web não contam como aceitação desktop. A pré-visualização de arquivo só validou a mensagem explícita quando a conversa correspondente não está aberta, e o salto de arquivo dentro de uma conversa ativa não foi concluído. A consulta online de vulnerabilidades conhecidas foi exercida contra programas OSV reais com dependências de exemplo; o casamento offline usa um banco sintético e não representa cobertura completa nem medição de acurácia do banco público de vulnerabilidades. Nenhuma tarefa foi concluída com o modelo real do usuário.

O CI passou a incluir Windows/Linux × Node 22/24, além de tarefas com os motores nativos fixados nos dois sistemas; cada resultado pode ser conferido de forma independente em [Actions](https://github.com/STARDUSTLC666/dsh-code-security/actions). Varredura aprovada, testes das funções aprovados, pacote publicado e operação desktop aprovada são conclusões diferentes.

## Original English record

2026-09-13 fix: retain the service receiver when calling `subprocess.spawn`, preventing failures caused by passing the method as an unbound callback. Verified against a real isolated host subprocess service. `secure_diff` reads a real isolated Git repository through the host subprocess service and reports the changed file and added line.

## 0.3.6 Nota de validação original

Host de validação: Harness `0.2.0-rc.1` compilado a partir do código-fonte oficial (commit `407e65c8`) + Node `24.16.0` (2026-09-28). As 31 verificações do plugin passaram em ambiente isolado; no mesmo host, 18 plugins carregaram juntos, registrando 10 ferramentas, com os schemas das ferramentas e o contrato de verificação de saúde aprovados. Nesta rodada não foram usadas portas reais nem serviços externos.
