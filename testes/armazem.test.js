// Rodar com: node --test testes/*.test.js
const test = require('node:test'), assert = require('node:assert');
const A = require('../js/armazem.js');
const ab = (data, km, x = {}) => ({ data, km, valor: 100, preco: 5, litros: 20, combustivel: 'gasolina', posto: '', cidade: '', obs: '', valido: true, ...x });
const fuelio = () => ({ nome: 'Carro', modelo: '', abastecimentos: [ab('2026-01-01', 1000), ab('2026-01-10', 1200, { valido: false }), ab('2026-01-20', 1900, { valido: false })], despesas: [{ data: '2026-01-05', categoria: 'Serviço', titulo: 'Óleo', valor: 80, km: 1100, obs: '' }] });
const inicial = () => ({ ...A.vazio(), veiculos: [A.normalizar(fuelio())] });
const kms = (e) => e.veiculos[0].abastecimentos.map((a) => a.km);

test('normaliza o Fuelio e preserva trechos incompletos', () => {
  const a = inicial().veiculos[0].abastecimentos;
  assert.deepEqual(a.map((x) => [x.perdido, x.valido]), [[false, true], [false, false], [true, false]]);
  assert.equal(new Set(a.map((x) => x.id)).size, 3);
});

test('lançar completa o trecho anterior; "perdido" o invalida', () => {
  const e = A.gravar(inicial(), 'Carro', 'abastecimentos', ab('2026-02-01', 2100, { perdido: false }), 10);
  assert.equal(e.veiculos[0].abastecimentos[2].valido, true);
  const p = A.gravar(inicial(), 'Carro', 'abastecimentos', ab('2026-02-01', 2100, { perdido: true }), 10);
  assert.equal(p.veiculos[0].abastecimentos[2].valido, false);
});

test('reimportar o Fuelio mantém lançado, editado e apagado aqui', () => {
  let e = A.gravar(inicial(), 'Carro', 'abastecimentos', ab('2026-02-01', 2100, { perdido: false }), 10);
  const [p, s] = e.veiculos[0].abastecimentos;
  e = A.gravar(e, 'Carro', 'abastecimentos', { ...s, valor: 111 }, 11);
  e = A.apagar(e, 'Carro', 'abastecimentos', p.id, 12);
  const v = A.comFuelio(e.veiculos[0], fuelio());
  assert.deepEqual(v.abastecimentos.map((a) => [a.km, a.valor]), [[1200, 111], [1900, 100], [2100, 100]]);
  // o mesmo abastecimento lançado também no Fuelio não duplica
  const f = fuelio(); f.abastecimentos.push(ab('2026-02-01', 2100, { valido: false }));
  assert.equal(A.comFuelio(e.veiculos[0], f).abastecimentos.length, 3);
});

test('relatório parcial não apaga o histórico; antigo é recusado', () => {
  const parcial = fuelio(); parcial.abastecimentos = [parcial.abastecimentos[2], ab('2026-03-01', 2500, { valido: false })]; parcial.despesas = [];
  const v = A.comFuelio(inicial().veiculos[0], parcial);
  assert.deepEqual(v.abastecimentos.map((a) => a.km), [1000, 1200, 1900, 2500]);
  assert.equal(v.abastecimentos[2].perdido, true);
  assert.equal(v.despesas.length, 1);
  const antigo = fuelio(); antigo.abastecimentos = antigo.abastecimentos.slice(0, 1);
  assert.throws(() => A.comFuelio(inicial().veiculos[0], antigo), /Nada novo/);
});

test('juntar celular e PC: soma novos, vale o mais recente, respeita apagados, em qualquer ordem', () => {
  const base = inicial(), id = base.veiculos[0].abastecimentos[1].id, d = base.veiculos[0].despesas[0].id;
  let cel = A.gravar(base, 'Carro', 'abastecimentos', ab('2026-02-01', 2100, { perdido: false }), 10);
  cel = A.gravar(cel, 'Carro', 'abastecimentos', { ...base.veiculos[0].abastecimentos[1], valor: 120 }, 20);
  let pc = A.gravar(base, 'Carro', 'abastecimentos', { ...base.veiculos[0].abastecimentos[1], valor: 130 }, 15);
  pc = A.apagar(pc, 'Carro', 'despesas', d, 16);
  for (const [x, y] of [[cel, pc], [pc, cel]]) {
    const j = A.receber(x, A.gerarBackup(y)).estado;
    assert.deepEqual(kms(j), [1000, 1200, 1900, 2100]);
    assert.equal(j.veiculos[0].abastecimentos.find((a) => a.id === id).valor, 120);
    assert.equal(j.veiculos[0].despesas.length, 0);
    assert.deepEqual(A.receber(j, A.gerarBackup(y)).estado, j); // repetir não muda nada
  }
});

test('veículo novo sobrevive ao backup; removido não volta', () => {
  let e = A.novoVeiculo(inicial(), ' Biz ', '', 5);
  assert.throws(() => A.novoVeiculo(e, 'biz', ''), /Já existe/);
  assert.deepEqual(A.receber(A.vazio(), A.gerarBackup(e)).estado.veiculos.map((v) => v.nome), ['Carro', 'Biz']);
  const r = A.removerVeiculo(e, 'Biz', 9);
  assert.deepEqual(A.juntar(r, e).veiculos.map((v) => v.nome), ['Carro']);
});

