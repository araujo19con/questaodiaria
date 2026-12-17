/* Questao Diaria: analytics (GoatCounter) + UTM -> sck Hotmart por canal.
   Convencao sck: distribuicao/04-utm-sck-por-canal.md
   sck={canal}_{slug}_{id_conteudo}  ex.: yt_camara-tupaciguara_t1
   Sem UTM reconhecida, nao mexe no sck fixo da pagina (site_...).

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
    'google-ads': 'ads', googleads: 'ads', google: 'ads'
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
    var source = limpo(q.get('utm_source'), 30);
    var canal = CANAIS[source];
    if (!canal && (q.get('gclid') || q.get('gbraid') || q.get('wbraid'))) canal = 'ads';
    if (!canal) return null;
    var id = limpo(q.get('utm_content'), 40) || limpo(q.get('utm_medium'), 40) || 'hub';
    return { canal: canal, slug: slugDaPagina(), id: id, q: q,
             base: canal + '_' + slugDaPagina() + '_' + id };
  }
  function varianteAtual(sckAtual, slug) {
    if (!sckAtual) return '';
    var m = String(sckAtual).match(new RegExp('^site_' + slug.replace(/-/g, '\\-') + '(_.+)$'));
    return m ? limpo(m[1].slice(1), 30).replace(/^/, '_') : '';
  }
  function aplicar() {
    var info = montarSck();
    if (!info) return null;
    document.querySelectorAll('a[href*="hotmart.com"]').forEach(function (a) {
      try {
        var u = new URL(a.href);
        u.searchParams.set('sck', info.base + varianteAtual(u.searchParams.get('sck'), info.slug));
        a.href = u.toString();
      } catch (e) { /* link invalido: nao quebra a pagina */ }
    });
    document.querySelectorAll('a[href]').forEach(function (a) {
      try {
        var u = new URL(a.href, location.href);
        if (u.origin !== location.origin || u.searchParams.has('utm_source')) return;
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(function (k) {
          if (info.q.get(k)) u.searchParams.set(k, info.q.get(k));
        });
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
