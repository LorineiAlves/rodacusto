/* RodaCusto: guarda, junta e faz backup dos registros. Sem acesso à tela.
   Cada registro tem um id e a hora da última alteração (0 = veio do Fuelio e nunca foi mexido).
   Ao juntar duas cópias, vale a alteração mais recente de cada registro. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./nucleo.js'));
  else raiz.Armazem = fabrica(raiz.Nucleo);
})(typeof self !== 'undefined' ? self : this, function (N) {
  'use strict';
  const LISTAS = ['abastecimentos', 'despesas'];
  const vazio = () => ({ app: 'rodacusto', versao: 1, veiculos: [], removidos: {}, ajustes: {} });
  const chave = (lista, r) => [lista[0], r.data, r.km || '', r.valor, r.titulo || ''].join('|');

  // Dá id aos registros vindos do Fuelio e padroniza o campo "perdido"
  // (faltou lançar algum abastecimento antes deste).
  function normalizar(v) {
    const s = { nome: v.nome, modelo: v.modelo || '', apagados: { ...(v.apagados || {}) } };
    for (const lista of LISTAS) {
      const vistos = {};
      s[lista] = (v[lista] || []).map((r, i, l) => {
        const c = chave(lista, r); vistos[c] = (vistos[c] || 0) + 1;
        const n = { ...r, id: r.id || c + (vistos[c] > 1 ? '#' + vistos[c] : ''), alterado: r.alterado || 0 };
        if (lista === 'abastecimentos' && n.perdido === undefined) n.perdido = i > 0 && !l[i - 1].valido;
        return n;
      });
    }
    return N.recalcular(s);
  }

  const doFuelio = (v) => LISTAS.flatMap((l) => v[l]).filter((r) => !r.alterado).map((r) => r.data).sort();

  const palavras = (s) => N.semAcento(s).split(/[^a-z0-9]+/).filter((p) => p.length > 3);
  function mesmo(lista, a, b) {
    if (a.data !== b.data) return false;
    if (lista === 'abastecimentos') return a.km === b.km || (a.valor === b.valor && Math.abs(a.km - b.km) <= 50);
    if (a.valor !== b.valor) return false;
    const pb = palavras(b.titulo);
    return N.semAcento(a.titulo) === N.semAcento(b.titulo) || palavras(a.titulo).some((p) => pb.includes(p));
  }

  // Coloca um relatório do Fuelio por cima do que já existe, sem tocar no que foi lançado,
  // editado ou apagado aqui.
  function comFuelio(atual, bruto, em) {
    const novo = normalizar(bruto);
    if (em) novo.sinc = em;
    if (!atual) return novo;
    const dn = doFuelio(novo), da = doFuelio(atual);
    // Relatório que termina antes do que já temos: só entra o que é anterior ao nosso primeiro
    // registro. Dentro do período já coberto, vale o relatório mais novo.
    // Backup automático ("em" = hora em que foi gerado): o mais recente traz tudo e manda.
    const recente = em > 0 && atual.sinc > 0 && em > atual.sinc;
    if (atual.sinc && !recente) {
      // Depois de sincronizar, outro arquivo só acrescenta o que é mais novo.
      const depois = (l) => l.filter((r) => r.data > da[da.length - 1]);
      if (em || !LISTAS.some((l) => depois(novo[l]).length)) { const e = new Error('Nada novo: os dados já vêm de um backup igual ou mais recente do Fuelio.'); e.antigo = true; throw e; }
      return comFuelio({ ...atual, sinc: 0 }, { ...bruto, abastecimentos: depois(novo.abastecimentos), despesas: depois(novo.despesas) });
    }
    const antigo = !recente && da.length > 0 && dn[dn.length - 1] < da[da.length - 1];
    if (antigo && !(dn[0] < da[0])) {
      const e = new Error(`Nada novo: este período já está coberto pelos dados atuais, que vão até ${da[da.length - 1].split('-').reverse().join('/')}.`);
      e.antigo = true; throw e;
    }
    const s = { ...atual, modelo: novo.modelo || atual.modelo, ...(em ? { sinc: em } : {}) };
    for (const lista of LISTAS) {
      const antes = new Map(atual[lista].map((r) => [r.id, r]));
      const fica = atual[lista].filter((r) => antigo || r.alterado || (!recente && r.data < dn[0]));
      const ids = new Set(fica.map((r) => r.id));
      const meus = fica.filter((r) => r.alterado);
      // O mesmo registro lançado aqui e no Fuelio conta uma vez; cada um daqui absorve no máximo um.
      const igual = (r) => { const i = meus.findIndex((m) => mesmo(lista, m, r)); if (i >= 0) meus.splice(i, 1); return i >= 0; };
      const entra = novo[lista].filter((r) => !(antigo && r.data >= da[0]) && !ids.has(r.id) && !(r.id in atual.apagados) && !igual(r));
      if (entra[0] && antes.has(entra[0].id) && 'perdido' in entra[0]) entra[0].perdido = antes.get(entra[0].id).perdido;
      s[lista] = [...fica, ...entra];
    }
    return N.recalcular(s);
  }

  function juntarVeiculo(a, b) {
    const apagados = { ...a.apagados };
    for (const [id, t] of Object.entries(b.apagados)) apagados[id] = Math.max(apagados[id] || 0, t);
    const s = { nome: a.nome, modelo: a.modelo || b.modelo, apagados };
    if (a.criado || b.criado) s.criado = Math.max(a.criado || 0, b.criado || 0);
    for (const lista of LISTAS) {
      const m = new Map(a[lista].map((r) => [r.id, r]));
      for (const r of b[lista]) if (!m.has(r.id) || r.alterado > m.get(r.id).alterado) m.set(r.id, { ...r });
      s[lista] = [...m.values()].filter((r) => !(r.id in apagados) || r.alterado > apagados[r.id]);
    }
    return N.recalcular(s);
  }

  function juntar(a, b) {
    const s = vazio(), nomes = [...new Set([...a.veiculos, ...b.veiculos].map((v) => v.nome))];
    for (const [n, t] of [...Object.entries(a.removidos), ...Object.entries(b.removidos)]) s.removidos[n] = Math.max(s.removidos[n] || 0, t);
    for (const n of nomes) {
      const [va, vb] = [a, b].map((e) => e.veiculos.find((v) => v.nome === n));
      const v = va && vb ? juntarVeiculo(va, vb) : va || vb;
      const mexido = Math.max(0, v.criado || 0, ...LISTAS.flatMap((l) => v[l]).map((r) => r.alterado));
      if (!(n in s.removidos) || mexido > s.removidos[n]) s.veiculos.push(v);
    }
    for (const [k, x] of [...Object.entries(a.ajustes), ...Object.entries(b.ajustes)]) if (!s.ajustes[k] || (x.em || 0) > (s.ajustes[k].em || 0)) s.ajustes[k] = x;
    return s;
  }

  // ---------- backup ----------
  const gerarBackup = (e) => JSON.stringify({ ...e, app: 'rodacusto', versao: 1 });

  function lerBackup(texto) {
    let e; try { e = JSON.parse(texto); } catch (x) { throw new Error('O arquivo de backup está danificado.'); }
    if (e.app !== 'rodacusto' || !Array.isArray(e.veiculos)) throw new Error('Este arquivo não é um backup do RodaCusto.');
    if (e.versao > 1) throw new Error('Este backup é de uma versão mais nova do RodaCusto. Atualize o app e tente de novo.');
    const num = (n) => typeof n === 'number' && isFinite(n), dataOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d));
    for (const v of e.veiculos) {
      const bom = typeof v.nome === 'string' && LISTAS.every((l) => Array.isArray(v[l]))
        && v.abastecimentos.every((r) => dataOk(r.data) && [r.km, r.valor, r.preco, r.litros].every(num) && r.litros > 0)
        && v.despesas.every((r) => dataOk(r.data) && num(r.valor) && (r.km === null || num(r.km)));
      if (!bom) throw new Error('O backup tem registros inválidos. Nada foi alterado.');
    }
    return { ...vazio(), removidos: e.removidos || {}, ajustes: e.ajustes || {}, veiculos: e.veiculos.map((v) => ({ ...normalizar(v), ...(v.criado ? { criado: v.criado } : {}) })) };
  }

  // Recebe qualquer arquivo aceito e devolve o novo estado e uma frase do que aconteceu.
  function receber(estado, texto, em) {
    if (/^\uFEFF?\s*\{/.test(texto)) {
      const b = lerBackup(texto.replace(/^\uFEFF/, '')), conta = (e) => N.soma(e.veiculos, (v) => v.abastecimentos.length + v.despesas.length);
      const novo = juntar(estado, b), dif = conta(novo) - conta(estado);
      return { estado: novo, texto: `Backup juntado: ${conta(novo)} registros no total${dif > 0 ? `, ${dif} novos neste aparelho` : ''}.` };
    }
    const v = N.lerArquivo(texto);
    // Veículo renomeado no Fuelio: reconhece pelos abastecimentos iguais, para não criar outro.
    if (!estado.veiculos.some((x) => x.nome === v.nome)) {
      const chaves = new Set(v.abastecimentos.map((r) => chave('abastecimentos', r)));
      const dono = estado.veiculos.find((x) => x.abastecimentos.filter((r) => chaves.has(r.id)).length >= Math.max(3, Math.min(x.abastecimentos.length, chaves.size) / 2));
      if (dono) v.nome = dono.nome;
    }
    if (!v.abastecimentos.length && !v.despesas.length) throw new Error('O arquivo não tem registros.');
    const removidos = { ...estado.removidos }; delete removidos[v.nome];
    const novo = { ...estado, removidos, veiculos: trocar(estado.veiculos, { ...comFuelio(estado.veiculos.find((x) => x.nome === v.nome), v, em), ...(v.nome in estado.removidos ? { criado: Date.now() } : {}) }) };
    const ids = (e) => LISTAS.flatMap((l) => ((e.veiculos.find((x) => x.nome === v.nome) || {})[l] || []).map((r) => r.id));
    const antes = new Set(ids(estado)), novos = ids(novo).filter((i) => !antes.has(i)).length, lidos = v.abastecimentos.length + v.despesas.length;
    const depois = new Set(ids(novo)), sairam = [...antes].filter((i) => !depois.has(i)).length;
    return { estado: novo, nome: v.nome, novos, sairam, texto: `${v.nome}: ${lidos} registros no arquivo, ${novos} ${novos === 1 ? 'novo' : 'novos'}, ${lidos - novos} já existiam ou estavam cobertos (não duplicados).${sairam ? ` ${sairam} ${sairam === 1 ? 'saiu' : 'saíram'} por não estar mais no relatório.` : ''}` };
  }

  const trocar = (l, v) => (l.some((x) => x.nome === v.nome) ? l.map((x) => (x.nome === v.nome ? v : x)) : [...l, v]);

  // ---------- lançar, editar, apagar ----------
  function gravar(estado, nome, lista, registro, agora = Date.now()) {
    const v = estado.veiculos.find((x) => x.nome === nome);
    const r = { ...registro, id: registro.id || 'app-' + agora.toString(36) + '-' + Math.random().toString(36).slice(2, 8), alterado: agora };
    return { ...estado, veiculos: trocar(estado.veiculos, N.recalcular({ ...v, [lista]: [...v[lista].filter((x) => x.id !== r.id), r] })) };
  }

  function apagar(estado, nome, lista, id, agora = Date.now()) {
    const v = estado.veiculos.find((x) => x.nome === nome), l = v[lista], i = l.findIndex((r) => r.id === id);
    // Sem este abastecimento, o trecho seguinte fica incompleto.
    const resto = l.filter((r) => r.id !== id).map((r) => (lista === 'abastecimentos' && i > 0 && l[i + 1] && r.id === l[i + 1].id ? { ...r, perdido: true, alterado: agora } : r));
    return { ...estado, veiculos: trocar(estado.veiculos, N.recalcular({ ...v, [lista]: resto, apagados: { ...v.apagados, [id]: agora } })) };
  }

  function novoVeiculo(estado, nome, modelo, agora = Date.now()) {
    nome = nome.trim();
    if (!nome) throw new Error('Dê um nome ao veículo.');
    if (estado.veiculos.some((v) => N.semAcento(v.nome) === N.semAcento(nome))) throw new Error('Já existe um veículo com esse nome.');
    return { ...estado, veiculos: [...estado.veiculos, { nome, modelo: modelo.trim(), criado: agora, apagados: {}, abastecimentos: [], despesas: [] }] };
  }
  const removerVeiculo = (estado, nome, agora = Date.now()) => ({ ...(inativo(estado, nome) ? ativar(estado, nome, true, agora) : estado), removidos: { ...estado.removidos, [nome]: agora }, veiculos: estado.veiculos.filter((v) => v.nome !== nome) });

  // Desativado: some das telas e das contas, mas os registros ficam e continuam sendo atualizados.
  // Fica em "ajustes" para ir junto no backup, valendo a escolha mais recente.
  const inativo = (estado, nome) => !!(estado.ajustes['inativo|' + nome] || {}).sim;
  const ativar = (estado, nome, sim, agora = Date.now()) => ({ ...estado, ajustes: { ...estado.ajustes, ['inativo|' + nome]: { sim: !sim, em: agora } } });

  // Confere um abastecimento antes de gravar. Devolve {campo, texto} ou null.
  function problema(v, r) {
    const outros = v.abastecimentos.filter((a) => a.id !== r.id);
    const antes = outros.filter((a) => a.data < r.data).pop(), depois = outros.find((a) => a.data > r.data);
    const f = (n) => new Intl.NumberFormat('pt-BR').format(n), d = (s) => s.split('-').reverse().join('/');
    if (antes && r.km <= antes.km) return { campo: 'km', texto: `Em ${d(antes.data)} o odômetro já marcava ${f(antes.km)} km.` };
    if (depois && r.km >= depois.km) return { campo: 'km', texto: `Em ${d(depois.data)} o odômetro marcava ${f(depois.km)} km. O valor aqui precisa ser menor.` };
    if (outros.some((a) => a.data === r.data && a.km === r.km && a.valor === r.valor)) return { campo: 'km', texto: 'Este abastecimento já foi lançado.' };
    return null;
  }

  // Odômetro possível, mas muito longe do esperado para a data: pede confirmação.
  function suspeito(v, r) {
    const l = v.abastecimentos.filter((a) => a.id !== r.id);
    if (!l.length || !r.km) return null;
    const esperado = N.odometro({ abastecimentos: l }, r.data), f = (n) => new Intl.NumberFormat('pt-BR').format(Math.round(n));
    return Math.abs(r.km - esperado) > 3000 ? `${f(r.km)} km está longe do esperado para essa data (perto de ${f(esperado)} km). Confira o veículo e o odômetro.` : null;
  }

  const assinatura = (base) => { const t = JSON.stringify(base); let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return t.length + ':' + h; };

  // Monta o estado ao abrir o app. "baseNova" diz que dados.js mudou desde a última vez.
  function abrir(salvo, base, baseNova) {
    let e = salvo && salvo.app === 'rodacusto' ? salvo : vazio();
    for (const v of base) {
      if (v.nome in e.removidos) continue;
      const atual = e.veiculos.find((x) => x.nome === v.nome);
      if (atual && !baseNova) continue;
      try { e = { ...e, veiculos: trocar(e.veiculos, comFuelio(atual, v)) }; } catch (x) { if (!x.antigo) throw x; }
    }
    return e;
  }

  const repetida = (v, r) => v.despesas.some((d) => d.id !== r.id && d.data === r.data && d.valor === r.valor && N.semAcento(d.titulo) === N.semAcento(r.titulo));

  return { inativo, ativar, assinatura, abrir, repetida, suspeito, vazio, normalizar, comFuelio, juntar, gerarBackup, lerBackup, receber, gravar, apagar, novoVeiculo, removerVeiculo, problema, trocar };
});
