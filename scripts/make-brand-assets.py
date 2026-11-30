#!/usr/bin/env python3
"""Gera as imagens de capa e banner dos plugins do mcode-suite.

A marca visual vem da pasta de imagens do usuario (nuvem com engrenagem) e do
icone funcional de cada plugin. Nada aqui depende do ambiente antigo: o texto
das capas e' proprio desta suite.

Uso: python scripts/make-brand-assets.py
"""
import math
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRAND = os.path.join(os.environ.get("USERPROFILE", os.path.expanduser("~")), "Imagens")

FONTS = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts")
F_REGULAR = os.path.join(FONTS, "segoeui.ttf")
F_SEMIBOLD = os.path.join(FONTS, "seguisb.ttf")
F_BLACK = os.path.join(FONTS, "seguibl.ttf")

TOP = (10, 23, 48)
BOTTOM = (19, 42, 92)
GRID = (26, 48, 96)
CYAN = (34, 211, 238)
WHITE = (240, 247, 255)
MUTED = (140, 163, 201)

PLUGINS = {
    "sql": {
        "titulo": "mcode-sql",
        "subtitulo": "BANCO DE DADOS",
        "detalhe": "PostgreSQL · MySQL · SQLite",
        "descricao": "Inspecione o esquema antes de responder com consultas.",
    },
    "redis": {
        "titulo": "mcode-redis",
        "subtitulo": "CACHE E LOCK",
        "detalhe": "Pool limitado · Codec · Lock distribuído",
        "descricao": "Cache e datastore com aprovação antes de cada escrita.",
    },
    "docker": {
        "titulo": "mcode-docker",
        "subtitulo": "CONTAINERS",
        "detalhe": "Podman · Docker · Engine remoto por SSH",
        "descricao": "Estado, logs e ciclo de vida dos containers.",
    },
    "code-security": {
        "titulo": "mcode-code-security",
        "subtitulo": "SEGURANÇA DE CÓDIGO",
        "detalhe": "SAST · Segredos · Dependências · SARIF",
        "descricao": "Ache o problema, mostre a evidência e revalide a correção.",
    },
}


def fonte(caminho, tamanho):
    try:
        return ImageFont.truetype(caminho, tamanho)
    except OSError:
        return ImageFont.truetype(F_REGULAR, tamanho)


def fundo(largura, altura):
    base = Image.new("RGB", (largura, altura), TOP)
    desenho = ImageDraw.Draw(base)
    for y in range(altura):
        t = y / max(1, altura - 1)
        cor = tuple(int(TOP[i] + (BOTTOM[i] - TOP[i]) * t) for i in range(3))
        desenho.line([(0, y), (largura, y)], fill=cor)
    grade = Image.new("RGBA", (largura, altura), (0, 0, 0, 0))
    g = ImageDraw.Draw(grade)
    for x in range(0, largura, 80):
        g.line([(x, 0), (x, altura)], fill=GRID + (90,), width=1)
    for y in range(0, altura, 80):
        g.line([(0, y), (largura, y)], fill=GRID + (90,), width=1)
    return Image.alpha_composite(base.convert("RGBA"), grade)


def onda(base, altura):
    desenho = ImageDraw.Draw(base)
    pontos = []
    for x in range(0, base.width, 8):
        y = altura - 120 + 26 * math.sin(x / 150.0)
        pontos.append((x, y))
    desenho.line(pontos, fill=CYAN + (120,), width=3)
    return base


def fonte_que_cabe(desenho, texto, caminho, tamanho_inicial, largura_maxima):
    """Escolhe o maior tamanho de fonte em que o texto cabe na largura."""
    tamanho = tamanho_inicial
    while tamanho > 20:
        fonte_texto = fonte(caminho, tamanho)
        if desenho.textlength(texto, font=fonte_texto) <= largura_maxima:
            return fonte_texto
        tamanho -= 2
    return fonte(caminho, 20)


def texto_espacado(desenho, posicao, texto, fonte_texto, cor, espacamento=6):
    x, y = posicao
    for caractere in texto:
        desenho.text((x, y), caractere, font=fonte_texto, fill=cor)
        x += desenho.textlength(caractere, font=fonte_texto) + espacamento
    return x


def icone_plugin(caminho, tamanho):
    icone = Image.open(caminho).convert("RGBA")
    escala = tamanho / max(icone.size)
    novo = (max(1, int(icone.width * escala)), max(1, int(icone.height * escala)))
    return icone.resize(novo, Image.LANCZOS)


