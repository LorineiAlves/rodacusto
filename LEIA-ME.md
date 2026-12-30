# RodaCusto

App de custos do carro e da moto: lança abastecimentos e despesas, importa o histórico do Fuelio e mostra quanto custa rodar. No PC, abra `index.html` no navegador. No celular, ele precisa estar em um endereço `https` para ser instalado e funcionar sem internet.

## Onde ficam os dados

No próprio navegador de cada aparelho (`localStorage`). Nada é enviado para a internet. Em "Dados e backup" dá para gerar um arquivo e abri-lo em outro aparelho: os registros são juntados sem duplicar, e vale a alteração mais recente de cada um. A troca não é automática.

## Importar do Fuelio

- **Pelo app:** "Dados e backup" > "Abrir backup ou Fuelio" e escolha o relatório `.txt` ou a exportação `.csv` de cada veículo. O que foi lançado, editado ou apagado no app é mantido.
- **Pelo terminal** (confere os totais com o Fuelio e grava em `dados/dados.js`): `node importar.js carro.txt moto.txt`

O relatório `.txt` precisa ter a seção "Por ano". Placa, apólice e chassi não são guardados.

## Como as contas são feitas

- **Trecho:** distância de um abastecimento até o próximo. Trechos marcados pelo Fuelio como incompletos, ou com consumo impossível para o veículo, ficam fora do consumo médio.
- **Custo real por km:** combustível por km nos trechos completos, mais manutenção, impostos, seguro e multas divididos pelos km do período. Não inclui desvalorização.
- **Etanol ou gasolina:** o `.txt` não informa o combustível, então ele é deduzido pelo preço do litro (`deduzirCombustivel` em `js/nucleo.js`). O `.csv` informa.

## Arquivos

- `js/nucleo.js`: leitura e cálculos. `js/armazem.js`: gravação, junção e backup. `js/graficos.js`: gráficos. `js/lancar.js`: janela de lançamento. `js/app.js`: tela.
- `sw.js` e `manifest.webmanifest`: instalação e uso sem internet. Arquivo novo do app precisa entrar na lista de `sw.js`.
- `dados/`: seus dados pessoais, fora do Git.
- Testes: `node --test testes/*.test.js`
