/* Tela do RodaCusto. */
(function () {
  'use strict';
  const N = window.Nucleo, A = window.Armazem, F = window.Fuelio, G = window.Graficos, esc = G.esc, $ = (s) => document.querySelector(s);

  // ---------- formatos ----------
  const nf = (d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const f0 = nf(0), f1 = nf(1), f2 = nf(2);
  const reais = (v) => 'R$\u00a0' + f0.format(v), reais2 = (v) => 'R$\u00a0' + f2.format(v);
  const km = (v) => f0.format(v) + '\u00a0km', pct = (v) => f0.format(Math.abs(v) * 100) + '%';
  const data = (s) => s.split('-').reverse().join('/');
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const mesAno = (s) => MES[Number(s.slice(5, 7)) - 1] + '/' + s.slice(2, 4);
  const curto = (v) => v.nome.split(' ').slice(0, /^\d/.test(v.nome.split(' ')[1] || '') && !/\d\.\d/.test(v.nome.split(' ')[1]) || v.nome.split(' ')[0].length < 3 ? 2 : 1).join(' ');

  // ---------- estado ----------
  const guardar = (k, v) => { try { localStorage.setItem('rodacusto.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const pegar = (k, p) => { try { return JSON.parse(localStorage.getItem('rodacusto.' + k)) || p; } catch (e) { return p; } };
  const base = window.RODACUSTO_DADOS || [];
  let estado = A.vazio();
  let veiculos = [], quem = 'todos', periodo = '12m', busca = '';
  const agora = new Date(), hoje = [agora.getFullYear(), String(agora.getMonth() + 1).padStart(2, '0'), String(agora.getDate()).padStart(2, '0')].join('-');

  // O que está gravado neste navegador manda. O arquivo dados/dados.js só completa: entra
  // na primeira vez, quando traz um veículo que falta ou quando foi gerado de novo.
  function carregar() {
    const salvo = pegar('estado', null), marca = A.assinatura(base), vista = pegar('base', null);
    estado = A.abrir(salvo, base, vista !== null && vista !== marca);
    guardar('base', marca);
    usar();
  }
  function usar() {
    veiculos = estado.veiculos.filter((v) => !A.inativo(estado, v.nome));
    if (quem !== 'todos' && !veiculos.some((v) => v.nome === quem)) quem = 'todos';
  }
  // Só troca o que está na tela se a gravação deu certo.
  function mudar(novo) {
    if (!guardar('estado', novo)) return false;
    estado = novo; usar(); pintar();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return true;
  }
  const cor = (v) => `var(--veiculo${estado.veiculos.indexOf(v) % 5})`;
  const escolhidos = () => (quem === 'todos' ? veiculos : veiculos.filter((v) => v.nome === quem));
  // Sem abastecer há 6 meses, o veículo provavelmente foi vendido ou está parado: conta no
  // histórico, mas não em previsões e avisos.
  const emUso = (v) => v.abastecimentos.length > 0 && v.abastecimentos[v.abastecimentos.length - 1].data >= N.maisMeses(hoje, -6);
  const analisaveis = () => escolhidos().filter((v) => v.abastecimentos.length > 1);

  function intervalo() {
    if (periodo === 'tudo') return { ini: '1990-01-01', fim: hoje, texto: 'todo o histórico' };
    if (periodo === '12m') return { ini: N.maisMeses(hoje.slice(0, 7) + '-01', -11), fim: hoje, texto: 'últimos 12 meses' };
    const f = periodo + '-12-31';
    return { ini: periodo + '-01-01', fim: f > hoje ? hoje : f, texto: periodo };
  }

  // Datas exatas do período, para não haver dúvida do que entra na conta.
  const faixa = (p) => (periodo === 'tudo' ? 'todo o histórico' : `${mesAno(p.ini)} a ${mesAno(p.fim)}`);

  function filtros() {
    const nomes = veiculos.length > 1 ? [['todos', 'Todos'], ...veiculos.map((v) => [v.nome, curto(v)])] : veiculos.map((v) => [v.nome, curto(v)]);
    $('#veiculos').innerHTML = nomes.map(([id, n]) => `<button type="button" data-v="${esc(id)}" aria-pressed="${id === quem || nomes.length === 1}">${esc(n)}</button>`).join('');
    const anos = [...new Set(veiculos.flatMap((v) => [...v.abastecimentos, ...v.despesas].map((x) => x.data.slice(0, 4))))].sort().reverse();
    if (/^\d{4}$/.test(periodo) && !anos.includes(periodo)) periodo = '12m'; // ano só de um veículo desativado ou removido
    $('#periodo').innerHTML = [['12m', 'Últimos 12 meses'], ['tudo', 'Todo o histórico'], ...anos.map((a) => [a, a])].map(([v, t]) => `<option value="${v}"${v === periodo ? ' selected' : ''}>${t}</option>`).join('');
  }

  // ---------- seções ----------
  const legenda = (l) => `<div class="legenda">${l.map((s) => `<span><i style="background:${s.cor}"></i>${esc(s.nome)}</span>`).join('')}</div>`;
  const tabela = (cab, linhas) => `<div class="rolagem"><table><thead><tr>${cab.map((c) => `<th${c[1] ? ' class="n"' : ''}>${c[0]}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c, i) => `<td${cab[i][1] ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const numeros = (cab, linhas) => `<details><summary>Ver os números</summary>${tabela(cab, linhas)}</details>`;
  const SERIES = Object.entries(N.GRUPOS).map(([id, nome]) => ({ id, nome, cor: `var(--${id})` }));

  function secResumo(rs, t, p) {
    const comKm = rs.filter((r) => r.km > 0), faltando = comKm.filter((r) => r.parteSem > 0.15 && r.combustivelEstimado > r.combustivel * 1.05);
    const meses = Math.max(1, N.serieGastosMeses(rs.map((r) => r.veiculo), p.ini, p.fim));
    let var_ = '';
    if (periodo !== 'tudo') {
      const ant = N.somarResumos(rs.map((r) => N.resumo(r.veiculo, N.maisMeses(p.ini, -12), N.maisMeses(p.fim, -12))));
      if (ant.gasto > 0) { const d = t.gasto / ant.gasto - 1; var_ = `${pct(d)} ${d >= 0 ? 'a mais' : 'a menos'} que um ano antes`; }
    }
    const ativos = rs.filter((r) => emUso(r.veiculo));
    const consumo = rs.filter((r) => r.nAbast && r.kml).map((r) => `${rs.length > 1 ? esc(curto(r.veiculo)) + ' ' : ''}${f1.format(r.kml)}`);
    return `<section class="cartao resumo">
      <div class="heroi"><h2>Custo real por km rodado</h2><p>${faixa(p)}</p><strong>${t.custoKm === null ? '–' : reais2(t.custoKm)} <small>/km</small></strong>
      <p>${faltando.length ? `Inclui uma estimativa para os abastecimentos do ${faltando.map((r) => esc(curto(r.veiculo))).join(' e ')} que não foram registrados.` : 'Combustível, manutenção, impostos, seguro e multas.'}</p></div>
      <dl class="numeros">
        <div><dt>Gasto registrado</dt><dd>${reais(t.gasto)}<small>${var_}</small></dd></div>
        <div><dt>Média por mês</dt><dd>${reais(t.gasto / meses)}<small>em ${meses} ${meses === 1 ? 'mês' : 'meses'}</small></dd></div>
        <div><dt>Distância</dt><dd>${km(t.km)}<small>${km(t.km / meses)} por mês</small></dd></div>
        <div><dt>Combustível</dt><dd>${reais(t.combustivel)}<small>${t.gasto ? pct(t.combustivel / t.gasto) : '0%'} do gasto registrado</small></dd></div>
        <div><dt>Consumo médio (km/l)</dt><dd>${consumo.length > 1 ? `<span style="font-size:.8em">${consumo.join('<br>')}</span>` : consumo[0] || '–'}</dd></div>
        <div><dt>Previsão para um mês típico</dt><dd>${ativos.length ? reais(N.soma(ativos, (r) => N.previsaoMes(r.veiculo))) : '–'}<small>${ativos.length ? 'pelo ritmo atual de uso' : 'sem abastecer há mais de 6 meses'}</small></dd></div>
      </dl></section>`;
  }

  function secAchados(vs, rs, p) {
    const a = [];
    for (const r of rs) {
      const n = esc(curto(r.veiculo)), falta = r.combustivelEstimado - r.combustivel;
      if (r.km > 0 && r.parteSem > 0.15 && falta > 100) a.push([`Faltam cerca de ${reais(falta)} em abastecimentos do ${n}`, `${pct(r.parteSem)} dos km estão em trechos com registro incompleto. A estimativa usa o consumo dos trechos completos. Sem ela, o custo por km parece menor do que é.`]);
    }
    const x = rs.filter((r) => r.km > 300).sort((c, d) => c.combustivelKm - d.combustivelKm);
    if (x.length > 1) {
      const m = x[0], c = x[x.length - 1], eco = (c.combustivelKm - m.combustivelKm) * m.km;
      if (eco > 0) a.push([`Rodar com ${esc(curto(m.veiculo))} em vez de ${esc(curto(c.veiculo))} poupou ${reais(eco)} em combustível`, `Cada km custa ${reais2(m.combustivelKm)} em combustível com um e ${reais2(c.combustivelKm)} com o outro, em ${km(m.km)} rodados.`]);
    }
    for (const v of vs.filter(emUso)) {
      const s = N.saudeConsumo(v), n = esc(curto(v));
      if (!s) continue;
      if (s.variacao < -0.1) a.push([`${n} está rendendo ${pct(s.variacao)} menos que o normal`, `Comparação dos últimos 6 trechos com o histórico do mesmo combustível. Vale checar pneus, filtros e velas.`]);
      else a.push([`Consumo do ${n} dentro do normal`, `Últimos 6 trechos: ${f1.format(s.kml)} km/l, ${pct(s.variacao)} ${s.variacao < 0 ? 'abaixo' : 'acima'} do histórico com o mesmo combustível.`]);
    }
    const multas = vs.flatMap((v) => v.despesas).filter((d) => d.data >= p.ini && d.data <= p.fim && /multa/i.test(d.categoria));
    if (multas.length) a.push([`${reais(N.soma(multas, (d) => d.valor))} em multas`, `${multas.length} ${multas.length === 1 ? 'multa registrada' : 'multas registradas'} no período.`]);
    const vencidas = vs.filter(emUso).flatMap((v) => N.manutencoes(v, hoje, estado.ajustes).filter((m) => m.estado === 'vencida').map((m) => m.nome.toLowerCase() + ' (' + esc(curto(v)) + ')'));
    if (vencidas.length) a.push([`${vencidas.length} ${vencidas.length === 1 ? 'manutenção passou' : 'manutenções passaram'} do prazo`, `Pelos registros: ${vencidas.join(', ')}. Se já foi feita, falta lançar.`]);
    return `<section class="cartao"><h2>O que chama atenção</h2><ul class="achados">${a.map(([t, d]) => `<li><b>${t}</b>${d}</li>`).join('')}</ul></section>`;
  }

  function secComparar(rs) {
    const l = rs.filter((r) => r.custoKm !== null && r.km > 0);
    if (!l.length) return '';
    const max = Math.max(...l.map((r) => r.custoKm));
    const parte = (r) => [r.combustivelKm, r.manutencaoKm, r.fixosKm];
    return `<section class="cartao estreita"><h2>Para onde vai cada km</h2><p class="sub">Custo por km, dividido por tipo de gasto</p>${legenda(SERIES)}
      <div class="comp">${l.map((r, i) => `<div><header><span>${esc(curto(r.veiculo))}</span><span>${reais2(r.custoKm)}/km</span></header><div class="pilha alvo" data-i="${i}" tabindex="0" role="img" aria-label="${esc(SERIES.map((s, k) => s.nome + ' ' + reais2(parte(r)[k])).join(', '))}" style="width:${r.custoKm / max * 100}%">${parte(r).map((v, k) => (v ? `<span style="flex:${v};background:${SERIES[k].cor}"></span>` : '')).join('')}</div></div>`).join('')}</div>
      ${numeros([['Veículo'], ['Combustível', 1], ['Manutenção', 1], ['Impostos etc.', 1]], l.map((r) => [esc(curto(r.veiculo)), ...parte(r).map(reais2)]))}
      <p class="nota">Não inclui a desvalorização do veículo.</p></section>`;
  }

  // Quanto tempo e quantos km dura cada abastecimento.
  const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const nDias = (n) => `${f0.format(n)} ${Math.round(n) === 1 ? 'dia' : 'dias'}`;
  function secRitmo(v, p) {
    const r = N.ritmo(v, p.ini, p.fim, hoje); if (!r || (!r.usados && !r.rende)) return '';
    const usando = emUso(v), a = r.anterior, falta = r.proximo ? N.dia(r.proximo) - N.dia(hoje) : 0;
    const bloco = (t, n, d) => `<div><dt>${t}</dt><dd>${n}<small>${d}</small></dd></div>`;
    const l = [
      bloco('Abastece a cada', r.dias ? nDias(r.dias.media) : '–', r.dias ? `de ${f0.format(r.dias.min)} a ${nDias(r.dias.max)}` : 'sem intervalo completo'),
      bloco('Roda com cada um', r.km ? km(r.km.media) : '–', r.km ? `de ${f0.format(r.km.min)} a ${km(r.km.max)}` : 'sem intervalo completo'),
      bloco('Valor habitual', reais(r.habitual), r.habitualVezes ? `${r.habitualVezes} de ${r.n} vezes` : `valor central de ${r.n}`),
      bloco('Último', r.ultimo.ha === 0 ? 'Hoje' : r.ultimo.ha === 1 ? 'Ontem' : `Há ${nDias(r.ultimo.ha)}`, `${data(r.ultimo.data)}, ${reais2(r.ultimo.valor)}`),
    ];
    if (a) l.push(bloco('O anterior rendeu', a.completo ? km(a.km) : '–', a.completo ? `em ${nDias(a.dias)}, ${f1.format(a.kml)} km/l` : 'faltou lançar algum'));
    if (usando && r.proximo) l.push(bloco('Próximo previsto', falta === 0 ? 'Hoje' : falta < 0 ? `Há ${nDias(-falta)}` : `Em ${nDias(falta)}`, falta < 0 ? `era ${data(r.proximo)}: já abasteceu e falta lançar?` : data(r.proximo)));
    const notas = [r.fora ? `As médias usam ${r.usados} ${r.usados === 1 ? 'intervalo completo' : 'intervalos completos'}. ${r.fora} ${r.fora === 1 ? 'ficou' : 'ficaram'} de fora porque faltou lançar algum abastecimento.` : '', r.diaSemana ? `Dia em que mais abastece: ${SEMANA[r.diaSemana.dia]} (${r.diaSemana.vezes} de ${r.n}).` : ''].filter(Boolean).join(' ');
    return `<section class="cartao meia" data-ritmo="${esc(v.nome)}"><h2>Ritmo de abastecimento: ${esc(curto(v))}</h2><p class="sub">Médias de ${faixa(p)}</p>
      <dl class="numeros">${l.join('')}</dl>
      ${usando && r.rende ? `<div class="rende"><label class="campo">Quanto rendem (R$)<input inputmode="decimal" value="${r.habitual}"></label><div class="veredito" aria-live="polite"></div></div>` : ''}
      ${notas ? `<p class="nota">${notas}</p>` : ''}
      <details><summary>Ver cada abastecimento</summary>${tabela([['Data'], ['Valor', 1], ['Rodou', 1], ['Durou', 1], ['km/l', 1]], [...r.lista].reverse().map((x) => [data(x.data), reais2(x.valor), km(x.km), nDias(x.dias), x.completo ? f1.format(x.kml) : 'faltou lançar']))}</details></section>`;
  }
  function ligarRitmo(sec) {
    const c = sec.querySelector('.rende input'); if (!c) return;
    const x = N.ritmo(veiculos.find((v) => v.nome === sec.dataset.ritmo), '1990-01-01', hoje, hoje).rende, alvo = sec.querySelector('.veredito');
    const calc = () => {
      const s = c.value.trim(), valor = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
      if (!(valor > 0)) { alvo.textContent = 'Informe um valor em reais.'; return; }
      const litros = valor / x.preco, k = litros * x.kml;
      alvo.innerHTML = `<b>Cerca de ${km(k)}, ${nDias(Math.max(1, k / x.porDia))}</b>${f1.format(litros)} litros de ${x.combustivel} a ${reais2(x.preco)}, fazendo ${f1.format(x.kml)} km/l e rodando ${km(x.porDia)} por dia. Dá ${reais2(x.porDia / x.kml * x.preco)} por dia.`;
    };
    c.addEventListener('input', calc); calc();
  }

  function secFlex(v) {
    const x = N.flex(v);
    if (!x) return '';
    return `<section class="cartao meia" data-flex="${esc(v.nome)}"><h2>Etanol ou gasolina no ${esc(curto(v))}?</h2>
      <p class="sub">No seu carro, o etanol compensa até ${pct(x.razao)} do preço da gasolina. Digite os preços do posto.</p>
      <div class="flex"><label class="campo">Etanol (R$/litro)<input inputmode="decimal" data-c="e" value="${f2.format(x.etanol.ultimo.preco)}"></label>
      <label class="campo">Gasolina (R$/litro)<input inputmode="decimal" data-c="g" value="${f2.format(x.gasolina.ultimo.preco)}"></label>
      <div class="veredito" aria-live="polite"></div></div>
      <p class="nota">Rendimento típico: ${f1.format(x.etanol.kml)} km/l com etanol (${x.etanol.n} trechos) e ${f1.format(x.gasolina.kml)} km/l com gasolina (${x.gasolina.n} trechos). Quando o Fuelio não informa o combustível, ou o preço não combina com ele, vale o preço do litro.</p></section>`;
  }

  function ligarFlex(sec) {
    const x = N.flex(veiculos.find((v) => v.nome === sec.dataset.flex));
    const calc = () => {
      const [e, g] = ['e', 'g'].map((c) => Number(sec.querySelector(`[data-c=${c}]`).value.replace(',', '.')));
      const alvo = sec.querySelector('.veredito');
      if (!(e > 0 && g > 0)) { alvo.textContent = 'Informe os dois preços.'; return; }
      const cent = (v) => Math.round(v * 100) / 100, ce = cent(e / x.etanol.kml * 100), cg = cent(g / x.gasolina.kml * 100), dif = Math.abs(ce - cg);
      alvo.innerHTML = `<b>${dif < Math.min(ce, cg) * 0.02 ? 'Tanto faz' : ce < cg ? 'Abasteça com etanol' : 'Abasteça com gasolina'}</b>100 km custam ${reais2(ce)} com etanol e ${reais2(cg)} com gasolina: diferença de ${reais2(dif)}.`;
    };
    sec.addEventListener('input', calc); calc();
  }

  function secManutencao(vs) {
    const l = vs.filter(emUso).flatMap((v) => N.manutencoes(v, hoje, estado.ajustes).map((m) => ({ ...m, v })));
    if (!l.length) return '';
    const ordem = { vencida: 0, proxima: 1, ok: 2 }, nomes = { vencida: 'Passou do prazo', proxima: 'Está perto', ok: 'Em dia' };
    l.sort((a, b) => ordem[a.estado] - ordem[b.estado] || b.uso - a.uso);
    const campo = (m, c) => `<input inputmode="numeric" aria-label="Intervalo em ${c === 'km' ? 'km' : 'meses'}: ${esc(m.nome)}, ${esc(curto(m.v))}" data-aj="${esc(m.v.nome + '|' + m.id)}" data-c="${c}" value="${m[c] || ''}">`;
    return `<section class="cartao"><h2>Próximas manutenções</h2><p class="sub">Calculadas pelo último registro e pelo seu ritmo de uso. Os intervalos são sugestões genéricas: ajuste conforme o manual do veículo.</p>
      ${tabela([['Item'], ['Situação'], ['Prevista para'], ['Última vez'], ['A cada (km)', 1], ['ou (meses)', 1]], l.map((m) => [
        `${esc(m.nome)}<small>${esc(curto(m.v))}</small>`, `<span class="estado ${m.estado}">${nomes[m.estado]}</span>`,
        (m.prevista ? mesAno(m.prevista) : '–') + (m.faltaKm !== null ? `<small>${m.faltaKm >= 0 ? 'faltam ' + km(m.faltaKm) : km(-m.faltaKm) + ' além'}</small>` : ''),
        `${data(m.ultima.data)}<small>${km(m.kmFeito)}</small>`, campo(m, 'km'), campo(m, 'meses')]))}</section>`;
  }

  // Manutenção é esporádica: começa mostrando todo o histórico, com opção de ver só o período.
  let manutencaoTudo = true;
  function secSistemas(vs, periodoTopo) {
    const escolher = periodo !== 'tudo', tudo = !escolher || manutencaoTudo, p = tudo ? { ini: '1990-01-01', fim: hoje } : periodoTopo, quando = tudo ? 'todo o histórico' : faixa(p);
    if (!N.porSistema(vs, '1990-01-01', hoje).length) return '';
    const l = N.porSistema(vs, p.ini, p.fim);
    const itens = vs.flatMap((v) => v.despesas.filter((d) => d.data >= p.ini && d.data <= p.fim && d.valor && N.grupoDespesa(d) === 'manutencao').map((d) => ({ ...d, v }))).sort((a, b) => b.data.localeCompare(a.data));
    return `<section class="cartao meia" id="manutencao"><h2>Manutenção por parte do veículo</h2><p class="sub">${reais(N.soma(l, (x) => x.valor))} em ${itens.length} ${itens.length === 1 ? 'registro' : 'registros'}, ${quando}</p>
      ${escolher ? `<div class="abas" role="group" aria-label="Período da manutenção"><button type="button" data-manut="tudo" aria-pressed="${tudo}">Todo o histórico</button><button type="button" data-manut="periodo" aria-pressed="${!tudo}">${faixa(periodoTopo)}</button></div>` : ''}
      <div class="barras">${l.map((x) => `<span>${x.nome}</span><div style="width:${x.valor / l[0].valor * 100}%"></div><span>${reais(x.valor)}</span>`).join('')}</div>
      <p class="nota">${l.length ? '' : 'Nenhuma manutenção lançada neste período. '}Soma serviços, peças e acessórios. Não entram combustível, IPVA, licenciamento, seguro e multas.</p>
      <details><summary>Ver os registros somados</summary>${tabela([['Data'], ['Serviço'], ['Valor', 1]], itens.map((d) => [data(d.data), `${esc(d.titulo || d.categoria)}<small>${esc(N.sistemaDespesa(d) + (vs.length > 1 ? ' · ' + curto(d.v) : ''))}</small>`, reais2(d.valor)]))}</details></section>`;
  }

  function secPostos(vs, p) {
    const todos = N.postos(vs, p.ini, p.fim), sem = todos.find((x) => !x.posto);
    // Os sem identificação vão no fim: podem ser vários postos, então não entram na classificação.
    const l = [...todos.filter((x) => x.posto && x.n > 1).slice(0, 8), ...(sem ? [sem] : [])];
    if (!l.length) return '';
    const cidades = (x) => Object.entries(x.cidades).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c || 'sem cidade'}: ${n}`).join(', ');
    return `<section class="cartao meia"><h2>Postos mais baratos para você</h2><p class="sub">Preço do litro comparado à sua média na mesma época, com o mesmo combustível</p>
      ${tabela([['Posto'], ['Visitas', 1], ['Preço', 1], ['Último litro', 1]], l.map((x) => [x.posto ? `${esc(x.posto)}<small>${esc(x.cidade)}</small>` : `<i>Sem identificação</i><small>${esc(cidades(x))}</small>`, x.n,
        Math.abs(x.dif) < 0.0005 ? 'na média' : `<span class="${x.dif < 0 ? 'bom' : 'ruim'}">${f1.format(Math.abs(x.dif) * 100)}% ${x.dif < 0 ? 'abaixo' : 'acima'}</span>`,
        `${reais2(x.ultimo.preco)}<small>${x.ultimo.combustivel}, ${mesAno(x.ultimo.data)}</small>`]))}
      <p class="nota">Postos com nome aparecem a partir de 2 visitas.${sem ? ' "Sem identificação" pode juntar vários postos. Para dar nome a eles, busque "sem identificação" nos registros e toque em cada um.' : ''}</p></section>`;
  }

  function secConferir(vs) {
    const l = vs.flatMap((v) => {
      const itens = N.conferir(v).map((d) => `<b>${esc(d.titulo)}</b>, ${data(d.data)} (${esc(curto(v))}): está com ${km(d.km)}, mas o odômetro devia marcar perto de ${km(d.esperado)}.`);
      const anos = N.anosSemImpostos(v, hoje);
      if (anos.length) itens.push(`<b>Sem IPVA, licenciamento ou seguro</b> do ${esc(curto(v))} em ${anos.join(', ')}. Se você pagou, o custo real desses anos é maior.`);
      return itens;
    });
    return l.length ? `<section class="cartao"><h2>Registros para conferir no Fuelio</h2><ul style="margin:8px 0 0;padding-left:20px">${l.map((x) => `<li>${x}</li>`).join('')}</ul></section>` : '';
  }

  function linhasRegistros(vs, p) {
    const q = N.semAcento(busca).replace(/[^a-z0-9,.]+/g, ' ').trim(); // compara pelo começo das palavras; a busca olha todo o histórico, não só o período do topo
    return vs.flatMap((v) => [
      ...v.abastecimentos.map((a) => ({ data: a.data, v, tipo: a.combustivel === 'etanol' ? 'Etanol' : 'Gasolina', desc: a.posto || 'Posto sem identificação', lista: 'abastecimentos', id: a.id, obs: [f1.format(a.litros) + ' l a ' + reais2(a.preco), a.obs].filter(Boolean).join(' · '), km: a.km, valor: a.valor })),
      ...v.despesas.map((d) => ({ data: d.data, v, tipo: d.categoria, lista: 'despesas', id: d.id, desc: d.titulo || d.categoria, obs: d.obs, km: d.km, valor: d.valor })),
    ]).filter((r) => (q ? (' ' + N.semAcento([r.tipo, r.desc, r.obs, r.v.nome].join(' ')).replace(/[^a-z0-9,.]+/g, ' ')).includes(' ' + q) : r.data >= p.ini && r.data <= p.fim)).sort((a, b) => b.data.localeCompare(a.data) || (b.km || 0) - (a.km || 0));
  }
  function pintarRegistros() {
    const p = intervalo(), l = linhasRegistros(escolhidos(), p), buscando = !!busca.trim();
    const dentro = l.filter((r) => r.data >= p.ini && r.data <= p.fim), fora = l.filter((r) => r.data < p.ini || r.data > p.fim);
    const item = (r) => `<li><button type="button" data-editar="${esc(r.id)}" data-lista="${r.lista}" data-v="${esc(r.v.nome)}"><span><b>${esc(r.desc)}</b><small>${esc([r.tipo, veiculos.length > 1 ? curto(r.v) : '', r.obs].filter(Boolean).join(' · '))}</small></span><span class="n"><b>${reais2(r.valor)}</b><small>${data(r.data)}${r.km ? ' · ' + km(r.km) : ''}</small></span></button></li>`;
    const conta = (x) => `${x.length} ${x.length === 1 ? 'registro' : 'registros'}, ${reais2(N.soma(x, (r) => r.valor))}`;
    // Na busca, separa o que entra nas contas do período do que está fora dele.
    const grupo = (titulo, x) => (x.length ? `<h3>${titulo}: ${conta(x)}</h3><ul>${x.map(item).join('')}</ul>` : '');
    $('#registros').innerHTML = !l.length ? '<p>Nenhum registro encontrado.</p>' : buscando && periodo !== 'tudo' ? grupo(`No período (${faixa(p)})`, dentro) + grupo('Fora do período', fora) : `<ul>${l.map(item).join('')}</ul>`;
    $('#contagem').textContent = `${conta(l)}, ${buscando ? 'em todo o histórico' : faixa(p)}`;
  }

  // Cartões de meia largura; se sobrar um, ele ocupa a linha toda.
  function emPares(l) {
    l = l.filter(Boolean);
    if (l.length % 2) l.push(l.pop().replace('cartao meia', 'cartao'));
    return l.join('');
  }

  // ---------- pintura ----------
  let graficos = [];
  function pintar() {
    filtros();
    $('#novo').hidden = $('#veiculos').hidden = $('#periodo').hidden = !veiculos.length;
    document.body.classList.toggle('tem-lancar', !!veiculos.length);
    graficos = [];
    if (!veiculos.length && estado.veiculos.length) { $('#painel').innerHTML = '<div class="cartao vazio"><h2>Todos os veículos estão desativados</h2><p>Reative um deles para ver os números.</p><p class="acoes"><button type="button" data-acao="dados" class="principal">Ver veículos</button></p></div>'; return; }
    if (!veiculos.length) { $('#painel').innerHTML = '<div class="cartao vazio"><h2>Vamos começar</h2><p>Traga seu histórico do Fuelio ou de um backup do RodaCusto, ou cadastre um veículo do zero.</p><p class="acoes"><button type="button" data-acao="arquivo" class="principal">Escolher arquivo</button><button type="button" data-acao="veiculo">Cadastrar veículo</button></p></div>'; return; }
    const secRegistros = `<section class="cartao"><div class="cabeca"><div><h2>Registros</h2><p class="sub" id="contagem"></p></div><input class="busca" type="search" placeholder="Buscar em todo o histórico" aria-label="Buscar nos registros" value="${esc(busca)}"></div><p class="nota" style="margin:0 0 8px">Toque em um registro para editar ou apagar.</p><div class="lista" id="registros"></div></section>`;
    if (!analisaveis().length) { $('#painel').innerHTML = '<div class="cartao vazio"><h2>Quase lá</h2><p>Os cálculos aparecem a partir do segundo abastecimento.</p></div>' + secRegistros; pintarRegistros(); return; }
    const vs = analisaveis(), p = intervalo(), rs = vs.map((v) => N.resumo(v, p.ini, p.fim)), t = N.somarResumos(rs);
    if (!t.gasto && !t.km) { $('#painel').innerHTML = `<div class="cartao vazio"><h2>Sem registros: ${esc(p.texto)}</h2><p>Escolha outro período ou veículo.</p></div>`; return; }
    const g = N.serieGastos(vs, p.ini, p.fim), nome = (c) => (g.anual ? c : mesAno(c + '-01'));
    const linhas = vs.map((v) => ({ v, nome: curto(v), cor: cor(v), pontos: N.serieConsumo(v, p.ini, p.fim).map((c) => ({ x: N.dia(c.data), y: c.kml, titulo: data(c.data), extra: N.flex(v) ? [{ nome: 'Com etanol', valor: c.etanol + ' de 5 trechos' }] : [] })) })).filter((l) => l.pontos.length > 1);
    $('#painel').innerHTML = secResumo(rs, t, p) + secAchados(vs, rs, p) + emPares(vs.map((v) => secRitmo(v, p)))
      + `<section class="cartao larga"><h2>Gastos por ${g.anual ? 'ano' : 'mês'}</h2><p class="sub">Somente valores registrados, ${faixa(p)}</p>${legenda(SERIES)}<div id="g-gastos"></div>${numeros([[g.anual ? 'Ano' : 'Mês'], ...SERIES.map((s) => [s.nome, 1]), ['Total', 1]], g.pontos.map((x) => [nome(x.chave), ...SERIES.map((s) => reais2(x[s.id])), reais2(x.combustivel + x.manutencao + x.fixos)]))}</section>`
      + secComparar(rs)
      + (linhas.length ? `<section class="cartao"><h2>Consumo ao longo do tempo (km/l)</h2><p class="sub">Média dos últimos 5 trechos, porque um abastecimento parcial isolado engana. Ficam de fora os trechos com abastecimento não registrado.</p>${linhas.length > 1 ? legenda(linhas) : ''}<div id="g-consumo"></div>${numeros([['Data'], ['Veículo'], ['km/l', 1]], linhas.flatMap((l) => l.pontos.map((x) => [x.titulo, esc(l.nome), f1.format(x.y)])))}</section>` : '')
      + secManutencao(vs) + emPares([...vs.map(secFlex), secSistemas(vs, p), secPostos(vs, p)]) + secConferir(vs)
      + secRegistros;
    graficos = [
      () => G.colunas($('#g-gastos'), { series: SERIES, cats: g.pontos.map((x) => ({ rotulo: g.anual ? x.chave : nome(x.chave), titulo: nome(x.chave), valores: SERIES.map((s) => x[s.id]) })), fmt: reais, fmtEixo: (v) => f0.format(v), descricao: 'Gastos registrados por ' + (g.anual ? 'ano' : 'mês') }),
      () => linhas.length && G.linhas($('#g-consumo'), { series: linhas, fmt: (v) => f1.format(v), fmtX: (d) => mesAno(N.iso(Math.round(d))), descricao: 'Consumo em km por litro ao longo do tempo' }),
    ];
    graficos.forEach((f) => f());
    pintarRegistros();
    document.querySelectorAll('[data-flex]').forEach(ligarFlex);
    document.querySelectorAll('[data-ritmo]').forEach(ligarRitmo);
    const l = rs.filter((r) => r.custoKm !== null && r.km > 0), comp = $('.comp');
    if (comp) G.ligarDicas(comp, (i) => G.linhasDica(curto(l[i].veiculo), SERIES.map((s) => ({ nome: s.nome, cor: s.cor, valor: reais2(l[i][s.id + 'Km']) + '/km' }))));
  }

  // ---------- eventos ----------
  const avisar = (t) => { $('#aviso').textContent = t; $('#aviso').hidden = false; };
  $('#veiculos').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { quem = b.dataset.v; pintar(); [...document.querySelectorAll('#veiculos button')].find((x) => x.dataset.v === quem).focus(); } });
  $('#periodo').addEventListener('change', (e) => { periodo = e.target.value; pintar(); });
  $('#arquivo').addEventListener('change', async (e) => {
    const msgs = []; let novo = estado;
    for (const a of e.target.files) {
      try { for (const c of await F.abrir(a)) { const r = A.receber(novo, c.texto, c.em); novo = r.estado; msgs.push(r.texto); } } catch (x) { msgs.push(`${a.name}: ${x.message}`); }
    }
    e.target.value = '';
    if (novo !== estado && !mudar(novo)) msgs.splice(0, msgs.length, 'O navegador não conseguiu gravar neste aparelho. Nada foi alterado.');
    $('#dados').close(); avisar(msgs.join(' ')); scrollTo(0, 0);
  });

  // ---------- pasta de backups do Fuelio (só no PC) ----------
  let pasta = null, lendo = false, achados = [];
  const quando = (em) => { const d = new Date(em); return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };
  const mostrarBotao = () => { $('#atualizar').hidden = !pasta; $('#atualizar').disabled = lendo; $('#atualizar').textContent = lendo ? 'Atualizando…' : 'Atualizar'; };

  // "gesto": a pessoa clicou, então o navegador pode pedir a permissão de leitura.
  async function atualizar(gesto) {
    if (!pasta || lendo) return;
    lendo = true; mostrarBotao();
    try {
      if ((await pasta.queryPermission({ mode: 'read' })) !== 'granted') {
        if (!gesto) return;
        if ((await pasta.requestPermission({ mode: 'read' })) !== 'granted') { avisar('Sem permissão para ler a pasta do Fuelio. Clique em Atualizar e escolha permitir.'); return; }
      }
      const l = await F.ler(pasta), marcados = pegar('sincronizar', {});
      if (l.some((x) => !(x.chave in marcados))) { if (gesto) escolherVeiculos(l); return; }
      aplicar(l.filter((x) => marcados[x.chave]), gesto);
    } catch (x) {
      if (gesto) avisar(x.name === 'NotFoundError' ? 'A pasta do Fuelio não foi encontrada. Confira se o Google Drive está aberto no PC.' : x.message);
    } finally { lendo = false; mostrarBotao(); }
  }

  // "novos": veículos recém-marcados, que voltam mesmo se já tinham sido removidos daqui.
  function aplicar(l, gesto, novos = []) {
    let novo = estado; const partes = [], erros = [];
    for (const x of l) {
      try {
        if (!novos.includes(x.chave) && N.lerArquivo(x.texto).nome in estado.removidos) continue;
        const r = A.receber(novo, x.texto, x.em); novo = r.estado;
        if (r.novos || r.sairam) partes.push(`${r.nome}: ${[r.novos && `${r.novos} ${r.novos === 1 ? 'novo' : 'novos'}`, r.sairam && `${r.sairam} ${r.sairam === 1 ? 'alterado ou apagado' : 'alterados ou apagados'} no Fuelio`].filter(Boolean).join(', ')}.`);
      } catch (e) { if (!e.antigo) erros.push(`${x.nome}: ${e.message}`); }
    }
    if (novo !== estado && !mudar(novo)) { avisar('O navegador não conseguiu gravar neste aparelho. Nada foi alterado.'); return; }
    lembrar();
    if (gesto || partes.length || erros.length) avisar([l.length ? `Backup do Fuelio de ${quando(Math.max(...l.map((x) => x.em)))}.` : 'Nenhum veículo escolhido.', l.length && !partes.length && !erros.length ? 'Nada novo desde a última vez.' : '', ...partes, ...erros].filter(Boolean).join(' '));
  }

  async function escolherPasta() {
    try {
      pasta = await F.achar(await window.showDirectoryPicker({ id: 'fuelio', mode: 'read' }));
      await F.lembrar(pasta); guardar('sincronizar', {}); mostrarBotao();
      escolherVeiculos(await F.ler(pasta));
    } catch (x) { if (x.name !== 'AbortError') { jd.close(); avisar(x.message); } }
  }

  function escolherVeiculos(l) {
    achados = l; const marcados = pegar('sincronizar', {});
    jd.innerHTML = `<div class="cabeca"><h2>Veículos do Fuelio</h2><button type="button" class="fechar" data-acao="fechar" aria-label="Fechar">✕</button></div>
      <p class="sub">Marque os que você quer acompanhar no RodaCusto. Desmarcar só interrompe a atualização, não apaga nada.</p>
      <form id="f-pasta" class="escolha">${l.map((x) => {
        const v = N.lerArquivo(x.texto), a = v.abastecimentos, u = a[a.length - 1];
        const sim = x.chave in marcados ? marcados[x.chave] : v.ativo || estado.veiculos.some((y) => y.nome === v.nome);
        return `<label><input type="checkbox" name="${x.chave}"${sim ? ' checked' : ''}><span>${esc(v.nome)}<small>${a.length} abastecimentos, ${v.despesas.length} despesas${u ? ', último em ' + data(u.data) : ''}${v.ativo ? '' : ' · inativo no Fuelio'}</small></span></label>`;
      }).join('')}<div class="acoes"><button type="submit" class="principal">Trazer para o RodaCusto</button></div></form>`;
    if (!jd.open) jd.showModal();
  }
  async function esquecerPasta() {
    await F.esquecer(); pasta = null; guardar('sincronizar', {}); mostrarBotao(); jd.close(); avisar('Pasta do Fuelio desconectada. Os registros continuam aqui.');
  }

  // ---------- lançar ----------
  const ctx = {
    veiculos: () => veiculos, curto,
    gravar(nome, lista, r) {
      const antes = quem;
      if (quem !== 'todos') quem = nome; // mostra o veículo que recebeu o registro
      if (!mudar(A.gravar(estado, nome, lista, r))) { quem = antes; return false; }
      guardar('ultimo', nome); lembrar();
      let extra = '';
      if (lista === 'abastecimentos' && !r.id) {
        const v = veiculos.find((x) => x.nome === nome), t = N.trechos(v).pop();
        if (t && t.valido && v.abastecimentos[v.abastecimentos.length - 1].km === r.km) extra = ` Desde o abastecimento anterior: ${km(t.km)}, ${f1.format(t.kml)} km/l.`;
      }
      avisar((r.id ? 'Alteração salva.' : `Lançado: ${reais2(r.valor)}.`) + extra);
      return true;
    },
    apagar(nome, lista, id) { avisar(mudar(A.apagar(estado, nome, lista, id)) ? 'Registro apagado.' : 'Não foi possível apagar.'); },
  };
  const lancar = (lista) => veiculos.length && window.Lancar.abrir(ctx, { lista, nome: [quem, pegar('ultimo', '')].find((n) => veiculos.some((v) => v.nome === n)), hoje });
  $('#novo').addEventListener('click', () => lancar('abastecimentos'));

  // ---------- dados e backup ----------
  const jd = $('#dados');
  function abrirDados(foco) {
    const b = pegar('backup', 0);
    jd.innerHTML = `<div class="cabeca"><h2>Dados e backup</h2><button type="button" class="fechar" data-acao="fechar" aria-label="Fechar">✕</button></div>
      ${F.suporta() ? `<h3>Backup automático do Fuelio</h3>${pasta ? `<p class="sub">Pasta conectada: ${esc(pasta.name)}. O botão Atualizar busca o que há de novo.</p><div class="acoes"><button type="button" class="principal" data-acao="atualizar">Atualizar</button><button type="button" data-acao="veiculos">Escolher veículos</button><button type="button" data-acao="desconectar">Desconectar</button></div>` : '<p class="sub">Escolha uma vez a pasta <b>Meu Drive › Android › Fuelio › sync</b>. Depois, basta clicar em Atualizar.</p><div class="acoes"><button type="button" class="principal" data-acao="pasta">Escolher pasta</button></div>'}` : ''}
      <h3>Backup do RodaCusto</h3><p class="sub">Os registros ficam só neste aparelho. O backup protege contra perda e leva os dados para outro aparelho. ${b ? 'Último: ' + new Date(b).toLocaleDateString('pt-BR') + '.' : 'Nenhum foi feito ainda.'}</p>
      <div class="acoes"><button type="button" class="principal" data-acao="backup"${estado.veiculos.length ? '' : ' disabled'}>Fazer backup</button><button type="button" data-acao="arquivo">Abrir backup ou Fuelio</button></div>
      <p class="nota">Abrir um backup junta os dados dos dois aparelhos, sem duplicar.</p>
      <h3>Veículos</h3><p class="sub">Desativar tira o veículo das telas e das contas, sem apagar o histórico. Remover apaga os registros.</p><ul class="veiculos">${estado.veiculos.map((v) => { const fora = A.inativo(estado, v.nome); return `<li${fora ? ' class="inativo"' : ''}><span>${esc(v.nome)}<small>${fora ? 'Desativado · ' : ''}${v.abastecimentos.length} abastecimentos, ${v.despesas.length} despesas</small></span><span class="botoes"><button type="button" data-ativar="${esc(v.nome)}" data-sim="${fora ? 1 : ''}" aria-label="${fora ? 'Reativar' : 'Desativar'} ${esc(v.nome)}">${fora ? 'Reativar' : 'Desativar'}</button><button type="button" data-remover="${esc(v.nome)}">Remover</button></span></li>`; }).join('')}</ul>
      <form class="grade" id="f-veiculo"><label class="campo">Novo veículo<input name="nome" autocomplete="off" placeholder="Ex.: Biz 125"></label><label class="campo">Modelo e ano (opcional)<input name="modelo" autocomplete="off"></label><p class="erro inteira" role="alert"></p><div class="acoes inteira"><button type="submit">Cadastrar</button></div></form>`;
    if (!jd.open) jd.showModal();
    if (foco) jd.querySelector('[name=nome]').focus();
  }
  async function fazerBackup() {
    const arq = new File([A.gerarBackup(estado)], `rodacusto-backup-${hoje}.txt`, { type: 'text/plain' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [arq] })) {
      try { await navigator.share({ files: [arq], title: 'Backup do RodaCusto' }); } catch (e) { if (e.name === 'AbortError') return; baixar(arq); }
    } else baixar(arq);
    guardar('backup', Date.now()); jd.close(); lembrar(); avisar('Backup feito. Guarde o arquivo em um lugar seguro, como o Google Drive.');
  }
  function baixar(arq) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(arq); a.download = arq.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  // Lembrete quando há lançamentos feitos aqui e o último backup tem mais de 30 dias.
  function lembrar() {
    const b = pegar('backup', 0), novos = estado.veiculos.flatMap((v) => [...v.abastecimentos, ...v.despesas]).filter((r) => r.alterado > b);
    $('#abrir-dados').classList.toggle('pendente', novos.length > 0 && Math.min(...novos.map((r) => r.alterado)) < Date.now() - 30 * 864e5);
    $('#abrir-dados').title = $('#abrir-dados').matches('.pendente') ? 'Há lançamentos sem backup há mais de 30 dias' : '';
  }
  $('#abrir-dados').addEventListener('click', () => abrirDados());
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.manut) {
      manutencaoTudo = b.dataset.manut === 'tudo';
      const q = $('#manutencao'), classe = q.className, aberto = q.querySelector('details').open;
      q.outerHTML = secSistemas(analisaveis(), intervalo());
      $('#manutencao').className = classe; $('#manutencao details').open = aberto;
      $(`[data-manut=${b.dataset.manut}]`).focus({ preventScroll: true });
    } else if (b.dataset.acao === 'arquivo') $('#arquivo').click();
    else if (b.dataset.acao === 'pasta') escolherPasta();
    else if (b.dataset.acao === 'atualizar') { jd.close(); atualizar(true); }
    else if (b.dataset.acao === 'veiculos') F.ler(pasta).then(escolherVeiculos).catch(() => { jd.close(); avisar('Clique em Atualizar para liberar a leitura da pasta e tente de novo.'); });
    else if (b.dataset.acao === 'desconectar') esquecerPasta();
    else if (b.dataset.acao === 'veiculo') abrirDados(true);
    else if (b.dataset.acao === 'dados') abrirDados();
    else if (b.dataset.acao === 'fechar') jd.close();
    else if (b.dataset.acao === 'backup') fazerBackup();
    else if (b.dataset.ativar) {
      const nome = b.dataset.ativar, topo = jd.scrollTop;
      if (!mudar(A.ativar(estado, nome, !!b.dataset.sim))) return;
      abrirDados(); jd.scrollTop = topo;
      [...jd.querySelectorAll('[data-ativar]')].find((x) => x.dataset.ativar === nome).focus({ preventScroll: true });
    } else if (b.dataset.remover) {
      if (!b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = 'Remover com tudo?'; return; }
      if (mudar(A.removerVeiculo(estado, b.dataset.remover))) abrirDados();
    } else if (b.dataset.editar) {
      const v = veiculos.find((x) => x.nome === b.dataset.v), r = v[b.dataset.lista].find((x) => x.id === b.dataset.editar);
      window.Lancar.abrir(ctx, { lista: b.dataset.lista, nome: v.nome, registro: r, hoje });
    }
  });
  jd.addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target.elements;
    if (e.target.id === 'f-pasta') {
      const antes = pegar('sincronizar', {}), marcados = Object.fromEntries(achados.map((x) => [x.chave, f[x.chave].checked]));
      guardar('sincronizar', marcados); jd.close();
      aplicar(achados.filter((x) => marcados[x.chave]), true, achados.filter((x) => marcados[x.chave] && !antes[x.chave]).map((x) => x.chave)); scrollTo(0, 0);
      return;
    }
    try {
      const nome = f.nome.value.trim(); if (!mudar(A.novoVeiculo(estado, nome, f.modelo.value))) throw new Error('O navegador não conseguiu gravar neste aparelho.');
      quem = nome; pintar(); jd.close(); avisar(`${nome} cadastrado. Agora lance o primeiro abastecimento.`);
    } catch (x) { jd.querySelector('.erro').textContent = x.message; f.nome.focus(); }
  });

  $('#painel').addEventListener('input', (e) => { if (e.target.matches('.busca')) { busca = e.target.value; pintarRegistros(); } });
  $('#painel').addEventListener('change', (e) => {
    const { aj, c } = e.target.dataset; if (!aj) return;
    mudar({ ...estado, ajustes: { ...estado.ajustes, [aj]: { ...estado.ajustes[aj], [c]: Number(e.target.value.replace(/\D/g, '')) || null, em: Date.now() } } });
    const volta = [...document.querySelectorAll('[data-aj]')].find((x) => x.dataset.aj === aj && x.dataset.c === c); if (volta) volta.focus({ preventScroll: true });
  });
  let largura = innerWidth, espera;
  addEventListener('resize', () => { if (innerWidth === largura) return; largura = innerWidth; clearTimeout(espera); espera = setTimeout(() => graficos.forEach((f) => f()), 120); });

  // Outra aba gravou: usa a versão dela, para uma não apagar o trabalho da outra.
  addEventListener('storage', (e) => { if (e.key === 'rodacusto.estado' && e.newValue) { estado = JSON.parse(e.newValue); usar(); pintar(); } });

  carregar(); pintar(); lembrar();
  if (F.suporta()) F.lembrada().then((p) => { if (p) { pasta = p; mostrarBotao(); atualizar(false); } });
  const pedido = new URLSearchParams(location.search).get('lancar');
  if (pedido) { history.replaceState(null, '', location.pathname); lancar(pedido === 'despesas' ? 'despesas' : 'abastecimentos'); }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
