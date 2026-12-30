/* Gráficos em SVG, sem dependências. */
(function () {
  'use strict';
  const dica = document.getElementById('dica');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

  function mostrar(html, x, y) {
    dica.innerHTML = html; dica.hidden = false;
    const r = dica.getBoundingClientRect();
    dica.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px';
    dica.style.top = (y - r.height - 12 < 8 ? y + 18 : y - r.height - 12) + 'px';
  }
  const esconder = () => { dica.hidden = true; };
  addEventListener('scroll', esconder, true);

  function escala(max, n = 4) {
    const bruto = (max || 1) / n, p = 10 ** Math.floor(Math.log10(bruto));
    const passo = [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= bruto);
    const t = []; for (let v = 0; v < max + passo * 0.999; v += passo) t.push(v);
    return t;
  }

  const linhasDica = (titulo, itens) => `<b>${esc(titulo)}</b>` + itens.map((i) => `<div><span>${i.cor ? `<i class="chave" style="background:${i.cor}"></i>` : ''}${esc(i.nome)}</span><span>${esc(i.valor)}</span></div>`).join('');

  function ligarDicas(el, conteudo) {
    el.querySelectorAll('.alvo').forEach((a) => {
      const i = Number(a.dataset.i);
      a.addEventListener('pointermove', (e) => mostrar(conteudo(i), e.clientX, e.clientY));
      a.addEventListener('pointerleave', esconder);
      a.addEventListener('blur', esconder);
      a.addEventListener('focus', () => { const r = a.getBoundingClientRect(); mostrar(conteudo(i), r.left + r.width / 2, r.top + 30); });
    });
  }

  // Colunas empilhadas. cats: [{rotulo, titulo, valores:[...]}], series: [{nome, cor}]
  function colunas(el, { cats, series, fmt, fmtEixo, descricao }) {
    const L = el.clientWidth, A = 260, e = 52, b = 26, topo = 20, h = A - topo - b;
    const totais = cats.map((c) => c.valores.reduce((s, v) => s + v, 0)), marcas = escala(Math.max(...totais)), max = marcas[marcas.length - 1];
    const faixa = (L - e) / cats.length, larg = Math.min(24, faixa * 0.66), y = (v) => topo + h - (v / max) * h;
    const pular = Math.ceil(40 / faixa), maior = totais.indexOf(Math.max(...totais));
    let s = `<svg viewBox="0 0 ${L} ${A}" height="${A}" role="group" aria-label="${esc(descricao)}">`;
    for (const m of marcas) s += `<line x1="${e}" x2="${L}" y1="${y(m)}" y2="${y(m)}" stroke="var(${m ? '--grade' : '--eixo'})"/><text x="${e - 8}" y="${y(m) + 4}" text-anchor="end">${fmtEixo(m)}</text>`;
    cats.forEach((c, i) => {
      const x = e + faixa * i + (faixa - larg) / 2; let base = 0;
      const ultimo = c.valores.reduce((u, v, k) => (v > 0 ? k : u), -1);
      c.valores.forEach((v, k) => {
        if (!v) return;
        const y0 = y(base) - (base ? 2 : 0), y1 = Math.min(y(base + v), y0 - 1), r = k === ultimo ? Math.min(4, y0 - y1) : 0; base += v;
        s += `<path d="M${x} ${y0}V${y1 + r}q0 ${-r} ${r} ${-r}H${x + larg - r}q${r} 0 ${r} ${r}V${y0}Z" fill="${series[k].cor}"/>`;
      });
      if (i === maior && totais[i]) s += `<text x="${Math.max(e + 26, Math.min(L - 30, x + larg / 2))}" y="${y(totais[i]) - 7}" text-anchor="middle" style="fill:var(--tinta);font-weight:600">${fmt(totais[i])}</text>`;
      if ((cats.length - 1 - i) % pular === 0) s += `<text x="${x + larg / 2}" y="${A - 7}" text-anchor="middle">${esc(c.rotulo)}</text>`;
      s += `<rect class="alvo" data-i="${i}" tabindex="0" role="img" aria-label="${esc(c.titulo + ': ' + fmt(totais[i]))}" x="${e + faixa * i}" y="${topo}" width="${faixa}" height="${h}"/>`;
    });
    el.innerHTML = s + '</svg>';
    ligarDicas(el, (i) => linhasDica(cats[i].titulo, [...series.map((q, k) => ({ nome: q.nome, cor: q.cor, valor: fmt(cats[i].valores[k]) })), { nome: 'Total', valor: fmt(totais[i]) }]));
  }

  // Linhas no tempo. series: [{nome, cor, pontos:[{x, y, titulo, extra}]}]
  function linhas(el, { series, fmt, fmtX, descricao }) {
    const L = el.clientWidth, A = 260, e = 36, b = 26, topo = 14, dir = 44, h = A - topo - b;
    const todos = series.flatMap((s, k) => s.pontos.map((p) => ({ ...p, k })));
    const marcas = escala(Math.max(...todos.map((p) => p.y))), max = marcas[marcas.length - 1];
    const x0 = Math.min(...todos.map((p) => p.x)), x1 = Math.max(...todos.map((p) => p.x));
    const x = (v) => e + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (L - e - dir), y = (v) => topo + h - (v / max) * h;
    let s = `<svg viewBox="0 0 ${L} ${A}" height="${A}" role="group" aria-label="${esc(descricao)}">`;
    for (const m of marcas) s += `<line x1="${e}" x2="${L - dir}" y1="${y(m)}" y2="${y(m)}" stroke="var(${m ? '--grade' : '--eixo'})"/><text x="${e - 8}" y="${y(m) + 4}" text-anchor="end">${m}</text>`;
    const nx = x1 === x0 ? 1 : Math.max(2, Math.min(6, Math.floor((L - e - dir) / 95)));
    for (let i = 0; i < nx; i++) { const v = nx === 1 ? x0 : x0 + (x1 - x0) * i / (nx - 1); s += `<text x="${x(v)}" y="${A - 7}" text-anchor="${i ? (i === nx - 1 ? 'end' : 'middle') : 'start'}">${fmtX(v)}</text>`; }
    for (const q of series) {
      const u = q.pontos[q.pontos.length - 1];
      s += `<path d="M${q.pontos.map((p) => x(p.x).toFixed(1) + ' ' + y(p.y).toFixed(1)).join('L')}" fill="none" stroke="${q.cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(u.x)}" cy="${y(u.y)}" r="4.5" fill="${q.cor}" stroke="var(--cartao)" stroke-width="2"/><text x="${x(u.x) + 9}" y="${y(u.y) + 4}" style="fill:var(--tinta);font-weight:600">${fmt(u.y)}</text>`;
    }
    s += `<g class="mira" visibility="hidden"><line y1="${topo}" y2="${topo + h}" stroke="var(--eixo)"/><circle r="5" stroke="var(--cartao)" stroke-width="2"/></g><rect class="area" tabindex="0" role="img" aria-label="${esc(descricao)}. Use as setas para percorrer os pontos." x="${e}" y="${topo}" width="${L - e - dir + 8}" height="${h}" fill="transparent"/>`;
    el.innerHTML = s + '</svg>';
    const svg = el.firstChild, mira = svg.querySelector('.mira'), area = svg.querySelector('.area');
    const ordem = [...todos].sort((a, c) => a.x - c.x); let atual = ordem.length - 1;
    const focar = (p) => {
      mira.setAttribute('visibility', 'visible');
      const l = mira.children[0], c = mira.children[1];
      l.setAttribute('x1', x(p.x)); l.setAttribute('x2', x(p.x)); c.setAttribute('cx', x(p.x)); c.setAttribute('cy', y(p.y)); c.setAttribute('fill', series[p.k].cor);
      const r = svg.getBoundingClientRect();
      mostrar(linhasDica(p.titulo, [{ nome: series[p.k].nome, cor: series[p.k].cor, valor: fmt(p.y) + ' km/l' }, ...(p.extra || [])]), r.left + x(p.x), r.top + y(p.y));
    };
    const sair = () => { mira.setAttribute('visibility', 'hidden'); esconder(); };
    area.addEventListener('pointermove', (ev) => {
      const r = svg.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
      const d = (p) => Math.hypot(x(p.x) - px, (y(p.y) - py) * 0.6);
      atual = ordem.reduce((m, p, i) => (d(p) < d(ordem[m]) ? i : m), 0); focar(ordem[atual]);
    });
    area.addEventListener('pointerleave', sair); area.addEventListener('blur', sair);
    area.addEventListener('focus', () => focar(ordem[atual]));
    area.addEventListener('keydown', (ev) => {
      const passo = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (!passo) return;
      ev.preventDefault(); atual = Math.max(0, Math.min(ordem.length - 1, atual + passo)); focar(ordem[atual]);
    });
  }

  window.Graficos = { colunas, linhas, esc, ligarDicas, linhasDica };
})();
