import '../../shared/style.css';
import './pet.css';
import { createIcons, Shapes, PawPrint, Type, Nfc, Palette, SlidersHorizontal, Link, Download, Save, FolderOpen, Undo2, Redo2, Maximize, Grid3X3, Camera, ChevronRight, ArrowUpRight, X, Plus, Check, Box, List, Upload, Move3D, FlipHorizontal2, Layers, TriangleAlert, Ruler } from 'lucide';
import { strToU8 } from 'fflate';
import { Viewer } from '../../shared/viewer';
import { download, filename, stl, threeMF } from '../../shared/export';
import { PetEngine } from './engine';
import { nfcLayerInstructions, petCatalog, petShapes, petDesignDefaults, petDefaults, petLimits, validatePetDesign, type PetDesign, type PetParams } from './model';
import type { PetBuildResult } from './geometry';
import { petThumbs } from './thumbs';
import { batchZip, petProjectFile, readPetProject } from './export';

const icons = { Shapes, PawPrint, Type, Nfc, Palette, SlidersHorizontal, Link, Download, Save, FolderOpen, Undo2, Redo2, Maximize, Grid3x3: Grid3X3, Camera, ChevronRight, ArrowUpRight, X, Plus, Check, Box, List, Upload, Move3d: Move3D, FlipHorizontal2, Layers, TriangleAlert, Ruler };
const icon = (n: string) => `<i data-lucide="${n}"></i>`;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const paint = () => createIcons({ icons, attrs: { 'stroke-width': 1.7 } });
const num = (n: number, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
const STORE = 'anvil-petids';

let design: PetDesign = structuredClone(petDesignDefaults), active = 'shape', result: PetBuildResult | null = null;
let version = 0, timer = 0, busy = false, revision = 0, designId = crypto.randomUUID(), flip = false, lastError = '';
const history: PetDesign[] = [], future: PetDesign[] = [];
const engine = new PetEngine();

$('app').innerHTML = `
<aside class="rail"><div class="anvil-mark" aria-label="Anvil"><svg viewBox="0 0 36 36"><path d="M5 8h26l-4 6h-7v7l8 7H8l8-7v-7H9z" fill="currentColor"/></svg></div><div class="rail-line"></div>
<a class="rail-button" href="/keychain/" title="Keychain Studio" aria-label="Keychain Studio">${icon('shapes')}</a>
<a class="rail-button active" href="/petid/" title="Pet ID Studio" aria-label="Pet ID Studio" aria-current="page">${icon('paw-print')}</a>
<button class="rail-button" data-action="presets" title="Meus Pet IDs" aria-label="Meus Pet IDs">${icon('folder-open')}</button><div class="rail-bottom">A<span>02</span></div></aside>
<div class="workspace"><header><div class="brand">ANVIL<span> / </span><span class="brand-sub">FERRAMENTAS</span><span class="standalone">STANDALONE</span></div><div class="header-actions"><span class="local-dot"></span><span>Rufmane Pet ID · NFC integrado</span><button class="icon-button" data-action="help" title="Como usar" aria-label="Como usar">?</button></div></header>
<div class="titlebar"><div><div class="breadcrumb">Ferramentas ${icon('chevron-right')} Pet ID</div><h1>Pet ID Studio<span>.</span></h1><p>Plaquinhas paramétricas com NFC, prontas para a pausa.</p></div><div class="title-actions"><button class="button" data-action="new">${icon('plus')} Novo</button><button class="button quiet" data-action="open">${icon('folder-open')} Abrir projeto</button><button class="button" data-action="save">${icon('save')} Salvar design</button></div></div>
<main><section class="canvas-area"><div class="canvas-heading"><span class="eyebrow">ÁREA DE CRIAÇÃO</span><span class="live-label"><span></span> PRÉVIA 3D</span></div><div id="viewer"></div>
<div class="view-tools"><button class="icon-button" data-action="undo" title="Desfazer" aria-label="Desfazer">${icon('undo-2')}</button><button class="icon-button" data-action="redo" title="Refazer" aria-label="Refazer">${icon('redo-2')}</button><div></div><button class="icon-button" data-action="flip" id="flip-view" title="Virar prévia (frente/verso)" aria-label="Virar prévia" aria-pressed="false">${icon('flip-horizontal-2')}</button><button class="icon-button" data-action="fit" title="Enquadrar" aria-label="Enquadrar">${icon('maximize')}</button><button class="icon-button" data-action="top" title="Vista superior" aria-label="Vista superior">${icon('box')}</button><button class="icon-button" data-action="grid" title="Grade" aria-label="Grade" aria-pressed="true">${icon('grid-3x3')}</button><button class="icon-button" data-action="image" title="Salvar imagem" aria-label="Salvar imagem">${icon('camera')}</button></div>
<div id="build-status" class="build-status" role="status">Preparando a bancada…</div><div class="canvas-bottom"><span>${icon('move-3d')} Prévia na orientação de impressão · use ${icon('flip-horizontal-2')} para ver o outro lado</span><label>Mesa <select id="bed" aria-label="Tamanho da mesa"><option value="180">180 × 180 mm · A1 Mini</option><option value="256">256 × 256 mm</option><option value="300">300 × 300 mm</option></select></label></div></section>
<aside class="editor"><div class="editor-heading"><div><span class="eyebrow">PERSONALIZE</span><h2>Seu Pet ID</h2></div></div>
<nav class="tabs" aria-label="Configurações">${[['shape', 'paw-print', 'Formato'], ['name', 'type', 'Nome'], ['style', 'palette', 'Estilo'], ['mount', 'link', 'Fixação'], ['nfc', 'nfc', 'NFC · QR'], ['tech', 'sliders-horizontal', 'Técnico']].map(([id, ic, l]) => `<button data-tab="${id}" class="${id === active ? 'selected' : ''}" aria-pressed="${id === active}">${icon(ic)}<span>${l}</span></button>`).join('')}</nav>
<div id="controls" class="controls"></div><div class="editor-note">${icon('check')} Geração local. Valores de engenharia são hipóteses de protótipo.</div></aside></main>
<section class="underbar"><div class="dimensions" id="dimensions"><span>DIMENSÕES DO MODELO</span><strong>— × — × — <small>mm</small></strong></div><div class="detail-stat"><span>PRESET</span><strong id="preset-stat">—</strong></div><div class="detail-stat"><span>VOLUME SÓLIDO</span><strong id="volume">— <small>cm³</small></strong></div><button class="button quiet batch-button" data-action="batch">${icon('list')} Lote para petshop</button><button class="button primary export-button" data-action="export" id="export-button" disabled>${icon('download')} Exportar modelo ${icon('arrow-up-right')}</button></section>
<section class="starter"><div><span class="eyebrow">UM PONTO DE PARTIDA</span><h3>Comece com um estilo</h3></div><div class="style-cards" id="style-cards"></div></section>
<footer><span>ANVIL <b>PET ID STUDIO</b></span><span>Rufmane Forge · PET-01 a PET-06</span><span>v0.1 · mm</span></footer></div>
<dialog id="modal"><div id="modal-content"></div></dialog><div id="toast" role="status"></div><input type="file" id="project-file" accept=".json,application/json" hidden><input type="file" id="batch-file" accept=".csv,.txt,text/plain,text/csv" hidden>`;
const viewer = new Viewer($('viewer'));

// ---------- Estilos prontos ----------
const styles: { name: string; caption: string; patch: Partial<Omit<PetDesign, 'pet'>> & { pet: Partial<PetParams> } }[] = [
  { name: 'Clássica', caption: 'Embutido · 2 cores', patch: { font: 'nunito', colorMode: 'text', pet: { textMode: 'flush', effect: 'straight', icon: 'none', border: 'none', edgeStyle: 'round' } } },
  { name: 'Moldura', caption: 'Borda + pata · 3 cores', patch: { font: 'nunito', colorMode: 'text', pet: { textMode: 'flush', effect: 'straight', icon: 'paw', iconPosition: 'above', iconColor: 'border', border: 'inlay', edgeStyle: 'round' } } },
  { name: 'Festiva', caption: 'Arco + estrelas', patch: { font: 'nunito', colorMode: 'text', pet: { textMode: 'flush', effect: 'arch', arch: 40, icon: 'star', iconPosition: 'both', iconColor: 'border', border: 'none' } } },
  { name: 'Relevo', caption: 'Nome e borda em relevo', patch: { font: 'montserrat', colorMode: 'text', pet: { textMode: 'raised', effect: 'straight', icon: 'none', border: 'raised', edgeStyle: 'chamfer' } } },
  { name: 'Gravada', caption: 'Uma cor · sem AMS', patch: { font: 'nunito', colorMode: 'text', pet: { textMode: 'engraved', effect: 'straight', icon: 'bone', iconPosition: 'above', border: 'groove', edgeStyle: 'round' } } },
];
const stylePatch = (i: number) => { const s = styles[i].patch; return { ...s, pet: { ...s.pet } }; };
function renderStyles() {
  const ring = design.pet.mount === 'ring', d = petThumbs[ring ? 'ring' : 'strap'][design.pet.shape];
  $('style-cards').innerHTML = styles.map((s, i) => `<button class="style-card" data-style="${i}"><svg viewBox="0 0 40 44" style="width:44px;height:44px"><path d="${d}" fill="${design.baseColor}" stroke="#1C2020" stroke-width=".8" fill-rule="evenodd"/>${s.patch.pet.border && s.patch.pet.border !== 'none' ? `<path d="${d}" fill="none" stroke="${design.borderColor}" stroke-width="1.2" transform="translate(4 4.4) scale(.8)"/>` : ''}<text x="20" y="25" font-size="7" font-weight="800" text-anchor="middle" fill="${s.patch.pet.textMode === 'engraved' ? '#00000066' : design.textColor}" font-family="sans-serif">ABC</text></svg><div><strong>${s.name}</strong><small>${s.caption}</small></div>${icon('arrow-up-right')}</button>`).join('');
  paint();
}

// ---------- Controles ----------
const pet = design.pet;
function seg(key: keyof PetParams, items: [string, string][]) {
  return `<div class="segmented">${items.map(([v, l]) => `<button data-pet="${key}" data-value="${v}" class="${String(design.pet[key]) === v ? 'selected' : ''}" aria-pressed="${String(design.pet[key]) === v}">${l}</button>`).join('')}</div>`;
}
function field(key: keyof typeof petLimits, label: string, step = .05, unit = 'mm') {
  const [min, max] = petLimits[key];
  return `<label class="pet-num">${label} (${unit})<input type="number" data-petnum="${key}" min="${min}" max="${max}" step="${step}" value="${design.pet[key]}"></label>`;
}
function toggle(key: keyof PetParams, label: string) {
  return `<label class="toggle-row">${label}<input type="checkbox" data-pettoggle="${key}" ${design.pet[key] ? 'checked' : ''}><span class="switch"></span></label>`;
}
function renderControls() {
  const p = design.pet, ring = p.mount === 'ring';
  let html = '';
  if (active === 'shape') html = `<div class="field-label">Formato <span>8 TEMPLATES · 6 PENDENTES</span></div>
    <div class="shape-options pet-shapes">${petShapes.map(s => `<button data-pet="shape" data-value="${s}" class="${p.shape === s ? 'selected' : ''}"><svg viewBox="0 0 40 44"><path d="${petThumbs[ring ? 'ring' : 'strap'][s]}"/></svg>${petCatalog[s].label}<small>${petCatalog[s].code} · ${petCatalog[s].w}×${petCatalog[s].h}</small></button>`).join('')}</div>
    <div class="field-label">Tamanho</div>${seg('size', [['P', `P · ${Math.round(p.scaleP * 100)}%`], ['M', 'M · catálogo']])}
    <p class="hint">O tamanho altera o contorno, mas não o furo, a cavidade do NFC nem as paredes. Se o P não comportar o inlay, o gerador bloqueia e informa o envelope mínimo.</p>
    <div class="field-label">Fixação</div>${seg('mount', [['ring', 'Argola'], ['strap', 'Passante']])}${!ring ? seg('strapDir', [['vertical', 'Fita vertical'], ['horizontal', 'Fita horizontal']]) : ''}
    ${p.customW ? `<div class="info-card">${icon('ruler')} Envelope personalizado: ${num(p.customW)} × ${num(p.customH)} mm. <button class="text-button" data-action="clear-custom">Voltar ao catálogo</button></div>` : ''}`;
  if (active === 'name') html = `<label class="field-label" for="pet-name">Nome do pet <span>/ QUEBRA A LINHA</span></label>
    <input id="pet-name" class="pet-input pet-name ${p.uppercase ? '' : 'keep'}" maxlength="24" value="${esc(design.name)}" autocomplete="off" spellcheck="false">
    <div class="pet-grid">${field('textMax', 'Altura desejada', .1)}${field('textMin', 'Altura mínima', .1)}</div>
    <button class="button quiet" data-petset="textMin" data-value="${petLimits.textMin[0]}" ${p.textMin === petLimits.textMin[0] ? 'disabled' : ''}>Reduzir para caber</button>
    <p class="hint">O nome usa a altura desejada quando há espaço. “Reduzir para caber” permite diminuir a letra até ${num(petLimits.textMin[0])} mm. Para usar duas linhas, digite Bacho/quinho.</p>
    ${toggle('uppercase', 'Caixa alta')}
    <label class="field-label" for="pet-font">Tipografia</label><select id="pet-font" data-dselect="font">${[['nunito', 'Nunito ExtraBold · padrão da linha'], ['montserrat', 'Montserrat Bold · geométrica'], ['script', 'Lobster Two · cursiva']].map(([v, l]) => `<option value="${v}" ${design.font === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <div class="field-label">Acabamento do nome</div>${seg('textMode', [['flush', 'Embutido · cor'], ['raised', 'Relevo'], ['engraved', 'Gravado']])}
    ${!ring && p.textMode === 'raised' ? '<p class="hint">No passante a face fica na mesa: o relevo vira embutido.</p>' : ''}
    <div class="field-label">Disposição</div>${seg('effect', [['straight', 'Reto'], ['arch', 'Arco']])}
    <div class="pet-grid">${p.effect === 'arch' ? field('arch', 'Curvatura', 5, '% da letra') : ''}${field('textOffset', 'Deslocar na vertical', .25)}${field('textSpacing', 'Espaçamento', .05)}${field('textDepth', 'Profundidade/relevo', .04)}</div>
    <div class="field-label">Ícone</div>${seg('icon', [['none', 'Nenhum'], ['paw', 'Pata'], ['heart', 'Coração'], ['star', 'Estrela'], ['bone', 'Osso']])}
    ${p.icon !== 'none' ? `<div class="field-label">Posição do ícone</div>${seg('iconPosition', [['before', 'Antes'], ['after', 'Depois'], ['both', 'Ambos'], ['above', 'Acima']])}<div class="field-label">Cor do ícone</div>${seg('iconColor', [['text', 'Cor do nome'], ['border', 'Cor de destaque']])}` : ''}`;
  if (active === 'style') html = `<div class="field-label">Cores</div><div class="color-fields">${[['baseColor', 'Corpo'], ['textColor', 'Nome e QR'], ['borderColor', 'Destaque · borda e ícone']].map(([k, l]) => `<label><input type="color" data-color="${k}" value="${design[k as 'baseColor']}"><span>${l}<small>${design[k as 'baseColor']}</small></span></label>`).join('')}</div>
    <div class="field-label">Cor do nome</div><div class="segmented">${[['text', 'Uma cor'], ['glyph', 'Por letra']].map(([v, l]) => `<button data-dkey="colorMode" data-value="${v}" class="${design.colorMode === v ? 'selected' : ''}">${l}</button>`).join('')}</div>
    ${design.colorMode === 'glyph' ? `<div class="field-label">Paleta alternada <span>ATÉ 4</span></div><div class="palette-inputs">${design.glyphColors.map((c, i) => `<input type="color" data-glyph="${i}" value="${c}" aria-label="Cor ${i + 1}">`).join('')}${design.glyphColors.length < 4 ? '<button class="text-button" data-action="glyph-add">+ cor</button>' : ''}${design.glyphColors.length > 1 ? '<button class="text-button" data-action="glyph-remove">− cor</button>' : ''}</div>` : ''}
    <div class="field-label">Combinações de alto contraste</div><div class="palette-options">${[['#E7E1DA', '#1C2020', '#903B28'], ['#1C2020', '#E7E1DA', '#903B28'], ['#F4F1EA', '#903B28', '#1C2020'], ['#903B28', '#F4F1EA', '#1C2020'], ['#F5C400', '#1C2020', '#1C2020'], ['#2F5D8A', '#F4F1EA', '#F5C400']].map(cs => `<button data-palette="${cs.join(',')}" aria-label="Paleta ${cs.join(' ')}">${cs.map(c => `<span style="background:${c}"></span>`).join('')}</button>`).join('')}</div>
    <div class="field-label">Borda decorativa</div>${seg('border', [['none', 'Sem'], ['inlay', 'Embutida · cor'], ['raised', 'Relevo'], ['groove', 'Gravada']])}
    ${p.border !== 'none' ? `<div class="pet-grid">${field('borderWidth', 'Largura', .1)}${field('borderInset', 'Distância da borda', .1)}</div>` : ''}
    <div class="field-label">Aresta da peça</div>${seg('edgeStyle', [['round', 'Arredondada'], ['chamfer', 'Chanfrada'], ['flat', 'Reta']])}
    <div class="pet-grid">${field('edgeRadius', 'Raio/chanfro (argola)', .1)}${field('frontChamfer', 'Chanfro frontal (passante)', .05)}</div>
    <div class="info-card">${icon('palette')} O AMS Lite tem 4 posições: corpo, nome, destaque e uma cor extra para o modo por letra. Com corpo escuro e nome claro, o QR inverte a polaridade para manter os módulos escuros.</div>`;
  if (active === 'mount') html = ring
    ? `<div class="field-label">Argola</div>${seg('mount', [['ring', 'Argola'], ['strap', 'Passante']])}
      <div class="pet-grid">${field('hole', 'Furo Ø', .1)}${field('ligament', 'Ligamento', .1)}</div>
      <p class="hint">Meça a argola real. O ligamento é o material mínimo entre o furo e qualquer borda; a cavidade do NFC nunca entra nessa região.</p>
      <div class="info-card">${icon('triangle-alert')} Não usar como ponto de ancoragem da guia. Para gatos, use coleira com fecho de segurança.</div>`
    : `<div class="field-label">Passante</div>${seg('mount', [['ring', 'Argola'], ['strap', 'Passante']])}
      <div class="field-label">Sentido da fita</div>${seg('strapDir', [['vertical', 'Vertical · peitoral'], ['horizontal', 'Horizontal · coleira']])}
      <div class="field-label">Largura da fita (B)</div><div class="segmented">${[10, 15, 20, 25, 30, 40].map(v => `<button data-petset="strapW" data-value="${v}" class="${p.strapW === v ? 'selected' : ''}">${v}</button>`).join('')}</div>
      <div class="pet-grid">${field('strapW', 'Largura medida B', .5)}${field('strapT', 'Espessura medida E', .1)}${field('strapClearSide', 'Folga lateral total', .05)}${field('strapClearV', 'Folga vertical', .05)}${field('loopWall', 'Parede lateral', .1)}${field('bridgeT', 'Ponte', .1)}</div>
      <p class="hint">Canal útil = B + folga lateral; altura útil = E + folga vertical. Meça a fita real e a passagem pela fivela: se ela não passar, a fita precisa ser desmontável.</p>
      <div class="field-label">Se a fita não couber atrás da tag</div>${seg('strapFit', [['grow', 'Ampliar tag'], ['rails', 'Trilhos'], ['block', 'Bloquear']])}
      <p class="hint">${p.strapFit === 'grow' ? 'Aumenta o envelope até o passante caber, mantendo a proporção.' : p.strapFit === 'rails' ? 'Mantém a tag e cria uma moldura maior que ela, com trilhos que saem da mesa. Ideal para cães gigantes com tag discreta.' : 'Gera erro e informa o envelope mínimo.'}</p>`;
  if (active === 'nfc') html = `<label class="field-label" for="pet-url">URL do perfil <span>NFC + QR</span></label>
    <input id="pet-url" class="pet-input" maxlength="200" placeholder="https://rfmn.cc/AB12C3" value="${esc(p.url)}" spellcheck="false">
    <p class="hint">Use uma URL HTTPS curta com ID opaco. Domínio curto + ID em MAIÚSCULAS ativa o modo alfanumérico do QR e cabe na versão 1.</p>
    <div class="field-label">Símbolo NFC <span>“APROXIME AQUI”</span></div>${seg('nfcIcon', [['front', 'Frente'], ['back', 'Verso · ao lado do QR'], ['none', 'Nenhum']])}
    ${p.nfcIcon === 'front' || (p.nfcIcon === 'back' && !ring) ? `<div class="field-label">Posição na frente</div>${seg('nfcFrontPos', [['auto', 'Automática'], ['above', 'Acima'], ['side', 'Ao lado'], ['below', 'Abaixo']])}
      <p class="hint">${p.nfcFrontPos === 'auto' ? 'Usa o espaço livre: tenta acima do nome, depois ao lado e abaixo, sem diminuir o nome. Com argola, o furo costuma ocupar o espaço de cima.' : 'Posição fixa: o símbolo entra no bloco do nome, que diminui se for preciso.'}</p>` : ''}
    ${p.nfcIcon !== 'none' ? `<div class="pet-grid">${field('nfcIconSize', 'Altura do símbolo', .5)}</div>` : ''}
    ${p.nfcIcon === 'back' && !ring ? '<p class="hint">No passante o verso fica coberto pela fita: o símbolo vai para a frente.</p>' : ''}
    ${toggle('qr', 'Gravar QR no verso')}${!ring ? '<p class="hint">Indisponível no passante: o verso fica coberto pela fita.</p>' : ''}
    <div class="pet-grid">${field('qrModule', 'Módulo preferido', .05)}${field('qrMinModule', 'Módulo mínimo', .05)}</div>
    <div class="field-label">Correção de erro</div>${seg('qrEcc', [['L', 'L · 7%'], ['M', 'M · 15%'], ['Q', 'Q · 25%']])}
    <div class="field-label">Inlay NFC</div>${seg('tagShape', [['rect', 'Retangular'], ['round', 'Redondo']])}
    <div class="pet-grid">${field('tagW', p.tagShape === 'round' ? 'Diâmetro' : 'Largura', .1)}${p.tagShape === 'round' ? '' : field('tagH', 'Altura', .1)}${field('tagT', 'Espessura (com chip)', .05)}${field('clearXY', 'Folga XY por lado', .05)}${field('clearZ', 'Folga Z total', .04)}</div>
    <p class="hint">Meça o inlay completo, incluindo adesivo e saliência do chip. Inlays menores reduzem a peça, mas também o alcance de leitura: teste em Android e iOS.</p>`;
  if (active === 'tech') html = `<div class="pet-grid">${field('thickness', 'Espessura (argola)', .04)}${field('floor', 'Fundo sob o inlay', .04)}${field('cover', 'Cobertura mínima', .04)}${field('cavityMargin', 'Margem da cavidade', .1)}${field('textMargin', 'Margem do nome', .1)}${field('qrDepth', 'Profundidade do QR', .04)}${field('firstLayer', '1ª camada', .02)}${field('layerHeight', 'Altura de camada', .02)}${field('scaleP', 'Escala do P', .01, '×')}</div>
    <div class="field-label">Envelope personalizado (revisão técnica)</div><div class="pet-grid">${field('customW', 'Largura (0 = catálogo)', .5)}${field('customH', 'Altura (0 = catálogo)', .5)}</div>
    <p class="hint">Tudo é alinhado à grade de camadas para que a cavidade feche exatamente numa camada e a pausa caia no lugar certo.</p>`;
  $('controls').innerHTML = html + '<div id="report" class="pet-report"></div>'; renderReport(); renderStyles(); paint();
}

function renderReport() {
  const r = result;
  if (!r) {
    const m = /Envelope mínimo(?: estimado)?: ([\d,]+) × ([\d,]+)/.exec(lastError);
    $('report').innerHTML = lastError ? `<h4>VALIDAÇÃO</h4><ul><li class="bad"><b>✗</b><span>${esc(lastError)}</span></li></ul>${m ? `<button class="button quiet full pet-fix" data-action="use-min" data-w="${m[1]}" data-h="${m[2]}">${icon('ruler')} Usar ${m[1]} × ${m[2]} mm (arredondado)</button>` : ''}` : '';
    paint(); return;
  }
  const P = r.pet;
  $('report').innerHTML = `<div class="pet-pause"><span>INSERÇÃO DO NFC</span><strong>Pause antes da camada ${P.pause.layer}</strong>${nfcLayerInstructions(P.pause)}${P.faceDown ? ' Imprima com o nome na mesa.' : ''}</div>
    <h4>VALIDAÇÃO GEOMÉTRICA</h4><ul>${P.checks.map(c => `<li class="${c.ok ? 'ok' : 'bad'}"><b>${c.ok ? '✓' : '✗'}</b><span>${esc(c.label)}</span></li>`).join('')}</ul>`;
}

function toast(m: string) { $('toast').textContent = m; $('toast').classList.add('visible'); setTimeout(() => $('toast').classList.remove('visible'), 4000); }
function update(patch: Partial<Omit<PetDesign, 'pet'>> & { pet?: Partial<PetParams> }, render = false) {
  history.push(structuredClone(design)); if (history.length > 60) history.shift(); future.length = 0;
  design = { ...design, ...patch, pet: { ...design.pet, ...(patch.pet ?? {}) } };
  if (render) renderControls(); schedule();
}
function schedule() {
  const token = ++version; result = null; ($('export-button') as HTMLButtonElement).disabled = true;
  $('build-status').textContent = 'Atualizando geometria…'; $('build-status').className = 'build-status loading';
  clearTimeout(timer); timer = window.setTimeout(() => void rebuild(token), 200);
}
async function rebuild(token: number) {
  try {
    const built = await engine.build(structuredClone(design));
    if (token !== version) return;
    result = built; lastError = '';
    if (built.pet.faceDown !== flip) { flip = built.pet.faceDown; viewer.setFlip(flip); $('flip-view').setAttribute('aria-pressed', String(flip)); }
    viewer.show(built, design.bed);
    $('dimensions').innerHTML = `<span>DIMENSÕES DO MODELO</span><strong>${built.size.map(n => num(n)).join(' × ')} <small>mm</small></strong>`;
    $('preset-stat').textContent = `${built.pet.code} ${built.pet.size} · ${built.pet.mount === 'ring' ? 'argola' : 'passante'}`;
    $('volume').innerHTML = `${num(built.volume / 1000, 2)} <small>cm³</small>`;
    $('build-status').textContent = built.warnings.join(' ');
    $('build-status').className = `build-status ${built.warnings.length > 1 ? 'warning' : ''}`;
    ($('export-button') as HTMLButtonElement).disabled = false;
  } catch (e) {
    if (token !== version) return;
    lastError = e instanceof Error ? e.message : String(e);
    $('build-status').textContent = lastError; $('build-status').className = 'build-status error'; $('preset-stat').textContent = 'Requer ajuste';
  }
  renderReport();
}

function modal(title: string, content: string) {
  $('modal-content').innerHTML = `<div class="modal-title"><div><span class="eyebrow">ANVIL PET ID STUDIO</span><h2>${title}</h2></div><button data-action="close" class="icon-button" aria-label="Fechar">${icon('x')}</button></div>${content}`;
  paint(); ($('modal') as HTMLDialogElement).showModal();
}
const close = () => ($('modal') as HTMLDialogElement).close();
const exportName = () => filename(`${result?.pet.code ?? 'PET'}-${design.name}`);

function exportModal() {
  if (!result) return;
  modal('Pronto para o fatiador', `<p class="modal-sub">${esc(result.pet.code)} ${esc(result.pet.label)} · ${esc(result.pet.text.value)}</p>
  <div class="info-card">${esc(result.warnings.join(' '))}</div>
  <div class="export-options"><button data-format="3mf">${icon('layers')}<span><strong>Modelo 3MF <em>RECOMENDADO</em></strong><small>Corpo, nome e QR como regiões de cor.</small></span>${icon('arrow-up-right')}</button>
  <button data-format="stl">${icon('box')}<span><strong>Modelo STL</strong><small>Peça unificada, sem cores.</small></span>${icon('arrow-up-right')}</button>
  <button data-format="json">${icon('save')}<span><strong>Projeto editável</strong><small>Parâmetros, revisão e hash.</small></span>${icon('arrow-up-right')}</button></div>
  <p class="hint">${nfcLayerInstructions(result.pet.pause)} No Bambu Studio, programe a pausa antes da camada ${result.pet.pause.layer} (Z ${num(result.pet.pause.z, 2)} mm) e use as alturas de camada do projeto.</p>`);
}
function batchModal() {
  modal('Lote para petshop', `<p class="modal-sub">Um pet por linha: <code>NOME</code> ou <code>NOME;URL</code>. Até 100 peças com o preset atual.</p>
  <label class="field-label" for="batch-names">Lista</label><textarea id="batch-names" rows="8" placeholder="THOR;https://rfmn.cc/AB12C3&#10;LUNA;https://rfmn.cc/QW98ZX">${esc(design.batch)}</textarea>
  <div class="batch-row"><button class="button quiet" data-action="import-batch">${icon('upload')} Importar TXT / CSV</button><select id="batch-format" aria-label="Arquivos individuais"><option value="none">Só placas 3MF</option><option value="3mf">+ 3MF individuais</option><option value="stl">+ STL individuais</option></select></div>
  <p id="batch-status" class="hint" role="status">O ZIP traz placas 3MF da mesa selecionada (uma pausa por placa), manifesto CSV e instruções.</p>
  <button class="button primary full" data-action="run-batch">${icon('download')} Gerar e baixar lote</button>`);
}
async function runBatch() {
  if (busy) return;
  const lines = ($('batch-names') as HTMLTextAreaElement).value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!lines.length || lines.length > 100) { $('batch-status').textContent = 'Informe de 1 a 100 linhas.'; return; }
  busy = true; const snap = structuredClone(design), fmt = ($('batch-format') as HTMLSelectElement).value as 'none' | '3mf' | 'stl';
  design.batch = lines.join('\n');
  const tags: { name: string; url: string; result: PetBuildResult }[] = [], errors: string[] = [];
  try {
    for (const [i, line] of lines.entries()) {
      const [name, url = ''] = line.split(/[;\t]/).map(s => s.trim().replace(/^"(.*)"$/, '$1'));
      $('batch-status').textContent = `Gerando ${i + 1} de ${lines.length}: ${name}`;
      if (snap.pet.qr && !url) { errors.push(`${name}: sem URL para o QR`); continue; }
      try { tags.push({ name, url, result: await engine.build({ ...snap, name, pet: { ...snap.pet, url: url || snap.pet.url } }) }); }
      catch (e) { errors.push(`${name}: ${e instanceof Error ? e.message : e}`); }
    }
    if (errors.length) { $('batch-status').textContent = `Lote não gerado. Corrija: ${errors.slice(0, 4).join(' · ')}${errors.length > 4 ? ` (+${errors.length - 4})` : ''}`; return; }
    const dims = new Set(tags.map(t => `${t.result.pet.pause.z}`));
    if (dims.size > 1) toast('Atenção: pausas diferentes no lote; confira o manifesto.');
    download(batchZip(tags, design.bed, fmt), `lote-${filename(tags[0].result.pet.code)}-${tags.length}-pecas.zip`, 'application/zip');
    $('batch-status').textContent = `${tags.length} peças geradas.`;
  } finally { busy = false; }
}
async function save() {
  const p = await petProjectFile(design, revision + 1, designId);
  try { const s = JSON.parse(localStorage.getItem(STORE) || '[]'); s.push(p); localStorage.setItem(STORE, JSON.stringify(s.slice(-40))); } catch { /* armazenamento indisponível */ }
  revision++; download(strToU8(JSON.stringify(p, null, 2)), `${exportName()}.petid.json`, 'application/json'); toast('Design salvo.');
}
function presets() {
  let saved: Awaited<ReturnType<typeof petProjectFile>>[] = [];
  try { saved = JSON.parse(localStorage.getItem(STORE) || '[]'); } catch { /* vazio */ }
  modal('Meus Pet IDs', saved.length ? `<div class="export-options">${saved.map((s, i) => `<button data-saved="${i}">${icon('paw-print')}<span><strong>${esc(s.parameters.name)} · ${esc(petCatalog[s.parameters.pet.shape]?.code ?? '')}</strong><small>Revisão ${s.revision} · ${new Date(s.createdAt).toLocaleString('pt-BR')}</small></span>${icon('arrow-up-right')}</button>`).reverse().join('')}</div>` : '<p class="hint">Nenhum design salvo neste navegador.</p>');
}
function restore(p: unknown) { const d = validatePetDesign(p); update({ ...d, pet: d.pet }, true); ($('bed') as HTMLSelectElement).value = String(design.bed); }

document.addEventListener('click', async ev => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!b) return;
  try {
    if (b.dataset.tab) { active = b.dataset.tab; document.querySelectorAll<HTMLElement>('[data-tab]').forEach(e => { e.classList.toggle('selected', e.dataset.tab === active); e.setAttribute('aria-pressed', String(e.dataset.tab === active)); }); renderControls(); }
    if (b.dataset.pet) {
      const extra: Partial<PetParams> = b.dataset.pet === 'shape' || b.dataset.pet === 'size' ? { customW: 0, customH: 0 } : {};
      // Ao trocar o tipo de inlay, sugere a medida usual (20 × 10 ↔ Ø15) se o valor ainda for o padrão do outro tipo.
      if (b.dataset.pet === 'tagShape' && b.dataset.value === 'round' && design.pet.tagW === 20) extra.tagW = 15;
      if (b.dataset.pet === 'tagShape' && b.dataset.value === 'rect' && design.pet.tagW === 15) extra.tagW = 20;
      update({ pet: { [b.dataset.pet]: b.dataset.value, ...extra } as Partial<PetParams> }, true);
    }
    if (b.dataset.dkey) update({ [b.dataset.dkey]: b.dataset.value } as Partial<PetDesign>, true);
    if (b.dataset.petset) update({ pet: { [b.dataset.petset]: Number(b.dataset.value) } }, true);
    if (b.dataset.palette) { const [baseColor, textColor, borderColor] = b.dataset.palette.split(','); update({ baseColor, textColor, borderColor }, true); }
    if (b.dataset.style) update(stylePatch(Number(b.dataset.style)), true);
    if (b.dataset.format && result) {
      if (b.dataset.format === '3mf') download(threeMF(result, `${result.pet.code} ${design.name}`), `${exportName()}.3mf`, 'model/3mf');
      if (b.dataset.format === 'stl') download(stl(result.solid), `${exportName()}.stl`, 'model/stl');
      if (b.dataset.format === 'json') await save();
    }
    if (b.dataset.saved) { const s = JSON.parse(localStorage.getItem(STORE) || '[]')[Number(b.dataset.saved)]; restore(await readPetProject(JSON.stringify(s))); designId = s.designId; revision = s.revision; close(); }
    switch (b.dataset.action) {
      case 'new': designId = crypto.randomUUID(); revision = 0; update(structuredClone({ ...petDesignDefaults, pet: { ...petDefaults } }), true); break;
      case 'undo': { const prev = history.pop(); if (prev) { future.push(structuredClone(design)); design = prev; renderControls(); schedule(); } break; }
      case 'redo': { const next = future.pop(); if (next) { history.push(structuredClone(design)); design = next; renderControls(); schedule(); } break; }
      case 'flip': flip = !flip; viewer.setFlip(flip); b.setAttribute('aria-pressed', String(flip)); break;
      case 'fit': viewer.fit(); break; case 'top': viewer.top(); break; case 'image': viewer.screenshot(); break;
      case 'grid': b.setAttribute('aria-pressed', String(viewer.toggleGrid())); break;
      case 'use-min': { const w = Math.ceil(Number(b.dataset.w!.replace(',', '.')) * 2) / 2, h = Math.ceil(Number(b.dataset.h!.replace(',', '.')) * 2) / 2; update({ pet: { customW: w, customH: h } }, true); toast(`Envelope ${num(w)} × ${num(h)} mm aplicado (aba Técnico).`); break; }
      case 'glyph-add': update({ glyphColors: [...design.glyphColors, ['#2F5D8A', '#F5C400', '#3B7A4A'][design.glyphColors.length % 3]] }, true); break;
      case 'glyph-remove': update({ glyphColors: design.glyphColors.slice(0, -1) }, true); break;
      case 'clear-custom': update({ pet: { customW: 0, customH: 0 } }, true); break;
      case 'save': await save(); break; case 'presets': presets(); break; case 'open': $('project-file').click(); break;
      case 'export': exportModal(); break; case 'batch': batchModal(); break; case 'run-batch': await runBatch(); break;
      case 'import-batch': $('batch-file').click(); break; case 'close': close(); break;
      case 'help': modal('Como usar', `<ol class="help-list"><li><strong>Formato e fixação.</strong> Escolha um dos seis contornos, o tamanho e argola ou passante vertical.</li><li><strong>Nome e NFC.</strong> Digite o nome; informe a URL do perfil (a mesma gravada no inlay) e, se couber, ative o QR.</li><li><strong>Valide.</strong> O painel mostra margens, cobertura, altura da letra e a camada da pausa.</li><li><strong>Exporte.</strong> 3MF individual ou lote com placas prontas para a mesa e manifesto do pedido.</li></ol>`); break;
    }
  } catch (e) { toast(e instanceof Error ? e.message : String(e)); }
});
document.addEventListener('input', ev => {
  const i = ev.target as HTMLInputElement;
  if (i.id === 'pet-name') { update({ name: i.value }); return; }
  if (i.id === 'pet-url') { update({ pet: { url: i.value.trim() } }); return; }
  if (i.dataset.petnum) {
    if (!i.value || !i.validity.valid) return;
    const value = Number(i.value);
    const patch: Partial<PetParams> = { [i.dataset.petnum]: value };
    if (i.dataset.petnum === 'textMax' && value < design.pet.textMin) patch.textMin = value;
    update({ pet: patch });
  }
  if (i.dataset.color) update({ [i.dataset.color]: i.value });
  if (i.dataset.glyph) { const g = [...design.glyphColors]; g[Number(i.dataset.glyph)] = i.value; update({ glyphColors: g }); }
});
document.addEventListener('change', async ev => {
  const i = ev.target as HTMLInputElement;
  try {
    if (i.dataset.dselect) update({ [i.dataset.dselect]: i.value } as Partial<PetDesign>, true);
    if (i.dataset.pettoggle) update({ pet: { [i.dataset.pettoggle]: i.checked } }, true);
    if (i.dataset.color || i.dataset.petnum) renderControls();
    if (i.id === 'bed') update({ bed: Number(i.value) });
    if (i.id === 'project-file' && i.files?.[0]) { if (i.files[0].size > 2e6) throw Error('Projeto maior que 2 MB.'); restore(await readPetProject(await i.files[0].text())); designId = crypto.randomUUID(); revision = 0; i.value = ''; toast('Projeto aberto.'); }
    if (i.id === 'batch-file' && i.files?.[0]) { if (i.files[0].size > 50000) throw Error('Lista muito grande.'); ($('batch-names') as HTMLTextAreaElement).value = (await i.files[0].text()).replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).slice(0, 100).join('\n'); i.value = ''; }
  } catch (e) { toast(e instanceof Error ? e.message : String(e)); i.value = ''; }
});
void pet;
($('bed') as HTMLSelectElement).value = String(design.bed);
renderControls(); paint(); schedule();