def marca_suave(caminho, tamanho):
    """Marca da suite em PNG com transparencia (usada como marca d'agua)."""
    if not os.path.exists(caminho):
        return None
    imagem = Image.open(caminho).convert("RGBA")
    # O arquivo de origem tem fundo branco: ele vira transparente.
    pixels = imagem.load()
    for y in range(imagem.height):
        for x in range(imagem.width):
            r, g, b, a = pixels[x, y]
            if r > 238 and g > 238 and b > 238:
                pixels[x, y] = (r, g, b, 0)
            elif r > 228 and g > 228 and b > 228:
                alfa = max(0, 255 - int((min(r, g, b) - 228) * 25))
                pixels[x, y] = (r, g, b, alfa)
    escala = tamanho / max(imagem.size)
    novo = (max(1, int(imagem.width * escala)), max(1, int(imagem.height * escala)))
    return imagem.resize(novo, Image.LANCZOS)


def gerar_capa(pacote, dados):
    largura, altura = 1600, 900
    base = fundo(largura, altura)
    base = onda(base, altura)

    icone = icone_plugin(os.path.join(ROOT, "packages", pacote, "assets", "plugin-icon.webp"), 460)
    sombra = Image.new("RGBA", (largura, altura), (0, 0, 0, 0))
    sombra.alpha_composite(icone, (int(largura * 0.64), int(altura * 0.19)))
    sombra = sombra.filter(ImageFilter.GaussianBlur(26))
    base = Image.alpha_composite(base, sombra)
    base.alpha_composite(icone, (int(largura * 0.64), int(altura * 0.19)))

    desenho = ImageDraw.Draw(base)
    x = 110
    texto_espacado(desenho, (x, 170), "CLOUDPILOT · MCODE-SUITE", fonte(F_SEMIBOLD, 28), CYAN, 5)
    titulo_fonte = fonte_que_cabe(desenho, dados["titulo"], F_BLACK, 92, largura * 0.56)
    desenho.text((x - 4, 232), dados["titulo"], font=titulo_fonte, fill=WHITE)
    desenho.rectangle([x, 360, x + 150, 368], fill=CYAN)
    desenho.text((x, 404), dados["subtitulo"], font=fonte(F_SEMIBOLD, 34), fill=WHITE)
    desenho.text((x, 462), dados["detalhe"], font=fonte(F_REGULAR, 26), fill=MUTED)
    desenho.text((x, 530), dados["descricao"], font=fonte(F_REGULAR, 28), fill=MUTED)

    marca = marca_suave(os.path.join(BRAND, "Logo E F Cunha Soft House.png"), 140)
    if marca is not None:
        base.alpha_composite(marca, (largura - 230, altura - 210))

    destino = os.path.join(ROOT, "packages", pacote, "assets", "cover.png")
    base.convert("RGB").save(destino, "PNG", optimize=True)
    return destino, os.path.getsize(destino) // 1024


def gerar_banner(pacote, dados):
    largura, altura = 1280, 640
    base = fundo(largura, altura)
    base = onda(base, altura)
    icone = icone_plugin(os.path.join(ROOT, "packages", pacote, "assets", "plugin-icon.webp"), 340)
    base.alpha_composite(icone, (int(largura * 0.68), int(altura * 0.20)))
    desenho = ImageDraw.Draw(base)
    x = 90
    texto_espacado(desenho, (x, 150), "CLOUDPILOT · MCODE-SUITE", fonte(F_SEMIBOLD, 22), CYAN, 4)
    titulo_fonte = fonte_que_cabe(desenho, dados["titulo"], F_BLACK, 66, largura * 0.58)
    desenho.text((x - 3, 200), dados["titulo"], font=titulo_fonte, fill=WHITE)
    desenho.rectangle([x, 292, x + 120, 298], fill=CYAN)
    desenho.text((x, 326), dados["subtitulo"], font=fonte(F_SEMIBOLD, 26), fill=MUTED)
    destino = os.path.join(ROOT, "packages", pacote, "assets", "banner.png")
    base.convert("RGB").save(destino, "PNG", optimize=True)
    return destino, os.path.getsize(destino) // 1024


if __name__ == "__main__":
    for pacote, dados in PLUGINS.items():
        capa, tamanho = gerar_capa(pacote, dados)
        print("capa   : %s (%d KiB)" % (capa, tamanho))
        banner, tamanho = gerar_banner(pacote, dados)
        print("banner : %s (%d KiB)" % (banner, tamanho))
