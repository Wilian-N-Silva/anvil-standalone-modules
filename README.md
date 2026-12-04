# Anvil Standalone Modules

Ferramentas locais para gerar modelos de impressão 3D.

- Keychain Studio em /keychain/ gera chaveiros com texto, SVG ou PNG.
- Pet ID Studio em /petid/ gera plaquinhas com nome, cavidade NFC, símbolo de aproximação e QR opcional.
- shared/ contém fontes, visualizador, estilos e exportação utilizados pelos dois módulos.

## Executar

Requer Node.js 22.12 ou superior. Execute na raiz do projeto.

```sh
npm ci
npm run dev
```

Abra o endereço informado pelo Vite e escolha a ferramenta pela barra lateral.
A página inicial abre Keychain Studio. Ambos funcionam no mesmo servidor.

## Validar e compilar

```sh
npm test
npm run build
npm run preview
```

O build gera a pasta dist, pronta para hospedagem estática.
A geração usa o navegador. Os projetos editáveis podem ser salvos em arquivos JSON.
As cópias salvas no navegador dependem do endereço e da porta utilizados.

## Impressão

Abra os arquivos STL ou 3MF no fatiador e configure a impressora e os filamentos.
O 3MF exporta geometria e cores. Configure o perfil de camadas no fatiador.
No Pet ID, as camadas indicadas usam as alturas configuradas na aba Técnico.
Confira a primeira camada que cobre o NFC e programe a pausa antes dela.
Valide encaixe, resistência e leitura NFC/QR em amostras impressas.

## Origem

Consolida keychain-studio-standalone (d37d094) e petid-studio-standalone (231698a),
incluindo a atualização do símbolo NFC entregue no patch26120301.

## Auditoria da integração

Comparação dos fontes confirmou que o motor do Keychain coincide nas duas bases.
Foram incorporadas a navegação entre módulos e a visualização do verso.

Correções verificadas por testes:
- Projetos Pet ID antigos preservam a ausência do símbolo NFC.
- O tamanho escolhido para o símbolo no verso é respeitado.
- O QR preserva a matriz de módulos em corpos escuros.
- Nomes repetidos no lote são associados às placas pela posição no lote.

A suíte cobre geometria, exportação e fluxo do editor. Quatro testes herdados
estão marcados como ignorados. Homologação física depende das impressões de teste.


### Logo como corpo do chaveiro

Na aba Logo, importe um SVG e ative “Usar o logo como corpo · sem base”. A argola acompanha a geometria do SVG; as regiões partem da mesa e recebem a espessura mínima mais a altura adicional configurada. Ajuste por região ou aplique uma altura a todas as regiões da mesma cor. Vazio restaura o relevo automático. Com a base ativada, margem 0 elimina a borda externa. Regiões desconectadas são sinalizadas; o modo kit requer uma base para os encaixes. As regiões disponíveis seguem as formas vetoriais do arquivo, sem separar automaticamente elementos dentro de um único caminho SVG.

### Produção no Pet ID

Presets de produção guardam dimensões, montagem, NFC, material e observações; a marcação de teste físico é preenchida pelo usuário. Exporte os presets em JSON para manter uma cópia. Compare nomes em uma ou duas linhas e confira a altura real e a orientação no editor.

O lote permite misturar formatos e tamanhos usando a mesma paleta do editor. Importe `NOME;URL;FORMATO;TAMANHO;PEDIDO` ou edite a tabela. A conferência mostra as placas, URLs, QR gerados/omitidos e avisos antes do download. Pausas NFC, orientações e materiais incompatíveis ficam em placas separadas. O ZIP inclui placas 3MF, manifesto CSV, instruções por placa e, opcionalmente, arquivos individuais 3MF ou STL. O rascunho do lote permanece apenas durante a sessão da página.


### Argola e NFC no Keychain

A aba Argola permite uma cor independente para a parte externa da fixação e restaurar a cor da base. O kit sem AMS mantém argola e base na mesma cor.

A aba NFC cria uma cavidade para chip redondo, com diâmetro, espessura, posição X/Y e fundo ajustáveis. A geometria verifica parede lateral de 1,2 mm e cobertura mínima de 0,6 mm, incluindo recortes e alturas do SVG. A folga é 0,2 mm por lado e 0,2 mm em altura. A cavidade é incompatível com encaixes do kit. Informe as alturas de camada do fatiador: as instruções indicam abertura, primeira cobertura e pausa antes da cobertura. A pausa precisa ser configurada manualmente, com camadas fixas e sem redimensionamento. O 3MF inclui instruções em TXT; elas também podem ser baixadas separadamente. STL preserva a cavidade, mas não as cores nem a pausa. Valide a inserção e a leitura do chip num protótipo físico.
