// Uso: node importar.js relatorio1.txt relatorio2.txt
// Lê relatórios (.txt) ou exportações (.csv) do Fuelio e grava dados/dados.js.
// Placa, apólice e chassi não são copiados.
const fs = require('fs'), path = require('path');
const N = require('./js/nucleo.js');

const arquivos = process.argv.slice(2);
if (!arquivos.length) { console.error('Informe os arquivos do Fuelio. Ex.: node importar.js carro.txt moto.txt'); process.exit(1); }

const veiculos = arquivos.map((a) => N.lerArquivo(fs.readFileSync(a, 'utf8')));
let falhou = false;
for (const v of veiculos) {
  console.log(`\n${v.nome}: ${v.abastecimentos.length} abastecimentos, ${v.despesas.length} despesas`);
  if (!v.fuelio) continue;
  const total = N.soma(v.abastecimentos, (a) => a.valor) + N.soma(v.despesas, (d) => d.valor);
  const litros = N.soma(v.abastecimentos, (a) => a.litros);
  for (const [nome, lido, esperado, tol] of [
    ['abastecimentos', v.abastecimentos.length, v.fuelio.abastecimentos, 0],
    ['despesas', v.despesas.length, v.fuelio.despesas, 0],
    ['total (R$)', total, v.fuelio.total, 0.02],
    ['litros', litros, v.fuelio.litros, 0.05],
  ]) {
    const ok = Math.abs(lido - esperado) <= tol;
    falhou = falhou || !ok;
    console.log(`  ${ok ? 'OK   ' : 'ERRO '} ${nome}: lido ${lido.toFixed(2)}, Fuelio ${esperado.toFixed(2)}`);
  }
}
if (falhou) { console.error('\nOs totais não batem com o Fuelio. Nada foi gravado.'); process.exit(1); }

const destino = path.join(__dirname, 'dados', 'dados.js');
fs.mkdirSync(path.dirname(destino), { recursive: true });
fs.writeFileSync(destino, 'window.RODACUSTO_DADOS = ' + JSON.stringify(veiculos, null, 1) + ';\n');
console.log('\nGravado em ' + destino);
