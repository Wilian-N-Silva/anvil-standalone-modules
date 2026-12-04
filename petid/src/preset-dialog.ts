import { strToU8 } from 'fflate';
import { download } from '../../shared/export';
import { petCatalog, type PetDesign } from './model';
import { applyProductionPreset, loadProductionPresets, saveProductionPresets, validatePresets } from './presets';
import { escapeHtml as esc, type ShowModal } from './ui';

export function openPresetDialog(design: PetDesign, canSave: boolean, show: ShowModal, apply: (d: PetDesign) => void) {
  let presets = loadProductionPresets();
  show('Presets de produção', `<section id="production-presets">
    <p class="hint">Salve a configuração após imprimir uma amostra. A validação física é registrada por você para esta combinação de formato, fixação, inlay e filamento.</p>
    <label class="field-label">Nome do preset<input id="production-name" class="pet-input" maxlength="100" placeholder="Osso M · PETG rosa · argola"></label>
    <label class="field-label">Material e filamento<input id="production-material" class="pet-input" maxlength="100" placeholder="PETG · marca · cor"></label>
    <label class="field-label">Resultado do teste<textarea id="production-notes" maxlength="2000" placeholder="Impressora, bico, encaixe do inlay, leitura NFC, resistência da argola…"></textarea></label>
    <label class="toggle-row"><input id="production-tested" type="checkbox"> Testei fisicamente esta configuração e aprovei o resultado</label>
    <button class="button primary" data-production="save" ${canSave ? '' : 'disabled'}>Salvar configuração atual</button>
    <p class="hint">${canSave ? 'O preset guarda medidas, fonte, acabamento, cores e perfil de camadas.' : 'Gere uma peça válida no editor antes de salvar.'}</p>
    <div id="production-list"></div>
    <div class="batch-row"><button class="button quiet" data-production="export">Baixar presets</button><label class="button quiet">Importar presets<input id="production-import" type="file" accept=".json" hidden></label></div>
    <p id="production-status" role="status"></p></section>`);
  const root = document.getElementById('production-presets')!;
  const status = root.querySelector<HTMLElement>('#production-status')!;
  const render = () => {
    root.querySelector('#production-list')!.innerHTML = presets.map(p => `<article class="production-card">
      <strong>${esc(p.name)}</strong><p>${esc(p.material)} · ${esc(petCatalog[p.design.pet.shape].label)} ${p.design.pet.size} · ${p.tested ? 'Teste físico aprovado pelo usuário' : 'Em teste'}</p>
      <p>${esc(p.notes)}</p><small>${new Date(p.savedAt).toLocaleDateString('pt-BR')}</small>
      <button class="button quiet" data-use-production="${esc(p.id)}">Aplicar</button></article>`).join('') || '<p class="hint">Nenhum preset de produção salvo.</p>';
  };
  render();
  root.addEventListener('click', ev => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    try {
      if (b.dataset.production === 'save') {
        const value = (id: string) => root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!.value.trim();
        const preset = { id: crypto.randomUUID(), name: value('production-name'), material: value('production-material'), notes: value('production-notes'), tested: root.querySelector<HTMLInputElement>('#production-tested')!.checked, savedAt: new Date().toISOString(), design: structuredClone(design) };
        preset.design.name = 'PET'; preset.design.pet.url = ''; preset.design.batch = '';
        const next = [...presets, preset]; saveProductionPresets(next); presets = next; render();
        status.textContent = 'Preset salvo neste navegador. Baixe uma cópia para guardar.';
      }
      if (b.dataset.production === 'export') download(strToU8(JSON.stringify({ schema: 'anvil.production-presets/v1', presets }, null, 2)), 'anvil-presets.json', 'application/json');
      if (b.dataset.useProduction) {
        apply(applyProductionPreset(presets.find(p => p.id === b.dataset.useProduction)!, design));
        (document.getElementById('modal') as HTMLDialogElement).close();
      }
    } catch (e) { status.textContent = e instanceof Error ? e.message : String(e); }
  });
  root.querySelector('#production-import')!.addEventListener('change', async ev => {
    const input = ev.target as HTMLInputElement;
    try {
      const file = input.files?.[0]; if (!file) return;
      if (file.size > 2e6) throw Error('Arquivo maior que 2 MB.');
      const data = JSON.parse(await file.text());
      if (data.schema !== 'anvil.production-presets/v1') throw Error('Formato de presets desconhecido.');
      const incoming = validatePresets(data.presets);
      const next = [...presets, ...incoming.filter(p => !presets.some(old => old.id === p.id))];
      saveProductionPresets(next); presets = next; render(); status.textContent = 'Presets importados.';
    } catch (e) { status.textContent = e instanceof Error ? e.message : String(e); }
    input.value = '';
  });
}
