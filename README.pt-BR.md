<div align="center">

<img src="resources/icon.png" width="88" alt="ATC-Helper">

# ATC-Helper

**A sua sessão de controle na IVAO, em ordem.**<br>
Prepara a posição, confere a conexão e mostra chegadas, saídas e avisos ao lado do Aurora.

[![Testes](https://github.com/Bernardo-vignatti/atc-helper/actions/workflows/tests.yml/badge.svg)](https://github.com/Bernardo-vignatti/atc-helper/actions/workflows/tests.yml)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-7FDCC0)](LICENSE)
![Windows](https://img.shields.io/badge/PC-Windows%2010%2F11-18231F)
![IVAO Aurora](https://img.shields.io/badge/junto%20com-IVAO%20Aurora-18231F)
![Electron](https://img.shields.io/badge/Electron-45-47848f?logo=electron&logoColor=white)

[**Baixar**](https://github.com/Bernardo-vignatti/atc-helper/releases/latest) · [Read in English](README.md)

<p align="center">
  <img src="docs/controle.png" width="760" alt="Tela de controle: chegadas em strips laranja, saídas em azul, uma emergência em destaque, o voo selecionado e os timers">
</p>
<p align="center">
  <img src="docs/preparar.png" width="520" alt="Preparação da sessão: escolha da posição, desenho das pistas com o vento atravessando e as pistas em uso">
  &nbsp;
  <img src="docs/compacto.png" width="172" alt="Faixa compacta que fica sempre visível ao lado do Aurora">
</p>

</div>

## Por que existe

Abrir uma posição é juntar meteorologia, pista, nível de transição, ATIS e NOTAM antes da primeira chamada, e depois olhar tudo ao mesmo tempo. O ATC-Helper guia essa preparação, confere se o que foi ao ar é o que você planejou e deixa à vista só o que precisa de você. Quem manda continua sendo o Aurora.

## Recursos

| | |
|---|---|
| 🧭 **Sessão guiada** | Preparar, copiar o ATIS, conferir, controlar e encerrar. |
| 🛬 **Pista pelo vento** | Desenha as pistas do aeródromo, calcula proa, cauda e través e sugere uma. |
| 📋 **ATIS pronto para colar** | Cada campo na ordem do Aurora, com modelos de Remarks por aeródromo. |
| ✅ **Conferência** | Compara o indicativo, o VID, as pistas e os níveis da rede com o seu plano. |
| 🎞️ **Strips vivas** | Chegadas por tempo estimado, saídas por fase. A strip com pendência sai do alinhamento. |
| 🚨 **Avisos úteis** | 7500, 7600 e 7700, squawk errado ou repetido, vento de cauda, ATIS antigo, voo sem plano, nível para o rumo. |
| ⏱️ **Timers** | Esteira após a decolagem, lembretes por voo e timers livres. |
| 📌 **Faixa compacta** | Fica sempre visível, ao lado do Aurora. |
| 🔔 **Bandeja** | Segue aberto ao lado do relógio e notifica o que for urgente. |
| 🎓 **Treino** | Um Aurora e um tráfego de mentira para experimentar tudo sem conectar. |
| ⬆️ **Atualiza sozinho** | Acha versões novas no GitHub, baixa em segundo plano e instala ao fechar. Nunca durante uma sessão. |

São mais de 14 mil aeródromos no mundo todo.

## Como funciona

O Aurora tem uma porta para ferramentas de terceiros. O ATC-Helper lê essa porta no seu PC e junta com dados públicos.

| O quê | De onde |
|---|---|
| Tráfego, etiquetas, voo selecionado e ATIS | Aurora, porta TCP 1130 |
| Pilotos, planos de voo e controladores online | Dados públicos da IVAO, a cada 20 s |
| METAR | Aurora, IVAO e NOAA; vale a observação mais nova |
| TAF | NOAA e, na falta, IVAO |
| NOTAM | IVAO, e o AISWEB do DECEA com a sua chave gratuita |
| Aeródromos e pistas | OurAirports |

```
Aurora (TCP 1130) ──┐
Dados da IVAO ──────┼─> src/main/engine.ts ── um estado só ──> janela, bandeja e notificações
NOAA e AISWEB ──────┘        │
                             └── src/shared/   as regras: pistas, transição, avisos, conferência
```

Cada fonte falha sozinha: se uma cair, as outras continuam.

**Ele não mexe no seu tráfego.** Esta versão só lê o Aurora. O único comando com efeito visível centraliza a sua própria tela no voo que você clicou. O Aurora não tem comando para publicar o ATIS, então quem cola é você.

## Requisitos

- Windows 10 ou 11
- IVAO Aurora e uma conta na IVAO

## Começar

1. Baixe `ATC-Helper-Setup-<versão>.exe` na [última versão](../../releases/latest) e abra. Ele instala sem senha de administrador e abre sozinho.
   - O instalador não tem assinatura digital, então o SmartScreen pode avisar: clique em **Mais informações › Executar assim mesmo**.
2. No Aurora, aperte **F7**, abra a aba **Other** e deixe **3rd Party Software Access** em **YES**. É só uma vez.
3. Clique em **Começar a controlar**, ou em **Treinar com simulador** para experimentar sem conectar.

## Problemas comuns

| Problema | O que tentar |
|---|---|
| A luz do Aurora não acende | Confira o passo 2 e se o Aurora está aberto. |
| "Aurora fora da posição" | O indicativo no Aurora não é o que você preparou. |
| Nenhuma pista sugerida | O vento está calmo ou variável. Escolha pelo padrão local. |
| Nível de transição vazio | Ele só é calculado no Brasil e precisa da altitude de transição. Fora daqui, digite. |
| Falta um voo na lista | As chegadas aparecem até 60 minutos antes. Mude em **Configurações**. |

## Desenvolvimento

Precisa do Node.js 22.12 ou mais novo.

```powershell
npm install
npm run dev        # abre o app
npm run sim        # Aurora falso na porta 1130
npm test           # regras, protocolo do Aurora, fontes e atualização
npm run test:e2e   # percorre o app inteiro e uma atualização (precisa do Playwright)
npm run dist       # instalador em dist\
```

As regras ficam em `src/shared/`, sem interface. O cliente do Aurora e as fontes de dados ficam em `src/main/`, o simulador em `src/sim/` e a interface em React em `src/renderer/`. Enviar uma tag `v*` monta, instala e testa o app no Windows e depois publica a versão.

## Limitações conhecidas

- Só para Windows.
- O nível de transição é estimado quando a altitude de transição passa de 9.000 ft. O app avisa.
- Não há sugestão de esteira atrás de aeronave SUPER.
- NOTAM reais só para o Brasil.
- O instalador não tem assinatura digital.

## Créditos

- [OurAirports](https://ourairports.com/data/), pelos aeródromos e pistas (domínio público).
- Fonte [B612](https://b612-font.com/), criada pela Airbus para telas de cabine (OFL).
- [Aurora Flight Strips](https://github.com/Mauro331144/Aurora-Flight-Strips) e [Vector ATC](https://github.com/sluucke/vector-atc) (MIT), cujas anotações sobre as respostas reais do Aurora e do AISWEB ajudaram.
- Lista completa em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Aviso

O ATC-Helper é um projeto independente, sem vínculo com a IVAO ou o DECEA e sem endosso deles. Só para simulação.

## Licença

[MIT](LICENSE) © 2026 Bernardo Vignatti
