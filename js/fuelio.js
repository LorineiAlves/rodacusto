/* RodaCusto: abre os backups automáticos do Fuelio (vehicle-N-sync.csv.zip) e lembra a
   pasta deles no PC. Só lê; nada é gravado na pasta do Fuelio. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Fuelio = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LIMITE = 50e6;

  async function descompactar(bytes, tamanho) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador não abre .zip. Atualize-o ou descompacte o arquivo antes.');
    const leitor = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const saida = new Uint8Array(tamanho); let n = 0;
    for (;;) {
      const { done, value } = await leitor.read(); if (done) break;
      if (n + value.length > tamanho) throw new Error('zip');
      saida.set(value, n); n += value.length;
    }
    if (n !== tamanho) throw new Error('zip');
    return saida;
  }

  // Devolve os .csv de dentro do zip, com a hora em que o Fuelio gerou cada um.
  async function abrirZip(buffer) {
    const d = new DataView(buffer), b = new Uint8Array(buffer), utf8 = new TextDecoder(), csvs = [];
    try {
      let f = b.length - 22;
      while (f >= 0 && d.getUint32(f, true) !== 0x06054b50) f--;
      if (f < 0) throw new Error('zip');
      let p = d.getUint32(f + 16, true);
      for (let i = d.getUint16(f + 10, true); i > 0; i--) {
        if (d.getUint32(p, true) !== 0x02014b50) throw new Error('zip');
        const metodo = d.getUint16(p + 10, true), hora = d.getUint16(p + 12, true), dia = d.getUint16(p + 14, true);
        const menor = d.getUint32(p + 20, true), maior = d.getUint32(p + 24, true), local = d.getUint32(p + 42, true);
        const nome = utf8.decode(b.subarray(p + 46, p + 46 + d.getUint16(p + 28, true)));
        p += 46 + d.getUint16(p + 28, true) + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
        if (!/\.csv$/i.test(nome)) continue;
        if (maior > LIMITE || (metodo !== 0 && metodo !== 8)) throw new Error('zip');
        const ini = local + 30 + d.getUint16(local + 26, true) + d.getUint16(local + 28, true), dados = b.subarray(ini, ini + menor);
        const em = new Date(1980 + (dia >> 9), ((dia >> 5) & 15) - 1, dia & 31, hora >> 11, (hora >> 5) & 63, (hora & 31) * 2).getTime();
        csvs.push({ nome, texto: utf8.decode(metodo ? await descompactar(dados, maior) : dados), em });
      }
    } catch (e) {
      if (/navegador/.test(e.message)) throw e;
      throw new Error('O arquivo .zip está danificado ou incompleto. Tente de novo em alguns minutos.');
    }
    if (!csvs.length) throw new Error('O .zip não tem backup do Fuelio.');
    return csvs;
  }

  // Qualquer arquivo escolhido: zip vira os .csv de dentro; o resto é lido como texto.
  async function abrir(arquivo) {
    const buffer = await arquivo.arrayBuffer(), b = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
    if (b[0] === 0x50 && b[1] === 0x4b) return abrirZip(buffer);
    return [{ nome: arquivo.name, texto: new TextDecoder().decode(buffer) }];
  }

  // ---------- pasta no PC ----------
  const suporta = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window && 'indexedDB' in window;

  function banco(modo, acao) {
    return new Promise((ok, falha) => {
      const p = indexedDB.open('rodacusto', 1);
      p.onupgradeneeded = () => p.result.createObjectStore('pasta');
      p.onerror = () => falha(p.error);
      p.onsuccess = () => {
        const t = p.result.transaction('pasta', modo), r = acao(t.objectStore('pasta'));
        t.oncomplete = () => { p.result.close(); ok(r.result); };
        t.onerror = t.onabort = () => { p.result.close(); falha(t.error); };
      };
    });
  }
  const lembrada = () => banco('readonly', (s) => s.get('sync')).catch(() => undefined);
  const lembrar = (pasta) => banco('readwrite', (s) => s.put(pasta, 'sync'));
  const esquecer = () => banco('readwrite', (s) => s.delete('sync'));

  async function arquivos(pasta) {
    const l = [];
    for await (const a of pasta.values()) {
      const m = a.kind === 'file' && a.name.match(/^vehicle-(\d+)-sync\.csv\.zip$/);
      if (m) l.push({ n: Number(m[1]), a });
    }
    return l.sort((x, y) => x.n - y.n);
  }

  // Aceita a pasta sync ou uma acima dela (Fuelio, Android, Meu Drive).
  async function achar(pasta) {
    for (const caminho of [[], ['sync'], ['Fuelio', 'sync'], ['Android', 'Fuelio', 'sync']]) {
      let p = pasta;
      try { for (const n of caminho) p = await p.getDirectoryHandle(n); } catch (e) { continue; }
      if ((await arquivos(p)).length) return p;
    }
    throw new Error('Não achei os backups do Fuelio nesta pasta. Escolha Meu Drive > Android > Fuelio > sync.');
  }

  async function ler(pasta) {
    const l = [];
    for (const { n, a } of await arquivos(pasta)) {
      const csv = (await abrirZip(await (await a.getFile()).arrayBuffer()))[0];
      l.push({ ...csv, chave: 'vehicle-' + n });
    }
    if (!l.length) throw new Error('A pasta não tem mais backups do Fuelio.');
    return l;
  }

  return { abrirZip, abrir, suporta, lembrada, lembrar, esquecer, achar, ler };
});
