# Câmbio 3D · Terminal Quântico

```bash
cd /home/deborah/Downloads/cambio-3d
python3 -m http.server 8090 --bind 127.0.0.1
```

Abra [http://localhost:8090/](http://localhost:8090/). O painel e a renderização WebGL 2 são servidos com os arquivos locais. Na abertura, o navegador reutiliza apenas séries reais em cache. Sem cache, o palco aguarda os primeiros dados de mercado e exibe um estado de indisponibilidade se as fontes falharem. A origem aparece junto ao preço, ao gráfico e à tabela.

A AwesomeAPI é consultada a cada 30 segundos para as últimas cotações de USD, EUR, GBP, JPY e BTC. O filtro 24h tenta o intradiário e recorre a `/json/daily/{MOEDA}-BRL/15` em fins de semana para moedas fiduciárias ou quando há menos de quatro observações intradiárias úteis. O painel indica quando está mostrando sessões em vez de horas. A PTAX é uma fonte secundária para USD, EUR, GBP e JPY. O último ponto, a cotação principal e o ticker refletem a mesma cotação, e os extremos no inspetor usam as compras exibidas nos gráficos.

Arraste o palco ou use as setas com foco no gráfico para orbitar. O Inspetor lateral funciona por teclado e fecha com Esc. Com movimento reduzido, a câmera e as partículas ficam estáticas até a interação e o ticker para de deslizar. Se WebGL 2 estiver indisponível, o palco desenha uma topografia 2D.

## Habblaud

O atalho **Abrir Câmbio 3D** abre a porta 8090 em uma nova aba. Deixe o servidor estático em execução e rode:

```bash
cd /home/deborah/habblaud
HABBLAUD_CAMBIO_3D=1 npm run dev
```

Para a instalação Docker existente, defina `HABBLAUD_CAMBIO_3D=1` no ambiente do Compose e reconstrua com `docker compose up -d --build habblaud`.

## Command Dock

- **Mercado** alterna entre perspectiva e vista superior analítica no mesmo canvas. Arraste ou use as setas para orbitar. Passe sobre a malha para consultar uma observação real e clique para fixar o marcador. Clique no valor fixado ou pressione Esc com foco no palco para limpar. Na vista superior, use as setas horizontais para selecionar observações.
- **Comparar** sobrepõe as duas superfícies no mesmo palco. Os controles à esquerda e à direita mantêm seleções independentes e usam o mesmo período. A taxa cruzada e o diferencial aparecem no palco. O Inspetor mostra a correlação de Pearson, o tamanho da amostra e o histórico de cada lado. A comparação pareia observações por data ou por intervalos de 15 minutos no intradiário.
- **Converter** abre a balança orbital. A conversão rápida no Mercado compartilha valor, moedas e operação. Edite o número diretamente, use **+100** ou **+1.000** na unidade de origem, ou **Max** para preencher o equivalente a R$ 1 milhão. **⇄** inverte as moedas e preserva o valor digitado.

Os atalhos **1** a **5** selecionam USD, EUR, GBP, JPY e BTC. Em Comparar, valem para o último lado focalizado ou clicado. Em Converter, valem para o último seletor de origem ou destino usado. Os atalhos ficam suspensos durante a edição de valores e quando o Inspetor está aberto.

## Conversão e custos

O valor informado é o orçamento na moeda de origem. A taxa comercial deriva das mesmas cotações de compra em BRL exibidas no ticker. **Turismo +IOF** simula spread de 4% e IOF de 4,38% sobre o valor com spread. **Cripto** simula um spread inicial de 2%, ajustável no Inspetor. O VET indica unidades da origem por unidade recebida no destino.

Os históricos de 7 e 30 dias usam fechamentos da AwesomeAPI na data ou na sessão anterior disponível. As datas usadas e o custo histórico para receber o mesmo valor calculado hoje ficam no Inspetor.

Os anéis e o feixe iniciam em WebGL 2. O Three.js assume a renderização quando o CDN está disponível. Sem WebGL, o conversor usa Canvas 2D. A preferência por movimento reduzido desativa os movimentos automáticos e mantém os controles e valores funcionando.
