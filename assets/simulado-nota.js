/* Questao Diaria: simulado gratis com nota na hora.
   Melhora as paginas que ja tem as questoes em <details> com ul.alts e "Gabarito: X".
   Sem JavaScript a pagina continua igual. O botao do resultado copia o link de compra
   ja existente na pagina (preco e cupom ficam sempre os mesmos) e so soma "_nota" ao sck/src.
   Eventos no GoatCounter: simulado-inicio@<pagina> e simulado-fim/<acertos>-de-<total>@<pagina>. */
(function () {
  'use strict';
  function iniciar() {
    var titulo = Array.prototype.filter.call(document.querySelectorAll('h2'), function (h) {
      return /^Simulado: \d+ quest/i.test(h.textContent.trim());
    })[0];
    if (!titulo) return;

    var questoes = [], ultimo = titulo, no = titulo.nextElementSibling;
    while (no && no.tagName === 'DETAILS') {
      var alts = no.querySelectorAll('ul.alts > li'), resposta = no.querySelector('ul.alts ~ p');
      var m = resposta && resposta.textContent.match(/Gabarito:\s*([A-E])\b/);
      if (!m || alts.length < 3) return; // formato inesperado: nao mexe em nada
      questoes.push({ el: no, alts: alts, p: resposta, certa: m[1], marcada: null });
      ultimo = no;
      no = no.nextElementSibling;
    }
    if (questoes.length < 5) return;

    function evento(path, title) {
      try { window.goatcounter.count({ path: path + '@' + location.pathname, title: title, event: true }); } catch (e) {}
    }

    var css = document.createElement('style');
    css.textContent =
      'ul.alts>li.qn-item{padding:0;margin:0;background:none;border:0}' +
      '.qn-alt{display:block;width:100%;text-align:left;font:inherit;color:inherit;background:#fff;border:1px solid var(--line,#d9e2ec);border-radius:10px;padding:12px 14px;margin:0 0 8px;min-height:48px;cursor:pointer}' +
      '.qn-alt:hover:not(:disabled){border-color:var(--navy,#0b3d6e)}' +
      '.qn-alt:focus-visible{outline:3px solid var(--amber,#f2a516);outline-offset:2px}' +
      '.qn-alt:disabled{cursor:default;opacity:1}' +
      '.qn-certa{border:2px solid var(--ok,#1d7a46);background:#eef8f1}' +
      '.qn-errada{border:2px solid #b3261e;background:#fdf0ef}' +
      '.qn-nota{border:2px solid var(--navy,#0b3d6e);border-radius:14px;padding:18px;margin:18px 0;background:var(--soft,#f6f8fb)}' +
      '.qn-nota p{margin:0 0 12px}.qn-nota .qn-total{font-size:1.35rem;font-weight:700}' +
      '.qn-botoes{display:flex;flex-wrap:wrap;gap:10px}';
    document.head.appendChild(css);

    var aviso = document.createElement('p');
    aviso.innerHTML = '<strong>Toque na alternativa para responder.</strong> A correção aparece na hora e a sua nota sai no fim.';
    titulo.insertAdjacentElement('afterend', aviso);

    var quadro = document.createElement('div');
    quadro.className = 'qn-nota';
    quadro.setAttribute('role', 'status');
    ultimo.insertAdjacentElement('afterend', quadro);

    function linkCompra() {
      var depois = Array.prototype.filter.call(document.querySelectorAll('a.btn-buy[href*="pay.hotmart.com"]'), function (a) {
        return quadro.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING;
      })[0];
      if (!depois) return null;
      var a = depois.cloneNode(true);
      a.removeAttribute('id');
      a.href = depois.href.replace(/([?&](?:sck|src)=)([^&#]*)/g, '$1$2_nota');
      return a;
    }

    var comecou = false, terminou = false;
    function atualizar() {
      var feitas = questoes.filter(function (q) { return q.marcada; });
      var acertos = feitas.filter(function (q) { return q.marcada === q.certa; }).length;
      quadro.textContent = '';
      var p = document.createElement('p');
      if (feitas.length < questoes.length) {
        p.textContent = 'Respondidas: ' + feitas.length + ' de ' + questoes.length + '. A nota aparece aqui quando você terminar.';
        quadro.appendChild(p);
        return;
      }
      p.className = 'qn-total';
      p.textContent = 'Sua nota: ' + acertos + ' de ' + questoes.length;
      quadro.appendChild(p);
      var erros = [];
      questoes.forEach(function (q, i) { if (q.marcada !== q.certa) erros.push(i + 1); });
      var r = document.createElement('p');
      r.textContent = erros.length
        ? 'Reveja ' + (erros.length > 1 ? 'as questões ' : 'a questão ') + erros.join(', ').replace(/, (\d+)$/, ' e $1') + ' e o artigo citado em cada resposta. O material completo traz o resumo e as questões comentadas para continuar treinando.'
        : 'Você acertou todas. O material completo traz o resumo e as questões comentadas para continuar treinando.';
      quadro.appendChild(r);
      var b = document.createElement('div');
      b.className = 'qn-botoes';
      var compra = linkCompra();
      if (compra) b.appendChild(compra);
      var refazer = document.createElement('button');
      refazer.type = 'button';
      refazer.className = 'btn btn-ghost';
      refazer.textContent = 'Refazer o simulado';
      refazer.addEventListener('click', function () {
        questoes.forEach(limpar);
        atualizar();
        titulo.scrollIntoView();
      });
      b.appendChild(refazer);
      quadro.appendChild(b);
      if (!terminou) { terminou = true; evento('simulado-fim/' + acertos + '-de-' + questoes.length, 'Simulado concluido'); }
    }

    function limpar(q) {
      q.marcada = null;
      q.p.hidden = true;
      q.botoes.forEach(function (b) { b.disabled = false; b.className = 'qn-alt'; b.removeAttribute('aria-label'); });
    }

    function responder(q, letra) {
      if (q.marcada) return;
      q.marcada = letra;
      q.p.hidden = false;
      q.botoes.forEach(function (b) {
        b.disabled = true;
        var l = b.getAttribute('data-letra');
        if (l === q.certa) { b.className += ' qn-certa'; b.setAttribute('aria-label', b.textContent + ' (resposta certa)'); }
        else if (l === letra) { b.className += ' qn-errada'; b.setAttribute('aria-label', b.textContent + ' (sua resposta, errada)'); }
      });
      if (!comecou) { comecou = true; evento('simulado-inicio', 'Simulado iniciado'); }
      atualizar();
    }

    questoes.forEach(function (q) {
      q.el.open = true;
      q.botoes = Array.prototype.map.call(q.alts, function (li, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('data-letra', 'ABCDE'.charAt(i));
        while (li.firstChild) b.appendChild(li.firstChild);
        li.appendChild(b);
        li.className = 'qn-item';
        b.addEventListener('click', function () { responder(q, 'ABCDE'.charAt(i)); });
        return b;
      });
      limpar(q);
    });
    atualizar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
