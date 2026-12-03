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
