#!/usr/bin/env python3
"""Gera os diagramas de fluxo dos plugins (SVG) para a documentacao.

Cada plugin ganha quatro pecas por idioma: claro/escuro, desktop/mobile.
O diagrama e' SVG puro (texto editavel) com o icone do plugin embutido em
base64, entao nao depende de nenhum arquivo externo.

Uso: python scripts/make-workflows.py
"""
import base64
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

RODAPE_PT = "CloudPilot \u00b7 plugin do MiniMax Code \u00b7 fluxo ilustrado"
RODAPE_EN = "CloudPilot \u00b7 MiniMax Code plugin \u00b7 workflow illustration"

TEMAS = {
    "light": {"fundo": "#f1f6ff", "borda": "#cbdcf6", "titulo": "#0a1a47", "texto": "#4c6189",
              "caixa": "#ffffff", "borda_caixa": "#cbdcf6", "numero": "#0069fa", "realce": "#0a1a47"},
    "dark": {"fundo": "#050a1e", "borda": "#1b2c58", "titulo": "#eaf2ff", "texto": "#8ca3c9",
             "caixa": "#0c1738", "borda_caixa": "#1b2c58", "numero": "#22d3ee", "realce": "#eaf2ff"},
}

CONTEUDO = {
    "sql": {
        "titulo": "SQL",
        "subtitulo": {"pt": "Inspecione o esquema antes de responder com consultas.",
                      "en": "Inspect the schema, then answer questions with data."},
        "passos": {"pt": ["Verifique a conex\u00e3o", "Consulta somente leitura", "Grave s\u00f3 ap\u00f3s aprovar"],
                   "en": ["Check the connection", "Run bounded reads", "Approve writes separately"]},
    },
    "redis": {
        "titulo": "Redis",
        "subtitulo": {"pt": "Cache e datastore com aprova\u00e7\u00e3o antes de cada escrita.",
                      "en": "Cache and datastore with approval before every write."},
        "passos": {"pt": ["Verifique a conex\u00e3o", "Leia e grave com limite", "Use o lock distribu\u00eddo"],
                   "en": ["Check the connection", "Read and write with limits", "Use the distributed lock"]},
    },
    "docker": {
        "titulo": "Docker",
        "subtitulo": {"pt": "Veja o estado dos cont\u00eanineres, leia logs e resolva problemas.",
                      "en": "Inspect containers and diagnose problems from the engine."},
        "passos": {"pt": ["Verifique o engine", "Inspecione estado e logs", "Aprove as mudan\u00e7as"],
                   "en": ["Check the engine", "Inspect status and logs", "Approve changes"]},
    },
    "code-security": {
        "titulo": "Code Security",
        "subtitulo": {"pt": "Ache o problema, mostre a evid\u00eancia e revalide a corre\u00e7\u00e3o.",
                      "en": "Inspect security findings and verify the fixes."},
        "passos": {"pt": ["Varra o c\u00f3digo ou o diff", "Analise os achados", "Revalide a corre\u00e7\u00e3o"],
                   "en": ["Scan code or Git diff", "Review the findings", "Recheck the fix"]},
    },
}


def icone_base64(pacote):
    caminho = os.path.join(ROOT, "packages", pacote, "assets", "plugin-icon.webp")
    with open(caminho, "rb") as arquivo:
        return base64.b64encode(arquivo.read()).decode("ascii")


def texto(x, y, conteudo, tamanho, cor, peso="400", ancora="start"):
    return ('<text x="%d" y="%d" font-family="Segoe UI, Arial, sans-serif" font-size="%d" '
            'font-weight="%s" fill="%s" text-anchor="%s">%s</text>') % (
        x, y, tamanho, peso, cor, ancora, conteudo)


def desktop(pacote, idioma, tema):
    dados = CONTEUDO[pacote]
    cores = TEMAS[tema]
    chave = "pt" if idioma == "ptbr" else "en"
    rodape = RODAPE_PT if idioma == "ptbr" else RODAPE_EN
    partes = ['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="320" viewBox="0 0 1200 320">']
    partes.append('<rect x="1" y="1" width="1198" height="318" rx="24" fill="%s" stroke="%s"/>' % (cores["fundo"], cores["borda"]))
    partes.append('<image x="38" y="57" width="196" height="196" href="data:image/webp;base64,%s"/>' % icone_base64(pacote))
    partes.append(texto(278, 69, dados["titulo"], 29, cores["titulo"], "700"))
    partes.append(texto(278, 108, dados["subtitulo"][chave], 20, cores["texto"]))
    for indice, passo in enumerate(dados["passos"][chave]):
        x = 278 + indice * 300
        partes.append('<rect x="%d" y="150" width="274" height="110" rx="14" fill="%s" stroke="%s"/>' % (x, cores["caixa"], cores["borda_caixa"]))
        partes.append(texto(x + 20, 181, "0%d" % (indice + 1), 13, cores["numero"]))
        partes.append(texto(x + 20, 223, passo, 18, cores["realce"], "600"))
    partes.append(texto(48, 292, rodape, 12, cores["texto"]))
    partes.append("</svg>")
    return "".join(partes)


def mobile(pacote, idioma, tema):
    dados = CONTEUDO[pacote]
    cores = TEMAS[tema]
    chave = "pt" if idioma == "ptbr" else "en"
    rodape = RODAPE_PT if idioma == "ptbr" else RODAPE_EN
    partes = ['<svg xmlns="http://www.w3.org/2000/svg" width="600" height="650" viewBox="0 0 600 650">']
    partes.append('<rect x="1" y="1" width="598" height="648" rx="24" fill="%s" stroke="%s"/>' % (cores["fundo"], cores["borda"]))
    partes.append('<image x="26" y="18" width="144" height="144" href="data:image/webp;base64,%s"/>' % icone_base64(pacote))
    partes.append(texto(186, 99, dados["titulo"], 33, cores["titulo"], "700"))
    partes.append(texto(38, 194, dados["subtitulo"][chave], 22, cores["texto"]))
    for indice, passo in enumerate(dados["passos"][chave]):
        y = 279 + indice * 103
        partes.append('<rect x="36" y="%d" width="528" height="86" rx="14" fill="%s" stroke="%s"/>' % (y, cores["caixa"], cores["borda_caixa"]))
        partes.append(texto(57, y + 51, "0%d" % (indice + 1), 20, cores["texto"]))
        partes.append(texto(109, y + 51, passo, 23, cores["realce"], "600"))
    partes.append(texto(38, 620, rodape, 14, cores["texto"]))
    partes.append("</svg>")
    return "".join(partes)


if __name__ == "__main__":
    for pacote in CONTEUDO:
        destino = os.path.join(ROOT, "packages", pacote, "docs", "assets", "intro")
        os.makedirs(destino, exist_ok=True)
        for idioma in ("ptbr", "en"):
            for tema in ("light", "dark"):
                with open(os.path.join(destino, "workflow-%s-%s.svg" % (idioma, tema)), "w", encoding="utf-8") as arquivo:
                    arquivo.write(desktop(pacote, idioma, tema))
                with open(os.path.join(destino, "workflow-%s-mobile-%s.svg" % (idioma, tema)), "w", encoding="utf-8") as arquivo:
                    arquivo.write(mobile(pacote, idioma, tema))
        print("diagramas: %s" % pacote)
