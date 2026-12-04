import { download } from '../../shared/export';
import { batchZip, planPlates, type PlateTag } from './export';
import { batchDesign, batchRow, parseBatch, useBatchPreset, type BatchRow } from './batch';
import { loadProductionPresets } from './presets';
import { petCatalog, petShapes, type PetDesign, type PetShape } from './model';
import type { PetBuildResult } from './geometry';
import { escapeHtml as esc, type ShowModal } from './ui';

let draft: BatchRow[] = [];
export function openBatchDialog(current: PetDesign, build: (d: PetDesign) => Promise<PetBuildResult>, show: ShowModal) {
  const palette = structuredClone(current), presets = loadProductionPresets();
  if (!draft.length) draft = current.batch ? parseBatch(current.batch, current) : [batchRow(current)];
  let tags: (PlateTag & { url: string })[] | null = null;
  let running = false, generation = 0;
  show('Lote para petshop', `<section id="batch-workspace">
    <p class="hint">Misture formatos e tamanhos. Todas as peças usam as cores atuais do editor. Pausas NFC, materiais ou orientações de impressão diferentes geram placas separadas.</p>
    <p class="batch-colors">${[palette.baseColor, palette.textColor, palette.borderColor, ...(palette.colorMode === 'glyph' ? palette.glyphColors : [])].map(c => `<span><i style="background:${c}"></i>${c}</span>`).join('')} · Mesa ${palette.bed} mm</p>
    <div class="batch-scroll"><table class="pet-table batch-editor"><thead><tr><th>Item</th><th>Pedido</th><th>Nome</th><th>Formato</th><th>Tamanho</th><th>URL NFC / QR</th><th>Preset</th><th></th></tr></thead><tbody id="batch-rows"></tbody></table></div>
    <button class="button quiet" data-batch="add">Adicionar configuração do editor</button>
    <details><summary>Importar lista TXT / CSV</summary><p class="hint">Colunas opcionais após o nome, nesta ordem</p><code>NOME;URL;FORMATO;TAMANHO;PEDIDO</code>
      <textarea id="batch-list" rows="4" placeholder="THOR;;Osso;M;PED-01&#10;LUNA;;Coração;M;PED-02"></textarea>
      <label class="button quiet">Selecionar arquivo<input id="batch-import" type="file" accept=".txt,.csv" hidden></label>
      <button class="button quiet" data-batch="import">Adicionar linhas ao lote</button></details>
    <div class="batch-row"><button class="button primary" data-batch="prepare">Conferir e distribuir nas placas</button>
    <select id="batch-format" aria-label="Arquivos individuais"><option value="none">Só placas 3MF</option><option value="3mf">+ 3MF individuais</option><option value="stl">+ STL individuais</option></select>
    <button class="button primary" data-batch="download" disabled>Baixar lote conferido</button></div>
    <p id="batch-status" role="status"></p><div id="batch-review"></div></section>`);
  const root = document.getElementById('batch-workspace')!;
  const status = root.querySelector<HTMLElement>('#batch-status')!;
  const review = root.querySelector<HTMLElement>('#batch-review')!;
  const downloadButton = root.querySelector<HTMLButtonElement>('[data-batch="download"]')!;
  const renderRows = () => {
    root.querySelector('#batch-rows')!.innerHTML = draft.map((r, i) => `<tr data-row="${i}">
      <td>${String(i + 1).padStart(3, '0')}</td><td><input data-cell="order" aria-label="Pedido ${i + 1}" maxlength="100" value="${esc(r.orderId)}"></td>
      <td><input data-cell="name" aria-label="Nome ${i + 1}" maxlength="24" value="${esc(r.design.name)}"></td>
      <td><select data-cell="shape" aria-label="Formato ${i + 1}">${petShapes.map(s => `<option value="${s}" ${r.design.pet.shape === s ? 'selected' : ''}>${petCatalog[s].label}</option>`).join('')}</select></td>
      <td><select data-cell="size" aria-label="Tamanho ${i + 1}">${['P', 'M'].map(s => `<option ${r.design.pet.size === s ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      <td><input data-cell="url" aria-label="URL ${i + 1}" maxlength="200" value="${esc(r.design.pet.url)}"></td>
      <td><select data-cell="preset" aria-label="Preset ${i + 1}"><option value="">${esc(r.preset || 'Configuração do editor')}</option>${presets.map(p => `<option value="${esc(p.id)}">${esc(p.name)} · ${p.tested ? 'testado' : 'em teste'}</option>`).join('')}</select>
      <small>${r.design.pet.mount === 'ring' ? 'Argola' : 'Passante'} · ${esc(r.material || 'Material do editor')}</small></td>
      <td><button class="text-button" data-remove="${i}" aria-label="Remover item ${i + 1}">Remover</button></td></tr>`).join('');
  };
  const invalidate = () => { generation++; tags = null; downloadButton.disabled = true; review.innerHTML = ''; status.textContent = 'Confira o lote para atualizar as placas.'; };
  renderRows();
  const showReview = (ready: (PlateTag & { url: string })[]) => {
    const plans = planPlates(ready, palette.bed);
    review.innerHTML = `<p class="hint">Vista superior dos envelopes das peças, na posição usada no 3MF. Os números identificam os mesmos itens no manifesto.</p>` + plans.map(plate => {
      const pause = ready[plate.placements[0].index].result.pet.pause;
      const svg = `<svg viewBox="0 0 ${palette.bed} ${palette.bed}" role="img" aria-label="Distribuição de ${plate.file}" class="batch-plate"><rect width="${palette.bed}" height="${palette.bed}" fill="#f7f4ef" stroke="#aaa"/>${plate.placements.map(p => `<g><rect x="${p.x}" y="${palette.bed - p.y - p.height}" width="${p.width}" height="${p.height}" rx="1" fill="${palette.baseColor}" stroke="#333" stroke-width=".3"/><text x="${p.x + p.width / 2}" y="${palette.bed - p.y - p.height / 2}" text-anchor="middle" font-size="3.5" fill="#111" stroke="#fff" stroke-width=".5" paint-order="stroke">${String(p.index + 1).padStart(3, '0')}</text></g>`).join('')}</svg>`;
      return `<article class="batch-plate-card"><h3>${plate.file}</h3><p>Pausa antes da camada ${pause.layer} · 1ª ${pause.firstLayerHeight} mm · demais ${pause.layerHeight} mm</p>${svg}<div class="batch-scroll"><table class="pet-table"><thead><tr><th>Item / pedido</th><th>Pet / formato</th><th>URL</th><th>Letra</th><th>QR</th><th>Conferência</th></tr></thead><tbody>${plate.placements.map(p => {
        const t = ready[p.index], r = t.result;
        return `<tr><td>${String(p.index + 1).padStart(3, '0')} ${esc(t.orderId)}</td><td>${esc(t.name)}<br>${esc(r.pet.label)} ${r.pet.size}</td><td>${esc(t.url || 'Sem URL informada')}</td><td>${r.pet.text.height.toFixed(2)} mm</td><td>${r.pet.qr ? `Gerado · ${r.pet.qr.module.toFixed(2)} mm` : t.qrRequested ? 'OMITIDO' : 'Desligado'}</td><td><details><summary>${r.warnings.length} avisos</summary>${r.warnings.map(w => `<p>${esc(w)}</p>`).join('')}</details></td></tr>`;
      }).join('')}</tbody></table></div></article>`;
    }).join('');
    status.textContent = `${ready.length} peças em ${plans.length} placa(s). Confira URLs, QR e avisos antes de baixar.`;
  };
  root.addEventListener('input', ev => {
    const input = ev.target as HTMLInputElement;
    const index = Number(input.closest<HTMLElement>('[data-row]')?.dataset.row);
    if (!input.dataset.cell || !draft[index]) return;
    const row = draft[index];
    if (input.dataset.cell === 'name') row.design.name = input.value;
    if (input.dataset.cell === 'order') row.orderId = input.value;
    if (input.dataset.cell === 'url') row.design.pet.url = input.value.trim();
    invalidate();
  });
  root.addEventListener('change', async ev => {
    const input = ev.target as HTMLInputElement | HTMLSelectElement;
    try {
      if (input.id === 'batch-import') {
        const file = (input as HTMLInputElement).files?.[0]; if (!file) return;
        if (file.size > 50000) throw Error('Lista maior que 50 KB.');
        root.querySelector<HTMLTextAreaElement>('#batch-list')!.value = await file.text(); input.value = ''; return;
      }
      const index = Number(input.closest<HTMLElement>('[data-row]')?.dataset.row);
      if (!input.dataset.cell || !draft[index]) return;
      const row = draft[index];
      if (input.dataset.cell === 'shape' || input.dataset.cell === 'size') {
        if (input.dataset.cell === 'shape') row.design.pet.shape = input.value as PetShape;
        else row.design.pet.size = input.value as 'P' | 'M';
        row.design.pet.customW = 0; row.design.pet.customH = 0;
        row.preset = row.preset ? `${row.preset.replace(/ · ajustado$/, '')} · ajustado` : '';
      }
      if (input.dataset.cell === 'preset' && input.value) draft[index] = useBatchPreset(row, presets.find(p => p.id === input.value)!);
      invalidate(); renderRows();
    } catch (e) { status.textContent = e instanceof Error ? e.message : String(e); }
  });
  root.addEventListener('click', async ev => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!b) return;
    try {
      if (b.dataset.remove !== undefined) { draft.splice(Number(b.dataset.remove), 1); invalidate(); renderRows(); }
      if (b.dataset.batch === 'add') {
        if (draft.length >= 100) throw Error('Limite de 100 peças por lote.');
        draft.push(batchRow(current)); invalidate(); renderRows();
      }
      if (b.dataset.batch === 'import') {
        const incoming = parseBatch(root.querySelector<HTMLTextAreaElement>('#batch-list')!.value, current);
        if (draft.length + incoming.length > 100) throw Error('Limite de 100 peças por lote.');
        draft.push(...incoming); invalidate(); renderRows();
      }
      if (b.dataset.batch === 'prepare' && !running) {
        invalidate(); running = true; b.disabled = true;
        const token = generation, rows = structuredClone(draft);
        const ready: (PlateTag & { url: string })[] = [], errors: string[] = [];
        try {
          if (!rows.length) throw Error('Adicione uma peça ao lote.');
          for (const [i, row] of rows.entries()) {
            if (generation !== token || !root.isConnected) return;
            status.textContent = `Gerando ${i + 1} de ${rows.length}…`;
            try {
              const d = batchDesign(row, palette);
              const result = await build(d);
              if (result.components !== 1) throw Error('A geometria contém partes desconectadas.');
              ready.push({ name: d.name, url: d.pet.url, result, orderId: row.orderId, preset: row.preset, material: row.material, qrRequested: d.pet.qr });
            } catch (e) { errors.push(`Item ${i + 1} · ${row.design.name} · ${e instanceof Error ? e.message : e}`); }
          }
          if (generation !== token || !root.isConnected) return;
          if (errors.length) { status.textContent = 'Corrija os itens abaixo e confira novamente.'; review.innerHTML = errors.map(e => `<p class="batch-error">${esc(e)}</p>`).join(''); return; }
          showReview(ready); tags = ready; downloadButton.disabled = false;
        } finally { running = false; b.disabled = false; }
      }
      if (b.dataset.batch === 'download' && tags) {
        const format = root.querySelector<HTMLSelectElement>('#batch-format')!.value as 'none' | '3mf' | 'stl';
        download(batchZip(tags, palette.bed, format), `lote-petid-${tags.length}-pecas.zip`, 'application/zip');
      }
    } catch (e) { status.textContent = e instanceof Error ? e.message : String(e); }
  });
}
