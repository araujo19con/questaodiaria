/* Questao Diaria: analytics (GoatCounter) + UTM -> sck Hotmart por canal.
   Convencao sck: distribuicao/04-utm-sck-por-canal.md
   sck={canal}_{slug}_{id_conteudo}  ex.: yt_camara-tupaciguara_t1
   Sem UTM reconhecida, nao mexe no sck fixo da pagina (site_...).
   P0 rastreio (21/12/2026): fonte unica: copias identicas em /assets/ e
   /questaodiaria/assets/ (trava de hash na publicacao). sck explicito na URL
   (?sck=) e respeitado e propagado; canal desconhecido vira prefixo proprio
   (nunca cai em site_); google sem gclid nao e ads; ancoras internas fora
   da propagacao de UTM.
   Passo 61 (21/12/2026): arquivo servido em /questaodiaria/assets/ (caminho
   que as 1.019 paginas ja referenciam; sem ele, 404 pos-virada de dominio e
   o utm_content nao chegava ao sck). Regra do sck com UTM reconhecida:
     id = utm_content || utm_campaign || utm_medium || 'hub'
     sck vazio ou site_<slug>[_variante] -> {canal}_{slug}_{id}[_variante]
     sck site_<outro> (bundle/cta)       -> {canal}_{outro}_{id}
     sck ja especifico (pin_/anki_/...)  -> preservado (idempotente)

   Analytics: garante o snippet do GoatCounter em toda pagina que carrega
   este arquivo (paginas novas/internacionais incluidas), sem duplicar
   pageview onde o snippet ja esta no HTML. Eventos:
     clique-comprar/<HOTLINK>@<pathname>   (formato historico)
     clique-cupom/<CODIGO>@<pathname>      (cupom no link/texto/data-cupom)
     clique-order-bump/<HOTLINK>@<pathname> (simulado/order bump/compre junto)
     clique-amostra@<pathname>             (amostra/resumo gratis)
   Em paginas com handler inline antigo, clique-comprar nao duplica:
   este arquivo so emite clique-comprar quando foi ele que injetou o snippet. */
