# 🏢 TelTech Tower — Antigravity Agent Harness

Interface interativa 2.5D em **React 19 + TypeScript + HTML5 Canvas 2D (60 FPS HiDPI)** que representa a sede da **TelTech** para visualização em tempo real dos agentes do **Antigravity**.

![TelTech Tower — Visão Geral](assets/previews/teltech_tower_overview.png)

## 🏆 Cobertura — Sala dos Sócios (Tarcísio & Lucas)

![Mesa Compartilhada dos Sócios](assets/previews/teltech_tower_mesa_socios.png)

## 🎬 Previews Animadas dos Personagens

### Mini Escritório Animado (20 FPS)
![Mini Escritório Animado](assets/previews/preview_escritorio_demo.gif)

### 4 Estados Animados Lado a Lado (`parado`, `andando`, `trabalhando`, `pensando`)
![Estados Animados](assets/previews/preview_estados_animados.gif)

### Sprite Sheets Transparentes (`RGBA`)
| Modo Escuro (Zero Halo) | Fundo Xadrez (Transparência) |
|---|---|
| ![Sprites Modo Escuro](assets/previews/sprites_sheet_dark.png) | ![Sprites Xadrez](assets/previews/sprites_sheet_checker.png) |

---

## 🏗️ Estrutura do Prédio (7 Níveis)

| Andar | Setor / Produto | Destaque |
|---|---|---|
| **Rooftop** | Coroa Arquitetônica TelTech | Logo oficial em neon + balizas aéreas + parallax 3 camadas |
| **06 · Cobertura** | **Sala dos Sócios** | **Tarcísio & Lucas dividindo a mesa executiva**, logo TelTech, KPIs e lounge |
| **05** | **Valem Chat & CRM** | Telão Kanban CRM ao vivo + agentes omnichannel |
| **04** | **Fagner I.A · Triagem SDR** | Grafo neural animado + agentes SDR & RAG |
| **03** | **VENDOS · PDV & Adegas** | Prateleira iluminada de bebidas & lab PDV |
| **02** | **Voice Score & Analytics** | Equalizador de áudio em tempo real + BI |
| **01** | **MCPs Autônomos & Hub** | Cluster MCP + duto vertical de fibra óptica até a cobertura |
| **T · Térreo** | **Lobby TelTech** | Recepção de vidro, catracas e **elevador panorâmico funcional** |

---

## 🎥 Controles de Câmera

- `0` ou `ESC` — **Visão Geral** do prédio inteiro
- `1` a `6` (ou `L` para Lobby) — **Zoom cinematográfico por andar** com foco (*spotlight*)
- `S` — Close-up na **Mesa Compartilhada dos Sócios** (Tarcísio & Lucas)
- `F` (ou duplo clique no agente) — **Follow Camera** (acompanha andando e dentro do elevador)
- `T` — **Tour Automático** (modo apresentador cinematográfico)
- `H` — **Modo Cinema** (oculta/exibe HUD)
- `Scroll` — Zoom centrado no cursor · **Arrastar** — Pan com inércia/momentum

---

## 📁 Estrutura do Repositório

```text
├── src/
│   ├── App.tsx                  # HUD flutuante, atalhos de câmera e ponte Antigravity Live
│   └── engine/
│       ├── types.ts             # Tipos de andares, agentes, elevador e câmera
│       ├── buildingConfig.ts    # Planta dos 7 níveis, mesa dos sócios e mapeamento de produtos
│       ├── camera.ts            # Engine de câmera (log-zoom, pan inercial, follow, tour)
│       ├── simulation.ts        # FSM dos agentes, elevador panorâmico e pulsos de fibra
│       └── renderer.ts          # Renderer 60 FPS HiDPI (parallax, interiores, sprites híbridos)
├── public/
│   ├── assets/teltech-logo.png  # Logo oficial TelTech (RGBA)
│   └── sprites/                 # 12 sprites PNG transparentes (512×512 alinhados) + manifest.json
├── assets/
│   ├── originals/               # Primeiras artes geradas de Tarcísio e Lucas + todos os quadros originais
│   ├── sprites-hd/              # 12 sprites PNG transparentes em resolução HD recortada
│   └── previews/                # GIFs animados, spritesheets e capturas da interface ao vivo
└── scripts/                     # Scripts Python (PIL/NumPy) de recorte alpha e renderização de previews
```

---

## 🚀 Como Rodar Localmente

```bash
npm install
npm run dev
```

Acesse `http://127.0.0.1:5179/`.

> **Ponte Live com Antigravity:** quando `ANTIGRAVITY_LS_ADDRESS` e `ANTIGRAVITY_CSRF_TOKEN` estiverem presentes no ambiente do terminal, o middleware Vite `/api/antigravity/live` sincroniza automaticamente as conversas ativas do `ConversationService` nos andares correspondentes (com fallback automático para simulação rica).
