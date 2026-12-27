#!/usr/bin/env python3
"""Refaz os sitemaps a partir das paginas do repositorio e avisa o IndexNow (Bing e outros; nao o Google).

  python3 scripts/sitemaps.py                  refaz e valida os sitemaps
  python3 scripts/sitemaps.py --desde <commit> tambem atualiza o lastmod das paginas alteradas
                                               e grava a lista delas em .indexnow-urls
  python3 scripts/sitemaps.py --indexnow       envia .indexnow-urls

Entra no sitemap: pagina com canonical para ela mesma, sem noindex, sem meta refresh e fora de /d/.
Pagina nova fora de todos os segmentos entra no sitemap-sazonais.xml.
"""
import datetime, json, os, re, subprocess, sys, urllib.request, xml.dom.minidom

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://questaodiaria.com.br"
SEGMENTOS = ["prioridade", "perenes", "sazonais", "internacional", "arquivo"]
NOVAS = "sazonais"
LISTA = os.path.join(RAIZ, ".indexnow-urls")
HOJE = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=3)).date().isoformat()


def ler(nome):
    with open(os.path.join(RAIZ, nome), encoding="utf-8", errors="replace", newline="") as f:
        return f.read()


def url_de(arquivo):
    return BASE + "/" + (arquivo[:-len("index.html")] if arquivo.endswith("index.html") else arquivo)


def paginas():
    """url -> True se a pagina pode entrar no sitemap. Tambem devolve os arquivos com conflito de git."""
    achadas, conflitos = {}, []
    for pasta, subpastas, arquivos in os.walk(RAIZ):
        subpastas[:] = [s for s in subpastas if not s.startswith(".")]
        for a in arquivos:
            if not a.endswith((".html", ".xml", ".txt")):
                continue
            rel = os.path.relpath(os.path.join(pasta, a), RAIZ).replace(os.sep, "/")
            h = ler(rel)
            if re.search(r"^(<<<<<<<|>>>>>>>) ", h, re.M):
                conflitos.append(rel)
            if not a.endswith(".html"):
                continue
            robos = re.search(r'<meta[^>]+name=["\']robots["\'][^>]*>', h, re.I)
            canon = re.search(r'<link[^>]+rel=["\']canonical["\'][^>]*?href=["\']([^"\']*)', h, re.I)
            achadas[url_de(rel)] = bool(
                canon and canon.group(1) == url_de(rel)
                and not (robos and "noindex" in robos.group(0).lower())
                and not re.search(r'http-equiv=["\']refresh', h, re.I)
                and not rel.startswith("d/") and rel != "404.html")
    return achadas, conflitos


def entradas(nome):
    return dict(re.findall(r"<loc>\s*([^<\s]+)\s*</loc>\s*<lastmod>\s*([^<\s]+)", ler(nome)))


def gravar(nome, texto):
    xml.dom.minidom.parseString(texto.encode("utf-8"))
    if not os.path.exists(os.path.join(RAIZ, nome)) or ler(nome) != texto:
        with open(os.path.join(RAIZ, nome), "w", encoding="utf-8", newline="") as f:
            f.write(texto)
        print("atualizado:", nome)


def urlset(itens):
    linhas = "".join(f"<url><loc>{u}</loc><lastmod>{d}</lastmod></url>\n" for u, d in itens.items())
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + linhas + "</urlset>\n")


def arquivos_alterados(commit):
    saida = subprocess.run(["git", "-C", RAIZ, "diff", "--name-only", "--diff-filter=AMR", commit, "HEAD"],
                           capture_output=True, text=True, check=True).stdout
    return [a for a in saida.split("\n") if a.endswith(".html")]


def refazer(desde=None):
    pode, conflitos = paginas()
    principal = entradas("sitemap.xml")
    alteradas = [url_de(a) for a in arquivos_alterados(desde)] if desde else []

    def fica(u):
        if u in pode:
            return pode[u]
        # arquivo que nao e HTML (PDF etc.): fica se existir
        return u.startswith(BASE + "/") and os.path.isfile(os.path.join(RAIZ, u[len(BASE) + 1:]))

    segmentos = {s: entradas(f"sitemap-{s}.xml") for s in SEGMENTOS}
    todas = dict(principal)
    for itens in segmentos.values():
        for u, d in itens.items():
            todas[u] = max(d, todas.get(u, d))
    for u, ok in sorted(pode.items()):
        if ok:
            todas.setdefault(u, HOJE)
    todas = {u: (HOJE if u in alteradas else d) for u, d in todas.items() if fica(u)}
    gravar("sitemap.xml", urlset(todas))

    cobertas = {u for itens in segmentos.values() for u in itens}
    for s, itens in segmentos.items():
        novo = {u: todas[u] for u in itens if u in todas}
        if s == NOVAS:
            novo.update({u: d for u, d in todas.items() if u not in cobertas})
        segmentos[s] = novo
        gravar(f"sitemap-{s}.xml", urlset(novo))

    indice = "".join(
        f"<sitemap><loc>{BASE}/sitemap-{s}.xml</loc><lastmod>{max(i.values())}</lastmod></sitemap>\n"
        for s, i in segmentos.items() if i)
    gravar("sitemap-index.xml", '<?xml version="1.0" encoding="UTF-8"?>\n'
           '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + indice + "</sitemapindex>\n")

    if desde:
        with open(LISTA, "w", encoding="utf-8") as f:
            f.write("\n".join(u for u in alteradas if u in todas))
    print(f"{len(todas)} paginas no sitemap")
    if conflitos:
        sys.exit("ERRO: marcador de conflito do git em: " + ", ".join(conflitos))


def indexnow():
    urls = [u for u in ler(".indexnow-urls").split("\n") if u]
    chave = next(a[:-4] for a in sorted(os.listdir(RAIZ))
                 if re.fullmatch(r"[0-9a-f]{32}\.txt", a) and ler(a).strip() == a[:-4])
    for i in range(0, len(urls), 10000):
        corpo = json.dumps({"host": "questaodiaria.com.br", "key": chave, "urlList": urls[i:i + 10000]}).encode()
        pedido = urllib.request.Request("https://api.indexnow.org/indexnow", data=corpo,
                                        headers={"Content-Type": "application/json; charset=utf-8"})
        with urllib.request.urlopen(pedido, timeout=60) as r:
            print("IndexNow:", r.status, len(urls[i:i + 10000]), "urls")


if __name__ == "__main__":
    if "--indexnow" in sys.argv:
        indexnow()
    else:
        refazer(sys.argv[sys.argv.index("--desde") + 1] if "--desde" in sys.argv else None)