(function () {
  'use strict';
  var CANAIS = {
    youtube: 'yt', tiktok: 'tt', instagram: 'ig', telegram: 'tg',
    x: 'x', twitter: 'x', pinterest: 'pin', site: 'site',
    'google-ads': 'ads', googleads: 'ads',
    whatsapp: 'wa', facebook: 'fb', brevo: 'email', email: 'email',
    anki: 'anki'
  };
  function limpo(v, max) {
    return String(v || '').toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '').slice(0, max || 60);
  }
  function slugDaPagina() {
    var partes = location.pathname.split('/').filter(Boolean);
    var i = partes.indexOf('questaodiaria');
    var slug = (i >= 0 && partes[i + 1]) ? partes[i + 1] : (partes[0] || 'home');
    if (/\.html?$/.test(slug)) slug = 'home';
    return limpo(slug, 60) || 'home';
  }

  /* ---------- GoatCounter: snippet garantido, sem duplicar ---------- */
  var injetouSnippet = false;
  function garantirGoatCounter() {
    if (document.querySelector('script[data-goatcounter]')) return;
    var s = document.createElement('script');
    s.async = true;
    s.setAttribute('data-goatcounter', 'https://questaodiaria.goatcounter.com/count');
    s.src = 'https://gc.zgo.at/count.js';
    (document.head || document.documentElement).appendChild(s);
    injetouSnippet = true;
  }
  garantirGoatCounter();

  function evento(path, title) {
    if (!window.goatcounter || !window.goatcounter.count) return;
    try { window.goatcounter.count({ path: path, title: title, event: true }); } catch (e) {}
  }
  function cupomDoLink(a) {
    var bruto = (a.getAttribute('data-cupom') || '') + ' ' + (a.href || '') +
      ' ' + (a.textContent || '');
    var m = bruto.toUpperCase().match(/\b(RETAFINAL20|LANCAMENTO20|[A-Z]{4,}\d{2})\b/);
    return m ? m[1] : null;
  }
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.href || '';
    var texto = (a.textContent || '').toLowerCase();
    var hot = href.match(/hotmart\.com\/([A-Z0-9]+)/);
    if (hot) {
      if (injetouSnippet) {
        evento('clique-comprar/' + hot[1] + '@' + location.pathname, 'Clique Comprar');
      }
      var cupom = cupomDoLink(a);
      if (cupom) evento('clique-cupom/' + cupom + '@' + location.pathname, 'Clique Cupom');
      if (a.hasAttribute('data-order-bump') ||
          /simulado|order bump|compre junto|leve tambem|leve também/.test(texto)) {
        evento('clique-order-bump/' + hot[1] + '@' + location.pathname, 'Clique Order Bump');
      }
    } else if (/amostra|resumo-gratis|resumo gratis/.test(href + ' ' + texto)) {
      evento('clique-amostra@' + location.pathname, 'Clique Amostra');
    }
  }, true);

  /* ---------- UTM -> sck ---------- */
  function montarSck() {
    var q = new URLSearchParams(location.search);
    var explicito = limpo(q.get('sck'), 80);
    if (explicito) {
      return { canal: explicito.split('_')[0], slug: slugDaPagina(),
               id: 'explicito', q: q, base: explicito, explicito: true };
    }
    var source = limpo(q.get('utm_source'), 30);
    var canal = CANAIS[source];
    if (!canal && (q.get('gclid') || q.get('gbraid') || q.get('wbraid'))) canal = 'ads';
    if (!canal && source) canal = limpo(source.replace(/-/g, ''), 12);
    if (!canal) return null;
    var id = limpo(q.get('utm_content'), 40) || limpo(q.get('utm_campaign'), 40) ||
             limpo(q.get('utm_medium'), 40) || 'hub';
    return { canal: canal, slug: slugDaPagina(), id: id, q: q,
             base: canal + '_' + slugDaPagina() + '_' + id };
  }
  function sckFinal(sckAtual, info) {
    if (info.explicito) return info.base;
    var atual = String(sckAtual || '');
    if (!atual) return info.base;
    if (atual.indexOf('site_') !== 0) return atual; // ja especifico: preserva
    var resto = atual.slice(5);
    if (resto === info.slug) return info.base;
    if (resto.indexOf(info.slug + '_') === 0) {
      var variante = limpo(resto.slice(info.slug.length + 1), 30);
      return info.base + (variante ? '_' + variante : '');
    }
    var outro = limpo(resto, 60); // bundle/cta: mantem distincao + origem
    return outro ? info.canal + '_' + outro + '_' + info.id : info.base;
  }
  function aplicar() {
    var info = montarSck();
    if (!info) return null;
    document.querySelectorAll('a[href*="hotmart.com"]').forEach(function (a) {
      try {
        var u = new URL(a.href);
        u.searchParams.set('sck', sckFinal(u.searchParams.get('sck'), info));
        a.href = u.toString();
      } catch (e) { /* link invalido: nao quebra a pagina */ }
    });
    document.querySelectorAll('a[href]').forEach(function (a) {
      try {
        var bruto = a.getAttribute('href') || '';
        if (bruto.charAt(0) === '#') return; // ancora pura: nao polui/re-carrega
        var u = new URL(a.href, location.href);
        if (u.origin !== location.origin || u.searchParams.has('utm_source')) return;
        if (u.pathname === location.pathname && u.hash) return; // ancora na pagina
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(function (k) {
          if (info.q.get(k)) u.searchParams.set(k, info.q.get(k));
        });
        if (info.explicito && !u.searchParams.has('sck')) {
          u.searchParams.set('sck', info.base);
        }
        a.href = u.toString();
      } catch (e) { /* ignora */ }
    });
    window.__qdSck = info.base;
    return info.base;
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', aplicar);
  } else { aplicar(); }
  document.addEventListener('click', function () { aplicar(); }, true);
  window.__qdAplicarSck = aplicar;
  window.__qdEvento = evento;
})();

/* Barra de compra no celular (escala-26-12). So aparece em pagina pt-BR que vende
   o proprio material e ainda nao tem barra (.sticky-buy ou #oferta-barra). Copia o
   primeiro botao de compra da pagina: mesmo preco, cupom e checkout; sck + "_barra".
   Pagina de prova passada so tem o modulo base (I108862802D) e fica sem barra. */
