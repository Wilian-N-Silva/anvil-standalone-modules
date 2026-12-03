import qrcode from 'qrcode-generator';

const ALNUM = /^[0-9A-Z $%*+\-./:]+$/;

/**
 * Prepara a URL para o menor QR possível: esquema e domínio são insensíveis a maiúsculas,
 * então viram MAIÚSCULAS. Se o caminho também for maiúsculo/dígitos, usa o modo alfanumérico
 * (≈ 40% mais denso que o modo byte). Ex.: HTTPS://RFMN.CC/AB12C3 cabe na versão 1.
 */
export function qrPayload(url: string) {
  const m = /^(https?:\/\/)([^/]+)(.*)$/i.exec(url.trim());
  const data = m ? m[1].toUpperCase() + m[2].toUpperCase() + m[3] : url.trim();
  return { data, mode: ALNUM.test(data) ? 'Alphanumeric' as const : 'Byte' as const };
}

export function qrMatrix(url: string, ecc: 'L' | 'M' | 'Q') {
  const { data, mode } = qrPayload(url);
  const q = qrcode(0, ecc);
  q.addData(data, mode);
  q.make();
  const n = q.getModuleCount();
  const dark: boolean[][] = [];
  for (let r = 0; r < n; r++) { dark.push([]); for (let c = 0; c < n; c++) dark[r].push(q.isDark(r, c)); }
  return { n, version: (n - 17) / 4, dark, data, mode };
}

/** Bytes ocupados por um registro NDEF URI curto (TLV + cabeçalho + prefixo abreviado). */
export function ndefBytes(url: string) {
  const prefixes = ['https://www.', 'http://www.', 'https://', 'http://'];
  const p = prefixes.find(x => url.toLowerCase().startsWith(x));
  const body = new TextEncoder().encode(p ? url.slice(p.length) : url).length;
  return 2 /*TLV*/ + 4 /*cabeçalho SR*/ + 1 /*código do prefixo*/ + body + 1 /*terminador*/;
}
