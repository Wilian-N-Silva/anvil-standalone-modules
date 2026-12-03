import nunito from '@fontsource/nunito/files/nunito-latin-800-normal.woff?url';
import montserrat from '@fontsource/montserrat/files/montserrat-latin-700-normal.woff?url';
import script from '@fontsource/lobster-two/files/lobster-two-latin-700-normal.woff?url';
import type { Design } from '../keychain/src/model';
const urls = {nunito,montserrat,script};
const cache = new Map<string,Promise<ArrayBuffer>>();
export function getFont(font: Design['font']) {
  if (!cache.has(font)) cache.set(font,fetch(urls[font]).then(r=>{if(!r.ok)throw Error('Não foi possível carregar a fonte.');return r.arrayBuffer();}));
  return cache.get(font)!;
}
