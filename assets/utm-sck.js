/* Questao Diaria: UTM -> sck Hotmart por canal.
   Convencao: ~/workspace/questao-diaria/distribuicao/04-utm-sck-por-canal.md
   sck={canal}_{slug}_{id_conteudo}  ex.: yt_camara-tupaciguara_t1
   Sem UTM reconhecida, nao mexe em nada: o sck fixo da pagina (site_...) vale. */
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
    // Preserva sufixo de posicao ja existente: site_<slug>_barra -> _barra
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
    // Propaga UTM para links internos: hub/resumo -> pagina do concurso mantem a origem.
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
})();
