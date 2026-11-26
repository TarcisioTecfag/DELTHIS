import type { FloorConfig } from "./types";

/**
 * TELTECH TOWER — Architectural World Coordinates
 *
 * World origin (0, 0) sits near the top-left above the rooftop crown.
 * Building spans X = [BUILDING_LEFT .. BUILDING_RIGHT] and stacks 7 levels:
 *   Floor 6 (Top): Cobertura Executiva — Sala dos Sócios (Tarcísio & Lucas, mesa compartilhada)
 *   Floor 5: Valem Chat & CRM
 *   Floor 4: Fagner I.A · Triagem SDR
 *   Floor 3: VENDOS · PDV & Adegas
 *   Floor 2: Voice Score & Analytics
 *   Floor 1: MCPs Autônomos & Hub
 *   Floor 0 (Ground): Lobby TelTech & Praça
 */
export const BUILDING_LEFT = 120;
export const BUILDING_WIDTH = 1360;
export const BUILDING_RIGHT = BUILDING_LEFT + BUILDING_WIDTH; // 1480
export const BUILDING_CENTER_X = BUILDING_LEFT + BUILDING_WIDTH / 2; // 800

export const ROOFTOP_HEIGHT = 230;
export const ROOFTOP_TOP_Y = 80;
export const TOWER_TOP_Y = ROOFTOP_TOP_Y + ROOFTOP_HEIGHT; // 310

export const FLOOR_HEIGHT = 258;
export const LOBBY_HEIGHT = 224;
export const SLAB_THICKNESS = 18;

/** Glass panoramic elevator shaft on the right side of the tower */
export const ELEVATOR_SHAFT_X = BUILDING_RIGHT - 134; // 1346
export const ELEVATOR_SHAFT_W = 108;
export const ELEVATOR_CENTER_X = ELEVATOR_SHAFT_X + ELEVATOR_SHAFT_W / 2; // 1400
export const ELEVATOR_WAIT_X = ELEVATOR_SHAFT_X - 46; // 1300

/** Vertical glowing fiber-optic data conduit on the left architectural spine */
export const FIBER_CONDUIT_X = BUILDING_LEFT + 30;

/** Walkable interior bounds on each floor (between left spine and elevator shaft) */
export const WALK_MIN_X = BUILDING_LEFT + 92;
export const WALK_MAX_X = ELEVATOR_SHAFT_X - 44;

/** Penthouse Shared Executive Desk coordinates (Tarcísio & Lucas share this table!) */
export const PARTNERS_DESK_CENTER_X = BUILDING_LEFT + 610; // 730
export const PARTNERS_DESK_WIDTH = 390;
export const TARCISIO_DESK_X = PARTNERS_DESK_CENTER_X - 84; // 646
export const LUCAS_DESK_X = PARTNERS_DESK_CENTER_X + 84; // 814

const FLOOR_SPECS: Array<Omit<FloorConfig, "topY" | "floorY" | "height">> = [
  {
    index: 6,
    code: "06",
    name: "Cobertura · Sala dos Sócios",
    shortName: "Sócios",
    subtitle: "Tarcísio & Lucas · Mesa Compartilhada",
    theme: "penthouse",
    accent: "#38BDF8",
    accentSoft: "rgba(56, 189, 248, 0.18)",
    keywords: ["teltech", "tower", "harness", "obsidian", "kanban", "socio", "estrat"],
  },
  {
    index: 5,
    code: "05",
    name: "Valem Chat & CRM",
    shortName: "Valem Chat",
    subtitle: "Omnichannel WhatsApp · Site · Funis",
    theme: "valem",
    accent: "#0EA5E9",
    accentSoft: "rgba(14, 165, 233, 0.18)",
    keywords: ["valem", "chat", "crm", "meta", "whatsapp", "funil", "deal", "rodizio"],
  },
  {
    index: 4,
    code: "04",
    name: "Fagner I.A · Triagem SDR",
    shortName: "Fagner I.A",
    subtitle: "Motor Neural Industrial · RAG · Fluxos",
    theme: "fagner",
    accent: "#A855F7",
    accentSoft: "rgba(168, 85, 247, 0.18)",
    keywords: ["fagner", "faggner", "triagem", "sdr", "ia", "rag", "valentina", "prompt"],
  },
  {
    index: 3,
    code: "03",
    name: "VENDOS · PDV & Adegas",
    shortName: "VENDOS",
    subtitle: "PDV · Estoque · Gestão de Bebidas",
    theme: "vendos",
    accent: "#06B6D4",
    accentSoft: "rgba(6, 182, 212, 0.18)",
    keywords: ["vendos", "adega", "bebida", "pdv", "caixa", "estoque", "hyperframes"],
  },
  {
    index: 2,
    code: "02",
    name: "Voice Score & Analytics",
    shortName: "Voice & BI",
    subtitle: "Auditoria de Ligações · Sales Performance",
    theme: "analytics",
    accent: "#10B981",
    accentSoft: "rgba(16, 185, 129, 0.18)",
    keywords: ["voice", "score", "analytics", "sales", "meta", "bi", "dashboard", "auditoria"],
  },
  {
    index: 1,
    code: "01",
    name: "MCPs Autônomos & Hub",
    shortName: "MCPs & Hub",
    subtitle: "Webhooks · RD Marketing · Catálogo & Totens",
    theme: "mcps",
    accent: "#F97316",
    accentSoft: "rgba(249, 115, 22, 0.18)",
    keywords: ["mcp", "webhook", "rd", "marketing", "catalogo", "totem", "vtex", "railway"],
  },
  {
    index: 0,
    code: "T",
    name: "Lobby TelTech",
    shortName: "Lobby",
    subtitle: "Recepção · Elevador Panorâmico · Acesso",
    theme: "lobby",
    accent: "#94A3B8",
    accentSoft: "rgba(148, 163, 184, 0.15)",
    keywords: ["lobby", "recepcao"],
  },
];

export const FLOORS: FloorConfig[] = FLOOR_SPECS.map((spec, idxFromTop) => {
  const height = spec.index === 0 ? LOBBY_HEIGHT : FLOOR_HEIGHT;
  const topY = TOWER_TOP_Y + idxFromTop * FLOOR_HEIGHT;
  const floorY = topY + height - SLAB_THICKNESS - 2;
  return {
    ...spec,
    topY,
    floorY,
    height,
  };
});

export const FLOOR_BY_INDEX = new Map<number, FloorConfig>(
  FLOORS.map((f) => [f.index, f])
);

export const GROUND_Y = FLOORS[FLOORS.length - 1].topY + LOBBY_HEIGHT; // ~2082
export const WORLD_TOTAL_HEIGHT = GROUND_Y + 130;

export function getFloor(index: number): FloorConfig {
  return FLOOR_BY_INDEX.get(index) ?? FLOORS[0];
}

export function mapTextToFloorIndex(text: string): number {
  const lower = text.toLowerCase();
  for (const floor of FLOORS) {
    if (floor.index === 0) continue;
    if (floor.keywords.some((kw) => lower.includes(kw))) {
      return floor.index;
    }
  }
  return 6;
}
