import type { PetBuildResult } from './geometry';
import type { PetDesign } from './model';
import { escapeHtml as esc, type ShowModal } from './ui';

export function openNameComparison(design: PetDesign, build: (d: PetDesign) => Promise<PetBuildResult>, show: ShowModal, apply: (name: string) => void) {
  const name = design.name.replace(/\//g, '');
  const middle = Math.ceil(name.length / 2);
  const split = design.name.includes('/') ? design.name : `${name.slice(0, middle)}/${name.slice(middle)}`;
  show('Comparar o nome', `<section id="name-comparison"><p class="hint">Ajuste a quebra com /. As duas opções usam as mesmas configurações de fonte, símbolo e altura mínima do editor.</p>
    <label class="field-label">Uma linha<input id="compare-one" class="pet-input" maxlength="24" value="${esc(name)}"></label>
    <label class="field-label">Duas linhas<input id="compare-two" class="pet-input" maxlength="24" value="${esc(split)}"></label>
    <button class="button primary" id="compare-names">Calcular opções</button><div id="name-options" role="status"></div></section>`);
  const root = document.getElementById('name-comparison')!;
  const out = root.querySelector<HTMLElement>('#name-options')!;
  let token = 0;
  const compare = async () => {
    const run = ++token;
    const names = ['compare-one', 'compare-two'].map(id => root.querySelector<HTMLInputElement>(`#${id}`)!.value);
    out.textContent = 'Calculando…';
    const rows = await Promise.all(names.map(async (value, i) => {
      try {
        if (i === 0 && value.includes('/')) throw Error('Use o nome sem / nesta opção.');
        if (i === 1 && value.split('/').filter(s => s.trim()).length !== 2) throw Error('Use uma quebra / entre as duas linhas.');
        const r = await build({ ...structuredClone(design), name: value });
        return `<article class="production-card"><strong>${esc(r.pet.text.value)}</strong><p>Letra ${r.pet.text.height.toFixed(2)} mm · ${r.pet.text.rotation === 90 ? 'vertical' : 'horizontal'}</p><p>${esc(r.pet.checks.filter(c => c.label.includes('Símbolo NFC')).map(c => c.label).join(' '))}</p><p>${esc(r.warnings.filter(w => /símbolo|Símbolo|nome|letra/.test(w)).join(' '))}</p><button class="button quiet" data-compare-name="${esc(value)}">Usar esta disposição</button></article>`;
      } catch (e) { return `<p class="batch-error">${esc(value)} · ${esc(e instanceof Error ? e.message : e)}</p>`; }
    }));
    if (run === token && root.isConnected) out.innerHTML = rows.join('');
  };
  root.addEventListener('input', () => { token++; out.textContent = 'Clique em Calcular opções para atualizar.'; });
  root.querySelector('#compare-names')!.addEventListener('click', () => void compare());
  root.addEventListener('click', ev => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-compare-name]');
    if (b) { apply(b.dataset.compareName!); (document.getElementById('modal') as HTMLDialogElement).close(); }
  });
  void compare();
}
