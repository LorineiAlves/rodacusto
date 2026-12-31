// Rodar com: node --test testes/nucleo.test.js
const test = require('node:test'), assert = require('node:assert');
const N = require('../js/nucleo.js');

const TXT = `Fuelio Relatório qua., 30 dez. 2026, 15:27
Relatório personalizado
Carro Teste

Marca Modelo  2012
Placa: ABC1D23
Apólice de Seguro: 123

Registros
Combustível: 3
Outras despesas: 2

Despesa total
R$ 1.750,00

Combustível total
70,00 l

Por ano

2026
Combustível: R$ 250,00

 - 20-02-2026
 - 10.700 km
 - R$ 50,00
 - R$ 4,00
 - 20 l
 - Cidade A - Sem nome

 - 01-02-2026
 - 10.400 km
 - R$ 100,00
 - R$ 6,50
 - 30 l
 - 10 km/l
 - Cidade B - Posto X
 - viagem

 - 01-01-2026
 - 10.000 km
 - R$ 100,00
 - R$ 4,00
 - 20 l
 - 20 km/l
 - só observação
Outras despesas: R$ 1.500,00

 - Licenciamento
 - 10-02-2026
 - IPVA 2026
 - R$ 1.400,00

 - Serviço
 - 05-02-2026
 - Troca óleo
 - R$ 100,00
 - 10.450 km
 - oficina
Total (2026): R$ 1.750,00`;

test('lê relatório, sem guardar placa nem apólice', () => {
  const v = N.lerArquivo(TXT);
  assert.equal(v.abastecimentos.length, 3);
  assert.equal(v.fuelio.total, 1750);
  assert.deepEqual(v.abastecimentos.map((a) => [a.data, a.km, a.combustivel, a.posto, a.obs, a.valido]), [
    ['2026-01-01', 10000, 'etanol', '', 'só observação', true],
    ['2026-02-01', 10400, 'gasolina', 'Posto X', 'viagem', true],
    ['2026-02-20', 10700, 'etanol', '', '', false]]);
  assert.deepEqual(v.despesas[0], { data: '2026-02-05', categoria: 'Serviço', titulo: 'Troca óleo', valor: 100, km: 10450, obs: 'oficina' });
  assert.ok(!/ABC1D23|Apólice/.test(JSON.stringify(v)));
});

test('custo por km soma combustível, manutenção e impostos', () => {
  const r = N.resumo(N.lerArquivo(TXT), '2026-01-01', '2026-12-31');
  assert.equal(r.km, 700);
  assert.equal(r.gasto, 1750);
  assert.equal(r.fixos, 1400);
  assert.ok(Math.abs(r.custoKm - (200 / 700 + 1500 / 700)) < 1e-9);
  assert.ok(Math.abs(r.kml - 14) < 1e-9);
});

test('CSV: usa o tipo do combustível e o campo Missed', () => {
  const v = N.lerArquivo(`"## Vehicle"
"Name","Make","Model","Year"
"Moto","Honda","X","2020"
"## Log"
"Data","Odo (km)","Fuel (litres)","Price (optional)","City (optional)","Notes (optional)","Missed","FuelType","VolumePrice"
"2022-03-01 08:00","900.0","10","70.0","Cuiabá - Morada Auto Posto ","","1","101","7.0"
"2022-02-01 08:00","500.0","10","30.0","Sem nome - ","nota ""x"", y","0","301","3.0"
"2022-01-01 08:00","300.0","10","60.0","Cuiabá - Sem nome","","0","101","6.0"
"## CostCategories"
"CostTypeID","Name"
"1","Serviço"
"## Costs"
"CostTitle","Date","Odo","CostTypeID","Notes","Cost","isTemplate","isIncome"
"Troca óleo","2022-01-10 08:00","350","1","","80.0","0","0"
`);
  assert.deepEqual(v.abastecimentos.map((a) => [a.combustivel, a.valido]), [['gasolina', true], ['etanol', false], ['gasolina', false]]);
  assert.equal(v.abastecimentos[1].obs, 'nota "x", y');
  assert.equal(v.despesas[0].categoria, 'Serviço');
  assert.deepEqual(v.abastecimentos.map((a) => [a.cidade, a.posto]), [['Cuiabá', ''], ['', ''], ['Cuiabá', 'Morada Auto Posto']]);
});

test('recusa arquivo desconhecido e soma meses no fim do mês', () => {
  assert.throws(() => N.lerArquivo('qualquer coisa'), /não é um relatório/);
  assert.equal(N.maisMeses('2026-01-31', 1), '2026-02-28');
  assert.equal(N.maisMeses('2026-03-15', -12), '2025-03-15');
});

test('postos: junta os sem identificação em uma linha, contando cidades', () => {
  const l = N.postos([N.lerArquivo(TXT)], '2026-01-01', '2026-12-31'), sem = l.find((p) => !p.posto);
  assert.equal(sem.n, 2);
  assert.deepEqual(sem.cidades, { '': 1, 'Cidade A': 1 });
  assert.equal(l.find((p) => p.posto === 'Posto X').n, 1);
});

test('despesa sem descrição, com o espaço especial que o Fuelio usa depois de R$', () => {
  const v = N.lerArquivo(TXT.replace(' - Troca óleo\n - R$ 100,00', ' - R$\u00a0100,00'));
  assert.deepEqual([v.despesas[0].titulo, v.despesas[0].valor], ['', 100]);
});

test('CSV: preço de etanol vale mais que o "gasolina" sugerido, menos em veículo só a gasolina', () => {
  const csv = (tanque) => N.lerArquivo(`"## Vehicle"\n"Name","Make","Model","Year","Tank1Type"\n"X","","","","${tanque}"\n"## Log"\n"Data","Odo (km)","Fuel (litres)","Price (optional)","Missed","FuelType","VolumePrice"\n"2026-03-01","900","10","46.7","0","101","4.67"\n"2023-01-01","300","10","48.9","0","101","4.89"\n`).abastecimentos.map((a) => a.combustivel);
  assert.deepEqual(csv(700), ['gasolina', 'etanol']);
  assert.deepEqual(csv(100), ['gasolina', 'gasolina']);
});

test('ritmo: médias só com intervalos completos, valor habitual, rendimento e próximo', () => {
  const a = (data, km, valor, valido = true) => ({ data, km, valor, preco: 5, litros: valor / 5, combustivel: 'gasolina', valido });
  const v = { abastecimentos: [a('2026-01-01', 0, 50), a('2026-01-11', 200, 50), a('2026-01-21', 400, 50, false), a('2026-02-20', 1400, 50), a('2026-03-02', 1600, 50), a('2026-03-10', 1760, 25), a('2026-03-10', 1760, 25)], despesas: [] };
  const r = N.ritmo(v, '2026-01-01', '2026-12-31', '2026-03-12');
  assert.deepEqual([r.n, r.usados, r.fora], [6, 4, 1]); // duas compras no mesmo dia = uma parada
  assert.deepEqual([r.dias.media, r.dias.min, r.dias.max], [9.5, 8, 10]);
  assert.equal(r.km.media, 190);
  assert.equal(r.habitual, 50);
  assert.deepEqual(r.ultimo, { data: '2026-03-10', valor: 50, ha: 2 });
  assert.deepEqual([r.anterior.km, r.anterior.dias], [160, 8]);
  assert.equal(r.rende.kml, 19);
  assert.ok(r.proximo > '2026-03-10');
  assert.equal(N.ritmo(v, '2020-01-01', '2020-12-31', '2026-03-12'), null);
});
