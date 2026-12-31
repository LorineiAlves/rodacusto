const test = require('node:test'), assert = require('node:assert/strict'), zlib = require('node:zlib');
const F = require('../js/fuelio.js');

function zip(nome, texto, estraga) {
  const n = Buffer.from(nome), t = Buffer.from(texto), c = zlib.deflateRawSync(t);
  const l = Buffer.alloc(30), d = Buffer.alloc(46), f = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt16LE(n.length, 26); // tamanhos zerados, como o Fuelio faz
  d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(8, 10); d.writeUInt16LE((8 << 11) | (49 << 5) | 27, 12); d.writeUInt16LE((46 << 9) | (12 << 5) | 31, 14);
  d.writeUInt32LE(c.length, 20); d.writeUInt32LE(t.length + (estraga ? 1 : 0), 24); d.writeUInt16LE(n.length, 28);
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(1, 10); f.writeUInt32LE(30 + n.length + c.length, 16);
  const b = Buffer.concat([l, n, c, d, n, f]);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

test('abre o zip do Fuelio com texto e hora do backup', async () => {
  const [x] = await F.abrirZip(zip('vehicle-3-sync.csv', 'Óleo e filtro'));
  assert.equal(x.texto, 'Óleo e filtro');
  assert.equal(x.em, new Date(2026, 11, 31, 8, 49, 54).getTime());
});

test('recusa zip danificado, cortado ou sem csv', async () => {
  await assert.rejects(F.abrirZip(zip('a.csv', 'abc', true)), /danificado/);
  await assert.rejects(F.abrirZip(zip('a.csv', 'abc').slice(0, 40)), /danificado/);
  await assert.rejects(F.abrirZip(zip('a.txt', 'abc')), /não tem backup/);
});
