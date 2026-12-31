/* RodaCusto: leitura dos arquivos do Fuelio e todos os cálculos.
   Funciona no navegador (window.Nucleo) e no Node (require). Sem dependências. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Nucleo = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- utilidades ----------
  const numero = (s) => Number(String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
  const soma = (lista, f) => lista.reduce((t, x) => t + f(x), 0);
  const mediana = (lista) => {
    if (!lista.length) return null;
    const o = [...lista].sort((a, b) => a - b), m = o.length >> 1;
    return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
  };
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const dia = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / 864e5);
  const iso = (d) => new Date(d * 864e5).toISOString().slice(0, 10);
  const maisMeses = (data, n) => {
    const [a, m, d] = data.split('-').map(Number);
    const ultimo = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
    return new Date(Date.UTC(a, m - 1 + n, Math.min(d, ultimo))).toISOString().slice(0, 10);
  };

  // ---------- combustível ----------
  // O relatório .txt não informa o combustível; ele é deduzido pelo preço do litro.
  // As faixas seguem os backups do Fuelio: a gasolina ficou mais barata em 2020 e entre
  // julho de 2022 e junho de 2023.
  function deduzirCombustivel(data, preco) {
    const corte = data < '2021-01-01' ? 3.4 : data >= '2022-07-01' && data < '2023-07-01' ? 4.5 : 5.2;
    return preco < corte ? 'etanol' : 'gasolina';
  }

  // ---------- leitura do relatório .txt ----------
  function lerRelatorio(texto) {
    const linhas = texto.replace(/^\uFEFF/, '').split(/\r?\n/);
    if (!/^Fuelio Relat/.test(linhas[0])) throw new Error('Este arquivo não é um relatório do Fuelio.');
    const inicio = linhas.findIndex((l) => l.trim() === 'Por ano');
    if (inicio < 0) throw new Error('O relatório não tem a seção "Por ano". Gere-o de novo com o agrupamento por ano.');

    const cab = linhas.slice(0, inicio);
    const depois = (rotulo) => { const i = cab.findIndex((l) => l.trim() === rotulo); return i < 0 ? '' : cab[i + 1]; };
    const achar = (re) => { const l = cab.find((x) => re.test(x)); return l ? l.match(re)[1] : null; };
    const v = {
      nome: linhas[2].trim(),
      modelo: (linhas[4] || '').trim().replace(/\s+/g, ' '),
      abastecimentos: [], despesas: [],
      // Totais que o próprio Fuelio calculou, usados para conferir a leitura.
      fuelio: {
        abastecimentos: numero(achar(/^Combustível: (\d+)$/) || 0),
        despesas: numero(achar(/^Outras despesas: (\d+)$/) || 0),
        total: numero(depois('Despesa total')),
        litros: numero(depois('Combustível total')),
        kml: numero(depois('Consumo de combustível')),
        custoKm: numero(depois('Custo médio por quilômetro')),
      },
    };

    let tipo = null, bloco = [];
    const fechar = () => {
      if (bloco.length) (tipo === 'comb' ? lerAbastecimento : lerDespesa)(bloco, v);
      bloco = [];
    };
    for (const l of linhas.slice(inicio + 1)) {
      if (/^ - /.test(l)) { bloco.push(l.slice(3).trim()); continue; }
      fechar();
      if (/^Combustível: /.test(l)) tipo = 'comb';
      else if (/^Outras despesas: /.test(l)) tipo = 'desp';
    }
    fechar();
    return ordenar(v);
  }

  const dataIso = (s) => s.split('-').reverse().join('-');

  function lerAbastecimento(b, v) {
    const [data, km, valor, preco, litros, ...resto] = b;
    const a = { data: dataIso(data), km: numero(km), valor: numero(valor), preco: numero(preco), litros: numero(litros), valido: false, cidade: '', posto: '', obs: '' };
    if (resto.length && /^[\d.,]+ km\/l$/.test(resto[0])) { a.valido = true; resto.shift(); }
    const local = resto[0] && resto[0].match(/^(.+?) - (.+)$/);
    if (local) { a.cidade = local[1]; a.posto = local[2] === 'Sem nome' ? '' : local[2]; resto.shift(); }
    a.obs = resto.join(' ');
    a.combustivel = deduzirCombustivel(a.data, a.preco);
    v.abastecimentos.push(a);
  }

  function lerDespesa(b, v) {
    const [categoria, data, ...resto] = b;
    const titulo = /^R\$\s/.test(resto[0]) ? '' : resto.shift();
    const d = { data: dataIso(data), categoria, titulo, valor: numero(resto.shift()), km: null, obs: '' };
    if (resto.length && /^[\d.]+ km$/.test(resto[0])) d.km = numero(resto.shift());
    d.obs = resto.join(' ');
    v.despesas.push(d);
  }

  // ---------- leitura do CSV (exportação/backup do Fuelio) ----------
  function linhasCsv(texto) {
    const saida = []; let campo = '', linha = [], aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === ',') { linha.push(campo); campo = ''; }
      else if (c === '\n') { linha.push(campo); saida.push(linha); linha = []; campo = ''; }
      else if (c !== '\r') campo += c;
    }
    if (campo || linha.length) { linha.push(campo); saida.push(linha); }
    return saida;
  }

  function lerCsv(texto) {
    const secoes = {}; let atual = null;
    for (const l of linhasCsv(texto.replace(/^\uFEFF/, ''))) {
      if (/^## /.test(l[0])) { atual = secoes[l[0].slice(3)] = { cab: null, linhas: [] }; continue; }
      if (!atual || (l.length === 1 && !l[0])) continue;
      if (!atual.cab) atual.cab = l.map((c) => c.replace(/ \(.*\)$/, ''));
      else atual.linhas.push(Object.fromEntries(atual.cab.map((c, i) => [c, l[i] || ''])));
    }
    if (!secoes.Vehicle || !secoes.Log) throw new Error('Este CSV não é uma exportação do Fuelio.');
    const ve = secoes.Vehicle.linhas[0];
    const cats = Object.fromEntries(((secoes.CostCategories || {}).linhas || []).map((c) => [c.CostTypeID, c.Name]));
    const v = { nome: ve.Name.trim(), modelo: [ve.Make, ve.Model, ve.Year].map((s) => s.trim()).filter(Boolean).join(' '), ativo: ve.Active !== '0', abastecimentos: [], despesas: [], fuelio: null };
    const soGasolina = /^1\d\d$/.test(ve.Tank1Type);
    for (const r of secoes.Log.linhas) {
      const data = r.Data.slice(0, 10), litros = Number(r.Fuel), valor = Number(r.Price);
      const preco = Number(r.VolumePrice) || valor / litros;
      const t = Number(r.FuelType), pelopreco = deduzirCombustivel(data, preco), lugar = (r.City || '').trim(), local = lugar.match(/^(.+?) - (.+)$/);
      const cidade = local ? local[1].trim() : lugar.replace(/ -$/, '');
      v.abastecimentos.push({
        data, km: Number(r.Odo), valor, preco, litros, perdido: r.Missed === '1', cidade: cidade === 'Sem nome' ? '' : cidade, posto: local && local[2].trim() !== 'Sem nome' ? local[2].trim() : '', obs: (r.Notes || '').trim(),
        // O Fuelio sugere gasolina; com preço de etanol em carro flex, vale o preço.
        combustivel: soGasolina ? 'gasolina' : t >= 300 && t < 400 ? 'etanol' : pelopreco,
      });
    }
    for (const r of (secoes.Costs || { linhas: [] }).linhas) {
      if (r.isTemplate === '1' || (r.isIncome === '1' && Number(r.Cost))) continue;
      v.despesas.push({ data: r.Date.slice(0, 10), categoria: cats[r.CostTypeID] || 'Outros', titulo: r.CostTitle.trim(), valor: Number(r.Cost), km: Number(r.Odo) || null, obs: (r.Notes || '').trim() });
    }
    ordenar(v);
    // No CSV, "Missed" indica que faltou registrar algo antes daquele abastecimento.
    v.abastecimentos.forEach((a, i, l) => { a.valido = i + 1 < l.length && !l[i + 1].perdido; });
    v.abastecimentos.forEach((a) => delete a.perdido);
    return v;
  }

  function lerArquivo(texto) {
    return /^\uFEFF?"?## Vehicle/.test(texto) ? lerCsv(texto) : lerRelatorio(texto);
  }

  function ordenar(v) {
    v.abastecimentos.sort((a, b) => a.data.localeCompare(b.data) || a.km - b.km);
    v.despesas.sort((a, b) => a.data.localeCompare(b.data));
    return v;
  }

  // Reordena e recalcula quais trechos estão completos, a partir de "perdido".
  function recalcular(v) {
    const s = { ...v, abastecimentos: v.abastecimentos.map((a) => ({ ...a })), despesas: [...v.despesas] };
    ordenar(s);
    s.abastecimentos.forEach((a, i, l) => { a.valido = i + 1 < l.length && !l[i + 1].perdido; });
    return s;
  }

  // ---------- classificação das despesas ----------
  const GRUPOS = { combustivel: 'Combustível', manutencao: 'Manutenção', fixos: 'Impostos, seguro e multas' };
  const grupoDespesa = (d) => (/licenc|ipva|seguro|multa|imposto/.test(semAcento(d.categoria)) ? 'fixos' : 'manutencao');

  const SISTEMAS = [
    ['Suspensão e direção', /amortec|bandeja|pivo|coxi[mn]|bucha|bieleta|caixa de direcao|cx direcao|terminal|axial|homocinetica|cambagem|gabarit|alinhamento|balanceamento/],
    ['Freios', /freio|disco|pastilha/],
    ['Pneus e rodas', /pneu|roda|valvula bico/],
    ['Óleo e filtros', /oleo|filtro/],
    ['Elétrica e bateria', /bateria|partida|air ?bag/],
  ];
  const sistemaDespesa = (d) => (SISTEMAS.find(([, re]) => re.test(semAcento(d.titulo))) || ['Outros'])[0];

  // ---------- trechos entre abastecimentos ----------
  // Cada trecho vai de um abastecimento até o próximo, como o Fuelio calcula.
  function trechos(v) {
    const l = v.abastecimentos;
    const t = [];
    for (let i = 0; i + 1 < l.length; i++) {
      const km = l[i + 1].km - l[i].km;
      t.push({ data: l[i].data, km, litros: l[i].litros, valor: l[i].valor, combustivel: l[i].combustivel, puro: i > 0 && l[i - 1].combustivel === l[i].combustivel, kml: km / l[i].litros, marcado: l[i].valido && km > 0 });
    }
    // Valores muito fora do normal do veículo também indicam abastecimento não registrado.
    const med = mediana(t.filter((x) => x.marcado).map((x) => x.kml));
    t.forEach((x) => { x.valido = x.marcado && x.kml <= med * 2.2 && x.kml >= med * 0.35; });
    return t;
  }

  // Odômetro estimado em qualquer data (interpolação entre abastecimentos).
  function odometro(v, data) {
    const l = v.abastecimentos, d = dia(data);
    if (!l.length) return 0;
    if (d <= dia(l[0].data)) return l[0].km;
    for (let i = 1; i < l.length; i++) {
      const b = dia(l[i].data);
      if (d <= b) {
        const a = dia(l[i - 1].data);
        return b === a ? l[i].km : l[i - 1].km + (l[i].km - l[i - 1].km) * (d - a) / (b - a);
      }
    }
    return l[l.length - 1].km;
  }

  const agregado = (t) => {
    const km = soma(t, (x) => x.km);
    if (!km) return { n: 0, km: 0, kml: 0, porKm: 0 };
    return { n: t.length, km, kml: km / soma(t, (x) => x.litros), porKm: soma(t, (x) => x.valor) / km };
  };

  // ---------- ritmo de abastecimento ----------
  // Paradas do mesmo dia contam como uma. O intervalo vai de uma parada até a próxima e só
  // entra nas médias se nenhum abastecimento ficou sem lançar nele.
  function intervalos(v) {
    const l = [];
    for (const a of v.abastecimentos) {
      const u = l[l.length - 1];
      if (u && u.data === a.data) { u.litros += a.litros; u.valor += a.valor; u.kmFim = a.km; u.completo = u.completo && a.valido; } else l.push({ data: a.data, km0: a.km, kmFim: a.km, litros: a.litros, valor: a.valor, preco: a.preco, combustivel: a.combustivel, completo: a.valido });
    }
    const med = mediana(trechos(v).filter((x) => x.valido).map((x) => x.kml));
    return l.slice(0, -1).map((a, i) => {
      const b = l[i + 1], km = b.km0 - a.km0, kml = km / a.litros;
      return { data: a.data, ate: b.data, valor: a.valor, litros: a.litros, preco: a.preco, combustivel: a.combustivel, km, kml, dias: dia(b.data) - dia(a.data), completo: a.completo && km > 0 && med !== null && kml <= med * 2.2 && kml >= med * 0.35 };
    });
  }

  function ritmo(v, ini, fim, hoje) {
    const todos = intervalos(v), l = todos.filter((x) => x.ate >= ini && x.ate <= fim), bons = l.filter((x) => x.completo);
    const paradas = {}; for (const a of v.abastecimentos) if (a.data >= ini && a.data <= fim) paradas[a.data] = (paradas[a.data] || 0) + a.valor;
    const valores = Object.values(paradas), n = valores.length;
    if (!n) return null;
    const faixa = (c) => (bons.length ? { media: soma(bons, (x) => x[c]) / bons.length, min: Math.min(...bons.map((x) => x[c])), max: Math.max(...bons.map((x) => x[c])) } : null);
    // Valor habitual: o que mais se repete; sem um claro, a mediana.
    const vezes = {}; for (const x of valores) vezes[Math.round(x)] = (vezes[Math.round(x)] || 0) + 1;
    const [comum, q] = Object.entries(vezes).sort((a, b) => b[1] - a[1])[0], repete = q > 1 && q / n >= 0.3;
    const semana = Array(7).fill(0); for (const d of Object.keys(paradas)) semana[(dia(d) + 4) % 7]++;
    const pico = Math.max(...semana), ultimo = v.abastecimentos[v.abastecimentos.length - 1];
    const r = { n, lista: l, usados: bons.length, fora: l.length - bons.length, dias: faixa('dias'), km: faixa('km'), kml: bons.length ? soma(bons, (x) => x.km) / soma(bons, (x) => x.litros) : null,
      habitual: repete ? Number(comum) : Math.round(mediana(valores)), habitualVezes: repete ? q : 0, diaSemana: n >= 8 && semana.filter((x) => x === pico).length === 1 ? { dia: semana.indexOf(pico), vezes: pico } : null,
      ultimo: { data: ultimo.data, valor: soma(v.abastecimentos.filter((a) => a.data === ultimo.data), (a) => a.valor), ha: dia(hoje) - dia(ultimo.data) }, anterior: todos[todos.length - 1] || null };
    // Quanto rende hoje: preço e consumo recentes do último combustível usado.
    const mesmos = todos.filter((x) => x.completo && x.combustivel === ultimo.combustivel).slice(-10), porDia = kmPorDia(v);
    if (mesmos.length >= 3 && porDia > 0) {
      const preco = mediana(v.abastecimentos.filter((a) => a.combustivel === ultimo.combustivel).slice(-3).map((a) => a.preco));
      r.rende = { preco, kml: soma(mesmos, (x) => x.km) / soma(mesmos, (x) => x.litros), porDia, combustivel: ultimo.combustivel };
      const litros = soma(v.abastecimentos.filter((a) => a.data === ultimo.data), (a) => a.litros);
      r.proximo = iso(dia(ultimo.data) + Math.max(1, Math.round((litros * r.rende.kml) / porDia)));
    }
    return r;
  }

  // ---------- resumo de um veículo em um período ----------
  function resumo(v, ini, fim) {
    const no = (x) => x.data >= ini && x.data <= fim;
    const ab = v.abastecimentos.filter(no), de = v.despesas.filter(no);
    const todos = trechos(v), doPeriodo = todos.filter(no), bons = doPeriodo.filter((t) => t.valido);
    const km = odometro(v, fim) - odometro(v, iso(dia(ini) - 1));
    const local = agregado(bons);
    const pouco = local.n < 5;
    const base = pouco ? agregado(todos.filter((t) => t.valido)) : local;
    const combustivel = soma(ab, (a) => a.valor);
    if (!base.n && km) base.porKm = combustivel / km; // nenhum trecho completo ainda
    const manutencao = soma(de.filter((d) => grupoDespesa(d) === 'manutencao'), (d) => d.valor);
    const fixos = soma(de.filter((d) => grupoDespesa(d) === 'fixos'), (d) => d.valor);
    const kmTrechos = soma(doPeriodo, (t) => t.km), kmSem = soma(doPeriodo.filter((t) => !t.valido), (t) => t.km);
    const combustivelEstimado = base.porKm * km || 0;
    return {
      veiculo: v, km, combustivel, manutencao, fixos, gasto: combustivel + manutencao + fixos,
      litros: soma(ab, (a) => a.litros), nAbast: ab.length, nDesp: de.length,
      kml: base.kml, combustivelKm: base.porKm, usaHistorico: pouco,
      manutencaoKm: km ? manutencao / km : 0, fixosKm: km ? fixos / km : 0,
      custoKm: km ? base.porKm + (manutencao + fixos) / km : null,
      combustivelEstimado, custoEstimado: combustivelEstimado + manutencao + fixos,
      kmSem, parteSem: kmTrechos ? kmSem / kmTrechos : 0,
    };
  }

  function somarResumos(l) {
    const s = (k) => soma(l, (r) => r[k]);
    const km = s('km');
    return { km, gasto: s('gasto'), combustivel: s('combustivel'), manutencao: s('manutencao'), fixos: s('fixos'), custoEstimado: s('custoEstimado'), custoKm: km ? s('custoEstimado') / km : null };
  }

  // ---------- séries ----------
  function serieGastos(vs, ini, fim) {
    const primeiro = vs.flatMap((v) => [v.abastecimentos[0], v.despesas[0]]).filter(Boolean).map((x) => x.data).sort()[0];
    if (ini < primeiro) ini = primeiro;
    const meses = (Number(fim.slice(0, 4)) - Number(ini.slice(0, 4))) * 12 + Number(fim.slice(5, 7)) - Number(ini.slice(5, 7)) + 1;
    const corte = meses > 24 ? 4 : 7, mapa = new Map();
    for (let i = 0; i < meses; i++) mapa.set(maisMeses(ini.slice(0, 7) + '-01', i).slice(0, corte), { combustivel: 0, manutencao: 0, fixos: 0 });
    for (const v of vs) {
      for (const a of v.abastecimentos) if (a.data >= ini && a.data <= fim) mapa.get(a.data.slice(0, corte)).combustivel += a.valor;
      for (const d of v.despesas) if (d.data >= ini && d.data <= fim) mapa.get(d.data.slice(0, corte))[grupoDespesa(d)] += d.valor;
    }
    return { anual: corte === 4, pontos: [...mapa].map(([chave, x]) => ({ chave, ...x })) };
  }

  // Quantos meses o período cobre, contando a partir do primeiro registro.
  function serieGastosMeses(vs, ini, fim) {
    const datas = vs.flatMap((v) => [...v.abastecimentos, ...v.despesas]).map((x) => x.data).sort();
    if (ini < datas[0]) ini = datas[0];
    return (Number(fim.slice(0, 4)) - Number(ini.slice(0, 4))) * 12 + Number(fim.slice(5, 7)) - Number(ini.slice(5, 7)) + 1;
  }

  // Média móvel de 5 trechos: quase nunca se enche o tanque, então um trecho isolado engana.
  function serieConsumo(v, ini, fim, janela = 5) {
    const t = trechos(v).filter((x) => x.valido), saida = [];
    for (let i = janela - 1; i < t.length; i++) {
      if (t[i].data < ini || t[i].data > fim) continue;
      const j = t.slice(i - janela + 1, i + 1);
      saida.push({ data: t[i].data, kml: agregado(j).kml, etanol: j.filter((x) => x.combustivel === 'etanol').length });
    }
    return saida;
  }

  // ---------- etanol x gasolina ----------
  function flex(v) {
    const t = trechos(v).filter((x) => x.valido && x.puro);
    const lado = (c) => {
      const l = t.filter((x) => x.combustivel === c), u = v.abastecimentos.filter((a) => a.combustivel === c).pop();
      return { n: l.length, kml: mediana(l.map((x) => x.kml)), ultimo: u || null };
    };
    const etanol = lado('etanol'), gasolina = lado('gasolina');
    if (etanol.n < 8 || gasolina.n < 8) return null;
    return { etanol, gasolina, razao: etanol.kml / gasolina.kml };
  }

  // ---------- postos ----------
  function postos(vs, ini, fim) {
    const todos = vs.flatMap((v) => v.abastecimentos).filter((a) => a.preco < 9); // fora gasolina premium
    const mapa = new Map();
    for (const a of todos) {
      if (a.data < ini || a.data > fim) continue;
      const vizinhos = todos.filter((b) => b.combustivel === a.combustivel && Math.abs(dia(b.data) - dia(a.data)) <= 45);
      // Sem nome: tudo em uma linha só, com posto vazio, contando as cidades.
      const chave = a.posto ? a.posto + '|' + a.cidade : '';
      if (!mapa.has(chave)) mapa.set(chave, { posto: a.posto, cidade: a.posto ? a.cidade : '', cidades: {}, n: 0, dif: 0, gasto: 0 });
      const p = mapa.get(chave);
      p.cidades[a.cidade] = (p.cidades[a.cidade] || 0) + 1;
      p.n++; p.gasto += a.valor; p.dif += a.preco / (soma(vizinhos, (b) => b.preco) / vizinhos.length) - 1;
      p.ultimo = !p.ultimo || a.data > p.ultimo.data ? a : p.ultimo;
    }
    return [...mapa.values()].map((p) => ({ ...p, dif: p.dif / p.n })).sort((a, b) => a.dif - b.dif);
  }

  // ---------- manutenção ----------
  const ITENS = [
    { id: 'oleo', nome: 'Óleo do motor', re: /oleo/, km: 10000, meses: 12 },
    { id: 'filtroar', nome: 'Filtro de ar', re: /filtros? (de )?ar( motor|,|$)/, km: 20000, meses: 24 },
    { id: 'pastilha', nome: 'Pastilhas de freio', re: /pastilha/, km: 40000, meses: 48 },
    { id: 'fluido', nome: 'Fluido de freio', re: /fluido de freio/, km: 40000, meses: 24 },
    { id: 'pneu', nome: 'Pneus (última troca)', re: /(^|\b)pneus?\b/, nao: /furo/, km: 45000, meses: 60 },
    { id: 'bateria', nome: 'Bateria', re: /bateria/, km: null, meses: 36 },
    { id: 'alinha', nome: 'Alinhamento', re: /alinhamento/, km: 10000, meses: 12 },
  ];

  function kmPorDia(v) {
    const fim = v.abastecimentos[v.abastecimentos.length - 1].data, ini = iso(dia(fim) - 180);
    const comeco = v.abastecimentos[0].data > ini ? v.abastecimentos[0].data : ini;
    return (odometro(v, fim) - odometro(v, comeco)) / Math.max(1, dia(fim) - dia(comeco));
  }

  function manutencoes(v, hoje, ajustes = {}) {
    const ritmo = kmPorDia(v), ultimo = v.abastecimentos[v.abastecimentos.length - 1];
    const kmHoje = ultimo.km + Math.max(0, dia(hoje) - dia(ultimo.data)) * ritmo;
    const lista = [];
    for (const it of ITENS) {
      const feitas = v.despesas.filter((d) => it.re.test(semAcento(d.titulo)) && !(it.nao && it.nao.test(semAcento(d.titulo))));
      if (!feitas.length) continue;
      const u = feitas[feitas.length - 1];
      const aj = ajustes[v.nome + '|' + it.id] || {};
      const km = aj.km !== undefined ? aj.km : it.km, meses = aj.meses !== undefined ? aj.meses : it.meses;
      const kmFeito = u.km || odometro(v, u.data);
      const faltaKm = km ? kmFeito + km - kmHoje : null;
      const dias = [];
      if (km) dias.push(ritmo > 0 ? faltaKm / ritmo : Infinity);
      if (meses) dias.push(dia(maisMeses(u.data, meses)) - dia(hoje));
      const falta = dias.length ? Math.min(...dias) : Infinity;
      const usoKm = km ? 1 - faltaKm / km : 0, usoTempo = meses ? (dia(hoje) - dia(u.data)) / (meses * 30.44) : 0;
      lista.push({ id: it.id, nome: it.nome, ultima: u, kmFeito, km, meses, faltaKm, prevista: isFinite(falta) ? iso(dia(hoje) + Math.round(falta)) : null, uso: Math.max(usoKm, usoTempo), estado: falta < 0 ? 'vencida' : falta < 45 ? 'proxima' : 'ok' });
    }
    return lista.sort((a, b) => b.uso - a.uso);
  }

  function porSistema(vs, ini, fim) {
    const m = {};
    for (const v of vs) for (const d of v.despesas) if (d.data >= ini && d.data <= fim && grupoDespesa(d) === 'manutencao' && d.valor) m[sistemaDespesa(d)] = (m[sistemaDespesa(d)] || 0) + d.valor;
    return Object.entries(m).map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
  }

  // Gasto típico de um mês: km recentes x custo de combustível + média das outras despesas do último ano.
  function previsaoMes(v) {
    const fim = v.abastecimentos[v.abastecimentos.length - 1].data, ini = iso(dia(maisMeses(fim, -12)) + 1);
    const r = resumo(v, ini, fim);
    const inicio = v.abastecimentos[0].data > ini ? v.abastecimentos[0].data : ini;
    const meses = Math.max(1, (dia(fim) - dia(inicio) + 1) / 30.44);
    return kmPorDia(v) * 30.44 * r.combustivelKm + (r.manutencao + r.fixos) / Math.min(12, Math.max(meses, r.fixos ? 12 : 1));
  }

  // Consumo recente comparado ao histórico do próprio veículo, com o mesmo combustível.
  function saudeConsumo(v) {
    const t = trechos(v).filter((x) => x.valido);
    if (t.length < 16) return null;
    const rec = t.slice(-6), esperado = (c) => mediana(t.slice(0, -6).filter((x) => x.combustivel === c).map((x) => x.kml));
    const litrosEsperados = soma(rec, (x) => x.km / (esperado(x.combustivel) || x.kml));
    return { variacao: soma(rec, (x) => x.litros) ? litrosEsperados / soma(rec, (x) => x.litros) - 1 : 0, desde: rec[0].data, kml: agregado(rec).kml };
  }

  // Despesas com odômetro incompatível com a data: provável erro de digitação.
  function conferir(v) {
    return v.despesas.filter((d) => d.km && Math.abs(d.km - odometro(v, d.data)) > 700 && d.data >= v.abastecimentos[0].data)
      .map((d) => ({ ...d, esperado: Math.round(odometro(v, d.data)) }));
  }

  // Anos completos de uso sem nenhum imposto, licenciamento ou seguro lançado.
  function anosSemImpostos(v, hoje) {
    const com = new Set(v.despesas.filter((d) => grupoDespesa(d) === 'fixos').map((d) => d.data.slice(0, 4))), saida = [];
    for (let a = Number(v.abastecimentos[0].data.slice(0, 4)) + 1; a < Number(hoje.slice(0, 4)); a++) if (!com.has(String(a))) saida.push(a);
    return saida;
  }

  return { GRUPOS, ritmo, serieGastosMeses, anosSemImpostos, lerArquivo, recalcular, deduzirCombustivel, trechos, odometro, resumo, somarResumos, serieGastos, serieConsumo, flex, postos, manutencoes, porSistema, previsaoMes, saudeConsumo, conferir, kmPorDia, grupoDespesa, sistemaDespesa, semAcento, soma, dia, iso, maisMeses };
});
