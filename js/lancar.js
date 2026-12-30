/* Janela de lançar, editar e apagar registros. */
(function () {
  'use strict';
  const N = window.Nucleo, A = window.Armazem, esc = window.Graficos.esc;
  const jan = document.getElementById('lancar'), $ = (s) => jan.querySelector(s);
  const dec = (v, d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: 3, useGrouping: false }).format(v);
  const CATEGORIAS = ['Serviço', 'Seguro', 'Licenciamento', 'IPVA', 'Bilhetes/Multas', 'Estacionamento', 'Pedágios', 'Lavação', 'Tuning', 'Outros'];
  let ctx, sessao; // sessao: {lista, registro (se edição), nome, ultimos: campos digitados}

  // "1.234,56" e "3.99" são aceitos; em km o ponto é sempre separador de milhar.
  function ler(texto, inteiro) {
    let t = String(texto).trim().replace(/[R$\s]/g, '');
    if (!t) return null;
    if (inteiro) t = t.replace(/\./g, '').replace(/,.*$/, '');
    else if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    const n = Number(t);
    return isFinite(n) ? n : NaN;
  }

  const campo = (nome, rotulo, extra = '', dica = '') => `<label class="campo" data-campo="${nome}">${rotulo}<input name="${nome}" autocomplete="off" ${extra}><small class="ajuda">${dica}</small></label>`;

  function abrir(contexto, { lista = 'abastecimentos', nome, registro = null, hoje }) {
    ctx = contexto;
    sessao = { lista, registro, nome: nome || ctx.veiculos()[0].nome, hoje, digitados: registro ? ['valor', 'preco'] : [] };
    pintar();
    if (!jan.open) jan.showModal();
    const alvo = $('[name=km]') || $('[name=titulo]');
    if (alvo && !registro) alvo.focus();
  }

  function pintar(manter = {}) {
    const { lista, registro: r, hoje } = sessao, v = ctx.veiculos().find((x) => x.nome === sessao.nome), comb = lista === 'abastecimentos';
    const ult = v.abastecimentos[v.abastecimentos.length - 1];
    const postos = [...new Set(ctx.veiculos().flatMap((x) => x.abastecimentos).filter((a) => a.posto).reverse().map((a) => a.posto))];
    const titulos = [...new Set(v.despesas.map((d) => d.titulo).filter(Boolean).reverse())];
    const cats = [...new Set([...CATEGORIAS, ...ctx.veiculos().flatMap((x) => x.despesas).map((d) => d.categoria)])];
    const tipo = r ? r.combustivel : manter.combustivel || (ult ? ult.combustivel : 'gasolina');
    jan.innerHTML = `<form method="dialog" novalidate>
      <div class="cabeca"><h2>${r ? 'Editar' : 'Lançar'} ${comb ? 'abastecimento' : 'despesa'}</h2><button type="button" class="fechar" aria-label="Fechar">✕</button></div>
      ${r ? `<p class="sub">${esc(v.nome)}</p>` : `<div class="abas" role="group" aria-label="Tipo de registro"><button type="button" data-lista="abastecimentos" aria-pressed="${comb}">Abastecimento</button><button type="button" data-lista="despesas" aria-pressed="${!comb}">Despesa</button></div>
      ${ctx.veiculos().length > 1 ? `<div class="abas" role="group" aria-label="Veículo">${ctx.veiculos().map((x) => `<button type="button" data-veiculo="${esc(x.nome)}" aria-pressed="${x === v}">${esc(ctx.curto(x))}</button>`).join('')}</div>` : `<p class="sub">${esc(v.nome)}</p>`}`}
      <div class="grade">${comb ? `
        ${campo('km', 'Odômetro (km)', 'inputmode="numeric"', ult && !r ? 'Último: ' + new Intl.NumberFormat('pt-BR').format(ult.km) : '')}
        ${campo('data', 'Data', `type="date" max="${hoje}"`)}
        <div class="abas inteira" role="group" aria-label="Combustível">${['gasolina', 'etanol'].map((c) => `<button type="button" data-comb="${c}" aria-pressed="${c === tipo}">${c === 'etanol' ? 'Etanol' : 'Gasolina'}</button>`).join('')}</div>
        ${campo('valor', 'Total (R$)', 'inputmode="decimal"')}
        ${campo('preco', 'Preço do litro (R$)', 'inputmode="decimal"')}
        ${campo('litros', 'Litros', 'inputmode="decimal"', 'Preencha dois; o terceiro é calculado')}
        ${campo('posto', 'Posto (opcional)', 'list="l-postos"')}<datalist id="l-postos">${postos.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
        <label class="marcar inteira"><input type="checkbox" name="perdido"> Esqueci de lançar algum abastecimento antes deste</label>` : `
        ${campo('titulo', 'O que foi', 'list="l-titulos" placeholder="Ex.: troca de óleo"')}<datalist id="l-titulos">${titulos.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
        <label class="campo" data-campo="categoria">Categoria<select name="categoria">${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
        ${campo('valor', 'Valor (R$)', 'inputmode="decimal"')}
        ${campo('data', 'Data', `type="date" max="${hoje}"`)}
        ${campo('km', 'Odômetro (opcional)', 'inputmode="numeric"', 'Ajuda a prever a próxima manutenção')}`}
        ${campo('obs', 'Observação (opcional)').replace('class="campo"', 'class="campo inteira"')}
      </div>
      <p class="erro" role="alert"></p>
      <div class="acoes">${r ? '<button type="button" class="apagar">Apagar</button>' : ''}<button type="submit" class="principal">${r ? 'Salvar' : 'Lançar'}</button></div></form>`;
    const f = jan.querySelector('form').elements, ini = r || manter;
    f.data.value = ini.data || hoje;
    if (ini.km) f.km.value = ini.km;
    if (ini.obs) f.obs.value = ini.obs;
    if (ini.valor !== undefined && ini.valor !== '') f.valor.value = r ? dec(ini.valor, 2) : ini.valor;
    if (r && comb) { f.preco.value = dec(r.preco, 2); f.litros.value = dec(r.litros, 0); f.posto.value = r.posto; f.perdido.checked = r.perdido; }
    if (r && !comb) { f.titulo.value = r.titulo; f.categoria.value = r.categoria; }
    sessao.combustivel = tipo;
  }

  const digitado = () => { const f = jan.querySelector('form').elements; return { data: f.data.value, km: f.km.value, valor: f.valor.value, obs: f.obs.value, combustivel: sessao.combustivel }; };

  // Total, preço e litros: os dois últimos digitados mandam no terceiro.
  function calcular(nome) {
    const f = jan.querySelector('form').elements, d = sessao.digitados.filter((x) => x !== nome);
    if (f[nome].value.trim()) d.push(nome);
    sessao.digitados = d.slice(-2);
    if (sessao.digitados.length < 2) return;
    const x = Object.fromEntries(['valor', 'preco', 'litros'].map((k) => [k, ler(f[k].value)])), falta = ['valor', 'preco', 'litros'].find((k) => !sessao.digitados.includes(k));
    const n = falta === 'valor' ? x.preco * x.litros : falta === 'preco' ? x.valor / x.litros : x.valor / x.preco;
    f[falta].value = n > 0 && isFinite(n) ? dec(Number(n.toFixed(falta === 'valor' ? 2 : 3)), falta === 'litros' ? 0 : 2) : '';
  }

  function falhar(nome, texto) {
    $('.erro').textContent = texto;
    const i = $(`[name=${nome}]`); i.setAttribute('aria-invalid', 'true'); i.focus();
  }

  function salvar() {
    jan.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid')); $('.erro').textContent = '';
    const f = jan.querySelector('form').elements, comb = sessao.lista === 'abastecimentos', v = ctx.veiculos().find((x) => x.nome === sessao.nome);
    const km = ler(f.km.value, true), valor = ler(f.valor.value);
    if (comb && !(km > 0)) return falhar('km', 'Informe o odômetro.');
    if (!comb && km !== null && !(km > 0)) return falhar('km', 'O odômetro precisa ser um número.');
    if (!comb && !f.titulo.value.trim()) return falhar('titulo', 'Diga o que foi a despesa.');
    if (!f.data.value || f.data.value > sessao.hoje) return falhar('data', 'Informe uma data até hoje.');
    if (valor === null || !(comb ? valor > 0 : valor >= 0)) return falhar('valor', 'Informe o valor.');
    let r;
    if (comb) {
      const preco = ler(f.preco.value), litros = ler(f.litros.value), posto = f.posto.value.trim();
      if (!(preco > 0)) return falhar('preco', 'Informe o preço do litro ou os litros.');
      if (!(litros > 0)) return falhar('litros', 'Informe os litros.');
      if (Math.abs(preco * litros - valor) > Math.max(0.5, valor * 0.02)) return falhar('valor', 'Total, preço e litros não combinam. Confira os três.');
      const velho = sessao.registro, iguais = ctx.veiculos().flatMap((x) => x.abastecimentos).filter((a) => a.posto === posto && a.cidade);
      const igual = (velho && iguais.find((a) => a.cidade === velho.cidade)) || iguais.pop();
      r = { ...(velho || {}), data: f.data.value, km, valor, preco, litros, combustivel: sessao.combustivel, posto, cidade: velho && velho.posto === posto ? velho.cidade : posto && igual ? igual.cidade : velho && !velho.posto ? velho.cidade : '', obs: f.obs.value.trim(), perdido: f.perdido.checked };
      const p = A.problema(v, r);
      if (p) return falhar(p.campo, p.texto);
    } else r = { ...(sessao.registro || {}), data: f.data.value, categoria: f.categoria.value, titulo: f.titulo.value.trim(), valor, km, obs: f.obs.value.trim() };
    // Só avisa quando o odômetro ou a data mudou, e aceita se a pessoa confirmar.
    const velho = sessao.registro, mudou = !velho || velho.km !== r.km || velho.data !== r.data, s = (!velho && !comb && A.repetida(v, r) && 'Já existe uma despesa igual nesta data.') || (mudou && A.suspeito(v, r)), marca = [sessao.nome, r.km, r.data, r.valor, r.titulo].join('|');
    if (s && sessao.confirmado !== marca) { sessao.confirmado = marca; return falhar(!velho && !comb && A.repetida(v, r) ? 'titulo' : 'km', `${s} Se estiver certo, toque em ${velho ? 'Salvar' : 'Lançar'} de novo.`); }
    if (ctx.gravar(sessao.nome, sessao.lista, r)) jan.close();
    else $('.erro').textContent = 'O navegador não conseguiu gravar neste aparelho. Libere espaço ou saia do modo anônimo e tente de novo.';
  }

  jan.addEventListener('submit', (e) => { e.preventDefault(); salvar(); });
  jan.addEventListener('input', (e) => { if (sessao.lista === 'abastecimentos' && ['valor', 'preco', 'litros'].includes(e.target.name)) calcular(e.target.name); });
  jan.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.matches('.fechar')) jan.close();
    else if (b.dataset.lista) { const d = digitado(); sessao.lista = b.dataset.lista; sessao.digitados = []; pintar(d); if (d.valor && sessao.lista === 'abastecimentos') sessao.digitados = ['valor']; $(`[data-lista=${sessao.lista}]`).focus(); }
    else if (b.dataset.veiculo) { const d = digitado(); sessao.nome = b.dataset.veiculo; sessao.digitados = d.valor ? ['valor'] : []; pintar({ ...d, km: '', combustivel: null }); [...jan.querySelectorAll('[data-veiculo]')].find((x) => x.dataset.veiculo === sessao.nome).focus(); }
    else if (b.dataset.comb) { sessao.combustivel = b.dataset.comb; jan.querySelectorAll('[data-comb]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }
    else if (b.matches('.apagar')) {
      if (!b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = 'Apagar mesmo?'; return; }
      ctx.apagar(sessao.nome, sessao.lista, sessao.registro.id); jan.close();
    }
  });

  window.Lancar = { abrir, ler };
})();