test('recusa backup danificado e odômetro impossível', () => {
  assert.throws(() => A.receber(inicial(), '{"app":'), /danificado/);
  assert.throws(() => A.receber(inicial(), '{"app":"outro","veiculos":[]}'), /não é um backup/);
  const ruim = JSON.parse(A.gerarBackup(inicial())); ruim.veiculos[0].abastecimentos[0].km = 'x';
  assert.throws(() => A.receber(inicial(), JSON.stringify(ruim)), /inválidos/);
  const v = inicial().veiculos[0];
  assert.equal(A.problema(v, { data: '2026-02-01', km: 1800 }).campo, 'km');
  assert.equal(A.problema(v, { data: '2026-01-15', km: 1950 }).campo, 'km');
  assert.equal(A.problema(v, { data: '2026-01-15', km: 1500 }), null);
});

test('desconfia de odômetro muito fora do esperado', () => {
  const v = inicial().veiculos[0];
  assert.match(A.suspeito(v, { data: '2026-02-01', km: 225400 }), /longe do esperado/);
  assert.equal(A.suspeito(v, { data: '2026-02-01', km: 2500 }), null);
  assert.equal(A.suspeito(v, { data: '2026-02-01', km: null }), null);
});

test('importar períodos em qualquer ordem não duplica nem perde', () => {
  const so = (f) => { const x = fuelio(); x.abastecimentos = x.abastecimentos.filter(f); x.despesas = x.despesas.filter(f); return x; };
  const recente = A.normalizar(so((r) => r.data >= '2026-01-10')), junto = A.comFuelio(recente, so((r) => r.data < '2026-01-10'));
  assert.deepEqual(junto.abastecimentos.map((a) => a.km), [1000, 1200, 1900]);
  assert.equal(junto.despesas.length, 1);
  // sobreposto: o trecho repetido entra uma vez só
  assert.deepEqual(A.comFuelio(recente, so((r) => r.data <= '2026-01-10')).abastecimentos.map((a) => a.km), [1000, 1200, 1900]);
  assert.equal(A.comFuelio(junto, fuelio()).abastecimentos.length, 3);
});

test('despesa lançada aqui e no Fuelio conta uma vez; parecidas e distintas ficam', () => {
  const d = (titulo, x = {}) => ({ data: '2026-01-25', categoria: 'Serviço', titulo, valor: 40, km: null, obs: '', ...x });
  const e = A.gravar(inicial(), 'Carro', 'despesas', d('Alinhamento'), 10), f = fuelio();
  f.despesas.push(d('Alinhamento dianteiro'), d('Balanceamento rodas'));
  assert.deepEqual(A.comFuelio(e.veiculos[0], f).despesas.map((x) => x.titulo).sort(), ['Alinhamento', 'Balanceamento rodas', 'Óleo']);
  assert.equal(A.repetida(e.veiculos[0], d('alinhamento')), true);
});

test('reabrir o app não desfaz o que foi importado, lançado ou removido', () => {
  const base = [fuelio()], f = fuelio();
  f.despesas.push({ data: '2026-01-15', categoria: 'Serviço', titulo: 'Serviço novo', valor: 500, km: 1500, obs: '' });
  // mesma data final da base, com um registro a mais no meio
  const e = { ...inicial(), veiculos: [A.comFuelio(inicial().veiculos[0], f)] };
  assert.equal(A.abrir(e, base, false).veiculos[0].despesas.length, 2);
  assert.equal(A.abrir(null, base, false).veiculos[0].abastecimentos.length, 3);
  assert.equal(A.abrir(A.removerVeiculo(e, 'Carro', 9), base, false).veiculos.length, 0);
  assert.notEqual(A.assinatura(base), A.assinatura([f]));
});

test('backup automático: o mais novo manda; igual, mais velho ou relatório não desfazem', () => {
  const ini = A.comFuelio(null, fuelio(), 100), menos = fuelio(); menos.abastecimentos.pop();
  assert.equal(A.comFuelio(ini, menos, 200).abastecimentos.length, 2); // apagado no Fuelio
  assert.throws(() => A.comFuelio(ini, menos, 100), /Nada novo/);
  assert.throws(() => A.comFuelio(ini, menos, 50), /Nada novo/);
  assert.throws(() => A.comFuelio(ini, menos), /Nada novo/);
  const mais = fuelio(); mais.despesas.push({ data: '2026-12-01', categoria: 'Serviço', titulo: 'Pneu', valor: 9, km: null, obs: '' });
  const v = A.comFuelio(ini, mais);
  assert.deepEqual([v.abastecimentos.length, v.despesas.length], [3, 2]);
  const e = A.gravar({ ...A.vazio(), veiculos: [ini] }, 'Carro', 'despesas', { data: '2026-01-02', categoria: 'Serviço', titulo: 'Só aqui', valor: 5, km: null, obs: '' });
  assert.ok(A.comFuelio(e.veiculos[0], menos, 300).despesas.some((d) => d.titulo === 'Só aqui'));
});

test('desativar guarda os registros, vai no backup e some ao remover', () => {
  const e = A.ativar(inicial(), 'Carro', false, 10);
  assert.equal(A.inativo(e, 'Carro'), true);
  assert.equal(e.veiculos[0].abastecimentos.length, 3);
  assert.equal(A.inativo(A.juntar(inicial(), A.lerBackup(A.gerarBackup(e))), 'Carro'), true);
  assert.equal(A.inativo(A.juntar(e, A.ativar(e, 'Carro', true, 20)), 'Carro'), false); // vale a escolha mais recente
  assert.equal(A.inativo(A.removerVeiculo(e, 'Carro', 30), 'Carro'), false);
});
