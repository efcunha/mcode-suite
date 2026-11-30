# Registro de validação do dsh-docker

## 2026-10-26: 0.4.3

[Corrigidas, regressão e escopo não verificado desta rodada](validation-0.4.3.md).

Esta página reúne o histórico de validação do README original, preservando as versões, datas e escopos da época. Testes automatizados, verificações de inicialização, operações no navegador e aceitação em serviços reais são registrados separadamente e não se substituem. Os arquivos mais detalhados de aceitação por versão continuam no repositório.

## Instalação do bundle

As validações registradas nesta página foram feitas nos perfis **desktop** e **web** do DSH. As instruções abaixo correspondem à forma de instalação usada ao montar o bundle de validação.

### Instalar no DSH

Este plugin é distribuído como pacote npm e pode ser instalado no perfil **desktop** (aplicativo local) ou no perfil **web** (DSH web) do DSH.

**Perfil desktop:**

```bash
dsh plugin --profile desktop add @stardustlc/dsh-docker
```

**Perfil web:**

```bash
dsh plugin --profile web add @stardustlc/dsh-docker
```

Pelo painel, o caminho equivalente é **Plugins → Add plugin** e informar o nome do pacote. Depois de instalar, é preciso **reiniciar o DSH**: a composição do perfil é remontada no boot.

Requisito do host: DSH `>=0.2.2-rc.3`.

### Versão do npm × versão deste repositório

O comando acima instala a **última versão publicada no npm**, que pode ser **anterior** ao código deste repositório — confira `npm view @stardustlc/dsh-docker version` e compare com a `version` do `package.json` deste pacote. Para rodar exatamente o código daqui, instale a pasta local por `link:`, que cria um link simbólico para a pasta e carrega o código de lá, sem recompilar e sem publicar:

```bash
dsh plugin --profile desktop add link:/absolute/path/dsh-suite/packages/docker
dsh plugin --profile web    add link:/absolute/path/dsh-suite/packages/docker
```

O guia completo da suíte (matriz de pacotes, instalação local, remoção, atualização e verificação) está em
[`docs/INSTALL.md`](https://github.com/efcunha/dsh-suite/blob/main/docs/INSTALL.md).

### Verificação da instalação

- `docker_health` verifica a conectividade do daemon do Docker e os gates de aprovação habilitados na composição atual.
- `pnpm install` e `pnpm test` reproduzem a suíte de testes deste pacote em um checkout local.
- Depois da verificação, para remover o plugin da composição, veja a seção de desinstalação em [Guia de uso](USAGE.md#desinstalação).

## Original English record

Validation host: Harness `0.2.0-rc.1` built from official sources (commit `407e65c8`) with Node `24.16.0` on 2026-09-28. All 36 plugin tests pass in an isolated environment; all 18 plugins mount together in one host registering 7 tools, with tool schemas and health-check contracts passing. No live ports or external services were exercised in this round.

2026-09-13 fix: retain the service receiver when calling `subprocess.spawn`, preventing failures caused by passing the method as an unbound callback. Verified against a real isolated host subprocess service. `docker_ps` passes through the real host subprocess service with a Node child producing fixed Docker output. A live Docker daemon was not used.