(function () {
  'use strict';
  var FORA = /^\/(questaodiaria\/)?($|index\.html|bancas|questoes-banca|guardas-municipais\/|camaras-municipais|planilhas|trilha-|tribunais|policia-militar\/|alepa|temas|calendario|advogados|posts-para-advogados|us\/|en\/|es\/|pt\/|pt-pt\/|d\/)/;
  function visivel(e) { return !!(e.offsetWidth || e.offsetHeight); }
  function montar() {
    var path = location.pathname;
    if (FORA.test(path) || document.documentElement.lang !== 'pt-BR') return;
    if (document.querySelector('.sticky-buy, #oferta-barra, .qd-barra')) return;
    var simulados = path.indexOf('simulado') >= 0;
    var federal = path.indexOf('/legislacao-federal') >= 0;
    var links = [].filter.call(document.querySelectorAll('a[href*="pay.hotmart.com/"]'), function (a) {
      if (!visivel(a)) return false;
      if (!federal && a.href.indexOf('I108862802D') >= 0) return false;
      return simulados || !/simulado|flashcard|compre junto/i.test(a.textContent);
    });
    var base = links[0];
    if (simulados) base = links.filter(function (a) { return /simulado/i.test(a.textContent + a.href); })[0] || base;
    var preco = base && base.textContent.replace(/\u00a0/g, ' ').match(/R\$ ?\d+,\d\d/);
    if (!preco) return;
    var u;
    try { u = new URL(base.href); } catch (e) { return; }
    ['sck', 'src'].forEach(function (k) {
      var v = u.searchParams.get(k);
      if (v) u.searchParams.set(k, v + (k === 'sck' ? '_barra' : '-barra'));
    });
    var css = document.createElement('style');
    css.textContent = '.qd-barra{display:none}@media screen and (max-width:719px){' +
      '.qd-barra{position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:12px;' +
      'padding:8px 16px calc(8px + env(safe-area-inset-bottom));background:rgba(7,42,77,.97);color:#fff;font:800 1.05rem/1.2 system-ui,sans-serif;box-shadow:0 -4px 16px rgba(0,0,0,.18)}' +
      '.qd-barra[hidden]{display:none}.qd-barra a{background:#FFC107;color:#14202e;border-radius:10px;padding:12px 20px;text-decoration:none;font-weight:800}' +
      'body.qd-com-barra{padding-bottom:72px}}';
    document.head.appendChild(css);
    var barra = document.createElement('div');
    barra.className = 'qd-barra';
    barra.setAttribute('data-qd', 'escala-26-12');
    var rotulo = document.createElement('span');
    rotulo.textContent = preco[0] + (path.indexOf('planilha') >= 0 ? '' : ' · PDF');
    var a = document.createElement('a');
    a.href = u.toString();
    a.target = '_blank';
    a.rel = 'nofollow noopener';
    if (base.getAttribute('data-cupom')) a.setAttribute('data-cupom', base.getAttribute('data-cupom'));
    a.textContent = 'Comprar';
    barra.appendChild(rotulo);
    barra.appendChild(a);
    document.body.appendChild(barra);
    document.body.classList.add('qd-com-barra');
    if (!window.IntersectionObserver) return;
    var naTela = [];                         // some enquanto um botao de compra da pagina esta visivel
    var obs = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var i = naTela.indexOf(e.target);
        if (e.isIntersecting && i < 0) naTela.push(e.target);
        if (!e.isIntersecting && i >= 0) naTela.splice(i, 1);
      });
      barra.hidden = naTela.length > 0;
    });
    links.forEach(function (l) { obs.observe(l); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar);
  else montar();
})();

/* Botao "Mandar no grupo" (distribuicao-27-12): paginas pt-BR de simulado, questoes,
   edital, conteudo, data de prova e calendario. Abre o WhatsApp do visitante com o
   titulo e o link da pagina; a visita que volta chega como utm_source=whatsapp
   (sck wa_...). Evento: clique-enviar@<pathname>. Para desligar, apagar este bloco. */
(function () {
  'use strict';
  var ONDE = /simulado|questoes|edital|conteudo|o-que-cai|data-da-prova|calendario/;
  var FORA = /amostra|resumo-gratis|\/(us|en|es|pt|pt-pt|d|advogados|posts-para-advogados)\//;
  function montar() {
    var path = location.pathname;
    if (!ONDE.test(path) || FORA.test(path) || document.documentElement.lang !== 'pt-BR') return;
    var main = document.querySelector('main');
    var h1 = document.querySelector('h1');
    if (!main || !h1 || document.querySelector('.qd-enviar, a[href^="https://wa.me/?text="]')) return;
    var url = 'https://questaodiaria.com.br' + path.replace(/index\.html$/, '') +
      '?utm_source=whatsapp&utm_medium=organico&utm_campaign=botao-enviar';
    var caixa = document.createElement('p');
    caixa.className = 'qd-enviar';
    caixa.style.cssText = 'margin:28px 0;text-align:center';
    var a = document.createElement('a');
    a.href = 'https://wa.me/?text=' + encodeURIComponent(h1.textContent.trim() + '\n' + url);
    a.target = '_blank';
    a.rel = 'nofollow noopener';
    a.textContent = 'Mandar esta página no grupo do WhatsApp';
    a.style.cssText = 'display:inline-block;padding:12px 20px;border:2px solid #128C4B;border-radius:10px;' +
      'color:#0b6b39;background:#fff;font-weight:700;text-decoration:none';
    a.addEventListener('click', function () {
      if (window.__qdEvento) window.__qdEvento('clique-enviar@' + path, 'Clique Enviar no grupo');
    });
    caixa.appendChild(a);
    main.appendChild(caixa);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar);
  else montar();
})();
