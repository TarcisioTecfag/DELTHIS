import {
  ELEVATOR_CENTER_X,
  ELEVATOR_WAIT_X,
  FLOORS,
  LUCAS_DESK_X,
  TARCISIO_DESK_X,
  WALK_MAX_X,
  WALK_MIN_X,
  getFloor,
  mapTextToFloorIndex,
} from "./buildingConfig";
import type {
  ActivityLogItem,
  AgentEntity,
  AgentPose,
  DataPulse,
  DustPuff,
  ElevatorState,
  LiveConversationDTO,
} from "./types";

const PARTNER_TASKS: Record<number, string[]> = {
  6: [
    "Revisando roadmap TelTech",
    "Planejando arquitetura IA",
    "Alinhando sprint dos produtos",
    "Validando métricas da torre",
    "Aprovando deploy produção",
  ],
  5: ["Revisando Valem Chat CRM", "Testando webhooks Meta", "Validando rodízio SDR"],
  4: ["Calibrando Fagner I.A", "Auditando assertividade RAG", "Ajustando prompt Vertex"],
  3: ["Revisando PDV VENDOS", "Validando estoque de adegas", "Conferindo UX do caixa"],
  2: ["Analisando Voice Score", "Revisando dashboard BI", "Auditando ligações comerciais"],
  1: ["Monitorando MCPs & Hub", "Checando integrações RD", "Verificando saúde Railway"],
  0: ["Recebendo parceiros no Lobby", "Check-in na TelTech Tower"],
};

const FLOOR_AGENT_TASKS: Record<number, { working: string[]; thinking: string[]; idle: string[] }> = {
  5: {
    working: ["Processando fila Meta API", "Sincronizando funis CRM", "Disparando webhook hub"],
    thinking: ["Otimizando latência chat", "Revisando multi-tenant"],
    idle: ["Fila zerada · OK", "Canal oficial saudável"],
  },
  4: {
    working: ["Qualificando lead industrial", "Rodando classificador SDR", "Indexando catálogo RAG"],
    thinking: ["Avaliando contexto técnico", "Checando confiança 94%"],
    idle: ["Aguardando nova triagem", "Motor Fagner pronto"],
  },
  3: {
    working: ["Registrando venda PDV", "Atualizando estoque adega", "Emitindo cupom fiscal"],
    thinking: ["Calculando giro bebidas", "Checando margem combo"],
    idle: ["Caixa rápido pronto", "VENDOS online"],
  },
  2: {
    working: ["Transcrevendo chamada", "Pontuando pitch comercial", "Atualizando gráficos BI"],
    thinking: ["Detectando objeções", "Cruzando taxa conversão"],
    idle: ["Score atualizado", "Painel sincronizado"],
  },
  1: {
    working: ["Executando tool MCP", "Ingerindo evento RD Mkt", "Sincronizando catálogo"],
    thinking: ["Validando schema JSON", "Checando rate limit"],
    idle: ["73 tools MCP prontas", "Workers estáveis"],
  },
};

function nowTimeStr(): string {
  const d = new Date();
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class TowerSimulation {
  agents: AgentEntity[] = [];
  elevator: ElevatorState;
  pulses: DataPulse[] = [];
  dust: DustPuff[] = [];
  logs: ActivityLogItem[] = [];

  private pulseSeq = 1;
  private logSeq = 1;
  private dustAccum = 0;

  constructor() {
    const penthouse = getFloor(6);
    this.elevator = {
      currentY: penthouse.floorY,
      targetFloor: 6,
      currentFloor: 6,
      doorOpen: 0,
      state: "idle",
      stateTimer: 0,
      queue: [],
      riderIds: [],
    };

    this.initAgents();
    this.pushLog(6, "TelTech Tower", "Sede online · 6 andares e Cobertura dos Sócios ativos", "#38BDF8");
  }

  private initAgents() {
    const f6 = getFloor(6);
    const f5 = getFloor(5);
    const f4 = getFloor(4);
    const f3 = getFloor(3);
    const f2 = getFloor(2);
    const f1 = getFloor(1);

    this.agents = [
      // === SÓCIOS NA COBERTURA (DIVIDINDO A MESA EXECUTIVA) ===
      {
        id: "partner-tarcisio",
        name: "Tarcísio",
        role: "Sócio · Arquitetura & IA",
        isPartner: true,
        spriteKey: "tarcisio",
        homeFloor: 6,
        homeX: TARCISIO_DESK_X,
        floor: 6,
        x: TARCISIO_DESK_X,
        y: f6.floorY,
        targetFloor: 6,
        targetX: TARCISIO_DESK_X,
        facingLeft: false,
        pose: "working",
        desiredPose: "working",
        statusText: "Orquestrando agentes TelTech",
        statusColor: "#38BDF8",
        travelPhase: "none",
        nextDecisionAt: 11,
        animOffset: 0.0,
      },
      {
        id: "partner-lucas",
        name: "Lucas",
        role: "Sócio · Produto & Operação",
        isPartner: true,
        spriteKey: "lucas",
        homeFloor: 6,
        homeX: LUCAS_DESK_X,
        floor: 6,
        x: LUCAS_DESK_X,
        y: f6.floorY,
        targetFloor: 6,
        targetX: LUCAS_DESK_X,
        facingLeft: true,
        pose: "working",
        desiredPose: "working",
        statusText: "Revisando roadmap dos produtos",
        statusColor: "#A855F7",
        travelPhase: "none",
        nextDecisionAt: 16,
        animOffset: 0.42,
      },

      // === FLOOR 5: VALEM CHAT & CRM ===
      {
        id: "agent-valem-1",
        name: "Valem Core",
        role: "Agente Omnichannel",
        isPartner: false,
        appearance: { skin: "#D9A87E", hair: "#1F2937", hairStyle: "spiky", outfit: "#1E3A5F", accent: "#38BDF8" },
        homeFloor: 5,
        homeX: 410,
        floor: 5,
        x: 410,
        y: f5.floorY,
        targetFloor: 5,
        targetX: 410,
        facingLeft: false,
        pose: "working",
        desiredPose: "working",
        statusText: "Processando fila Meta API",
        statusColor: "#0EA5E9",
        travelPhase: "none",
        nextDecisionAt: 7,
        animOffset: 0.12,
      },
      {
        id: "agent-valem-2",
        name: "CRM Sync",
        role: "Agente Funis & Deals",
        isPartner: false,
        appearance: { skin: "#E6B89C", hair: "#3B261C", hairStyle: "bob", outfit: "#172554", accent: "#7DD3FC", glasses: true },
        homeFloor: 5,
        homeX: 960,
        floor: 5,
        x: 960,
        y: f5.floorY,
        targetFloor: 5,
        targetX: 960,
        facingLeft: true,
        pose: "thinking",
        desiredPose: "thinking",
        statusText: "Sincronizando funis CRM",
        statusColor: "#38BDF8",
        travelPhase: "none",
        nextDecisionAt: 9,
        animOffset: 0.65,
      },

      // === FLOOR 4: FAGNER I.A ===
      {
        id: "agent-fagner-1",
        name: "Fagner SDR",
        role: "Agente Triagem Industrial",
        isPartner: false,
        appearance: { skin: "#CFA078", hair: "#18181B", hairStyle: "parted", outfit: "#3B1C5A", accent: "#C084FC" },
        homeFloor: 4,
        homeX: 430,
        floor: 4,
        x: 430,
        y: f4.floorY,
        targetFloor: 4,
        targetX: 430,
        facingLeft: false,
        pose: "working",
        desiredPose: "working",
        statusText: "Qualificando lead industrial",
        statusColor: "#A855F7",
        travelPhase: "none",
        nextDecisionAt: 6,
        animOffset: 0.25,
      },
      {
        id: "agent-fagner-2",
        name: "RAG Neural",
        role: "Agente Base de Conhecimento",
        isPartner: false,
        appearance: { skin: "#F0C5A2", hair: "#4C1D95", hairStyle: "bun", outfit: "#2E1065", accent: "#E879F9", glasses: true },
        homeFloor: 4,
        homeX: 930,
        floor: 4,
        x: 930,
        y: f4.floorY,
        targetFloor: 4,
        targetX: 930,
        facingLeft: false,
        pose: "working",
        desiredPose: "working",
        statusText: "Indexando catálogo RAG",
        statusColor: "#C084FC",
        travelPhase: "none",
        nextDecisionAt: 10,
        animOffset: 0.81,
      },

      // === FLOOR 3: VENDOS (PDV ADEGAS & BEBIDAS) ===
      {
        id: "agent-vendos-1",
        name: "Vendos PDV",
        role: "Agente Frente de Caixa",
        isPartner: false,
        appearance: { skin: "#D6A176", hair: "#1E1B18", hairStyle: "curly", outfit: "#164E63", accent: "#22D3EE" },
        homeFloor: 3,
        homeX: 440,
        floor: 3,
        x: 440,
        y: f3.floorY,
        targetFloor: 3,
        targetX: 440,
        facingLeft: false,
        pose: "working",
        desiredPose: "working",
        statusText: "Registrando venda PDV",
        statusColor: "#06B6D4",
        travelPhase: "none",
        nextDecisionAt: 8,
        animOffset: 0.37,
      },
      {
        id: "agent-vendos-2",
        name: "Adega Ops",
        role: "Agente Estoque & Bebidas",
        isPartner: false,
        appearance: { skin: "#BD8862", hair: "#291F1B", hairStyle: "spiky", outfit: "#451A03", accent: "#FBBF24" },
        homeFloor: 3,
        homeX: 940,
        floor: 3,
        x: 940,
        y: f3.floorY,
        targetFloor: 3,
        targetX: 940,
        facingLeft: true,
        pose: "thinking",
        desiredPose: "thinking",
        statusText: "Calculando giro bebidas",
        statusColor: "#F59E0B",
        travelPhase: "none",
        nextDecisionAt: 11,
        animOffset: 0.54,
      },

      // === FLOOR 2: VOICE SCORE & ANALYTICS ===
      {
        id: "agent-voice-1",
        name: "Voice AI",
        role: "Agente Auditoria de Áudio",
        isPartner: false,
        appearance: { skin: "#E3B492", hair: "#1C1917", hairStyle: "parted", outfit: "#064E3B", accent: "#34D399" },
        homeFloor: 2,
        homeX: 430,
        floor: 2,
        x: 430,
        y: f2.floorY,
        targetFloor: 2,
        targetX: 430,
        facingLeft: false,
        pose: "working",
        desiredPose: "working",
        statusText: "Transcrevendo chamada",
        statusColor: "#10B981",
        travelPhase: "none",
        nextDecisionAt: 7.5,
        animOffset: 0.19,
      },
      {
        id: "agent-voice-2",
        name: "BI Pulse",
        role: "Agente Sales Performance",
        isPartner: false,
        appearance: { skin: "#C8926C", hair: "#27272A", hairStyle: "bob", outfit: "#065F46", accent: "#6EE7B7", glasses: true },
        homeFloor: 2,
        homeX: 950,
        floor: 2,
        x: 950,
        y: f2.floorY,
        targetFloor: 2,
        targetX: 950,
        facingLeft: false,
        pose: "working",
        desiredPose: "working",
        statusText: "Atualizando gráficos BI",
        statusColor: "#34D399",
        travelPhase: "none",
        nextDecisionAt: 12,
        animOffset: 0.72,
      },

      // === FLOOR 1: MCPS AUTÔNOMOS & HUB ===
      {
        id: "agent-mcp-1",
        name: "MCP Daemon",
        role: "Agente Orquestrador Tools",
        isPartner: false,
        appearance: { skin: "#D9A47B", hair: "#18181B", hairStyle: "spiky", outfit: "#431407", accent: "#FB923C" },
        homeFloor: 1,
        homeX: 430,
        floor: 1,
        x: 430,
        y: f1.floorY,
        targetFloor: 1,
        targetX: 430,
        facingLeft: false,
        pose: "working",
        desiredPose: "working",
        statusText: "Executando tool MCP",
        statusColor: "#F97316",
        travelPhase: "none",
        nextDecisionAt: 6.5,
        animOffset: 0.48,
      },
      {
        id: "agent-mcp-2",
        name: "Hub Ops",
        role: "Agente Webhooks & Railway",
        isPartner: false,
        appearance: { skin: "#E7BC9D", hair: "#3F2A1E", hairStyle: "bun", outfit: "#7C2D12", accent: "#FDBA74" },
        homeFloor: 1,
        homeX: 950,
        floor: 1,
        x: 950,
        y: f1.floorY,
        targetFloor: 1,
        targetX: 950,
        facingLeft: true,
        pose: "thinking",
        desiredPose: "thinking",
        statusText: "Validando webhook RD Mkt",
        statusColor: "#FB923C",
        travelPhase: "none",
        nextDecisionAt: 9.5,
        animOffset: 0.91,
      },
    ];
  }

  pushLog(floor: number, agentName: string, message: string, accent: string) {
    this.logs.unshift({
      id: `log-${this.logSeq++}`,
      time: nowTimeStr(),
      floor,
      agentName,
      message,
      accent,
    });
    if (this.logs.length > 26) {
      this.logs.length = 26;
    }
  }

  emitDataPulse(fromFloor: number, toFloor = 6, color?: string) {
    const start = getFloor(fromFloor);
    const end = getFloor(toFloor);
    this.pulses.push({
      id: this.pulseSeq++,
      y: start.floorY - 95,
      targetY: end.floorY - 95,
      speed: 440,
      color: color ?? start.accent,
      size: 6,
    });
  }

  /** Command any agent to walk (and take the glass elevator if needed!) to a destination floor & X */
  commandAgentToFloor(
    agentId: string,
    floorIndex: number,
    destX?: number,
    desiredPose: AgentPose = "working",
    customStatus?: string
  ) {
    const agent = this.agents.find((a) => a.id === agentId);
    if (!agent) return;

    const floorCfg = getFloor(floorIndex);
    const finalX =
      destX ??
      (floorIndex === 6 && agent.isPartner
        ? agent.homeX
        : Math.max(WALK_MIN_X + 60, Math.min(WALK_MAX_X - 80, 420 + Math.random() * 560)));

    agent.targetFloor = floorIndex;
    agent.targetX = finalX;
    agent.desiredPose = desiredPose;
    agent.statusColor = floorCfg.accent;
    agent.statusText =
      customStatus ??
      (agent.isPartner ? pick(PARTNER_TASKS[floorIndex] ?? PARTNER_TASKS[6]) : `Atuando em ${floorCfg.shortName}`);
    agent.nextDecisionAt = 16 + Math.random() * 12;

    if (agent.floor !== floorIndex) {
      if (agent.travelPhase !== "riding_elevator") {
        agent.travelPhase = "walk_to_elevator";
        agent.pose = "walk";
      }
      this.enqueueElevator(agent.floor);
      this.pushLog(
        floorIndex,
        agent.name,
        `Pegando elevador para ${floorCfg.code} · ${floorCfg.shortName}`,
        floorCfg.accent
      );
    } else {
      agent.travelPhase = "none";
      if (Math.abs(agent.x - finalX) > 6) {
        agent.pose = "walk";
      } else {
        agent.pose = desiredPose;
      }
    }
  }

  /** Bring both Tarcísio and Lucas back to their shared Penthouse desk */
  summonPartnersToDesk() {
    this.commandAgentToFloor("partner-tarcisio", 6, TARCISIO_DESK_X, "working", "Na mesa com o Lucas · Sync");
    this.commandAgentToFloor("partner-lucas", 6, LUCAS_DESK_X, "working", "Na mesa com o Tarcísio · Sync");
    this.pushLog(6, "Sócios", "Tarcísio & Lucas reunidos na mesa compartilhada da Cobertura", "#38BDF8");
  }

  /** Trigger an energetic company-wide deploy/sprint burst across all floors */
  triggerTowerSprint() {
    for (const f of FLOORS) {
      if (f.index >= 1 && f.index <= 5) {
        this.emitDataPulse(f.index, 6, f.accent);
      }
    }
    for (const a of this.agents) {
      if (a.travelPhase === "none") {
        a.pose = "working";
        a.desiredPose = "working";
        a.nextDecisionAt = 14 + Math.random() * 8;
        if (a.isPartner) {
          a.statusText = a.id === "partner-tarcisio" ? "Monitorando sprint global" : "Acompanhando deploys";
        } else {
          const bank = FLOOR_AGENT_TASKS[a.floor];
          if (bank) a.statusText = pick(bank.working);
        }
      }
    }
    this.pushLog(6, "TelTech Sprint", "Pulso de deploy disparado em todos os 5 produtos → Cobertura", "#22D3EE");
  }

  setAgentPose(agentId: string, pose: AgentPose) {
    const a = this.agents.find((x) => x.id === agentId);
    if (!a || a.travelPhase !== "none") return;
    a.pose = pose;
    a.desiredPose = pose;
    a.nextDecisionAt = 18;
    if (pose === "thinking") a.statusText = "Analisando estratégia...";
    if (pose === "idle") a.statusText = "Disponível · Online";
    if (pose === "working") {
      a.statusText = a.isPartner ? pick(PARTNER_TASKS[a.floor] ?? PARTNER_TASKS[6]) : "Executando tarefa...";
      this.emitDataPulse(a.floor, 6, a.statusColor);
    }
  }

  /** Sync actively RUNNING Antigravity Language Server conversations onto the tower floors! */
  applyLiveConversations(conversations: LiveConversationDTO[]) {
    const running = conversations.filter((c) => c.runState === "RUN_STATE_RUNNING");
    if (running.length === 0) {
      // No active running sessions right now — keep autonomous rich office routines alive!
      for (const a of this.agents) {
        if (a.liveConversationId) {
          a.liveConversationId = undefined;
        }
      }
      return;
    }

    running.slice(0, 2).forEach((conv, idx) => {
      const partner = this.agents[idx];
      if (!partner) return;
      const rawTitle = (conv.title || conv.summary || "").trim();
      const label = rawTitle ? rawTitle.slice(0, 28) : "Agente Antigravity ativo";
      const targetFloor = mapTextToFloorIndex(`${conv.title} ${conv.summary}`);
      partner.liveConversationId = conv.id;
      if (partner.targetFloor !== targetFloor || partner.statusText !== label || partner.pose !== "working") {
        this.commandAgentToFloor(
          partner.id,
          targetFloor,
          targetFloor === 6 ? partner.homeX : undefined,
          "working",
          label
        );
        this.emitDataPulse(targetFloor, 6, getFloor(targetFloor).accent);
      }
    });
  }

  private enqueueElevator(floorIndex: number) {
    if (!this.elevator.queue.includes(floorIndex) && this.elevator.targetFloor !== floorIndex) {
      this.elevator.queue.push(floorIndex);
    }
  }

  update(dt: number, simTime: number) {
    const clampedDt = Math.min(dt, 0.05);
    this.updateElevator(clampedDt);
    this.updateAgents(clampedDt, simTime);
    this.updatePulses(clampedDt);
    this.updateDust(clampedDt);
  }

  private updateElevator(dt: number) {
    const el = this.elevator;
    const speed = 290; // smooth fast skyscraper glass elevator

    if (el.state === "idle") {
      if (el.queue.length > 0) {
        el.targetFloor = el.queue.shift()!;
        if (el.targetFloor === el.currentFloor) {
          el.state = "opening";
        } else {
          el.state = "moving";
        }
      }
    } else if (el.state === "moving") {
      const targetY = getFloor(el.targetFloor).floorY;
      const diff = targetY - el.currentY;
      if (Math.abs(diff) <= speed * dt) {
        el.currentY = targetY;
        el.currentFloor = el.targetFloor;
        el.state = "opening";
      } else {
        el.currentY += Math.sign(diff) * speed * dt;
      }
      // Keep riders synced inside elevator cabin
      for (const id of el.riderIds) {
        const rider = this.agents.find((a) => a.id === id);
        if (rider) {
          rider.y = el.currentY;
          rider.x = ELEVATOR_CENTER_X;
        }
      }
    } else if (el.state === "opening") {
      el.doorOpen = Math.min(1, el.doorOpen + dt * 3.2);
      if (el.doorOpen >= 1) {
        el.state = "boarding";
        el.stateTimer = 0.55;

        // Disembark riders whose target floor is here
        const remaining: string[] = [];
        for (const id of el.riderIds) {
          const rider = this.agents.find((a) => a.id === id);
          if (rider && rider.targetFloor === el.currentFloor) {
            rider.floor = el.currentFloor;
            rider.y = el.currentY;
            rider.travelPhase = "exiting_elevator";
            rider.pose = "walk";
          } else if (rider) {
            remaining.push(id);
          }
        }
        el.riderIds = remaining;

        // Board waiting agents on this floor
        for (const a of this.agents) {
          if (a.travelPhase === "waiting_elevator" && a.floor === el.currentFloor && el.riderIds.length < 2) {
            a.travelPhase = "riding_elevator";
            a.pose = "idle";
            a.x = ELEVATOR_CENTER_X;
            a.y = el.currentY;
            el.riderIds.push(a.id);
            this.enqueueElevator(a.targetFloor);
          }
        }
      }
    } else if (el.state === "boarding") {
      el.stateTimer -= dt;
      // Check if another waiting agent just arrived while doors open
      for (const a of this.agents) {
        if (a.travelPhase === "waiting_elevator" && a.floor === el.currentFloor && el.riderIds.length < 2) {
          a.travelPhase = "riding_elevator";
          a.pose = "idle";
          a.x = ELEVATOR_CENTER_X;
          a.y = el.currentY;
          el.riderIds.push(a.id);
          this.enqueueElevator(a.targetFloor);
        }
      }
      if (el.stateTimer <= 0) {
        el.state = "closing";
      }
    } else if (el.state === "closing") {
      el.doorOpen = Math.max(0, el.doorOpen - dt * 3.2);
      if (el.doorOpen <= 0) {
        el.state = "idle";
        // Ensure any rider destination is queued
        for (const id of el.riderIds) {
          const rider = this.agents.find((a) => a.id === id);
          if (rider) this.enqueueElevator(rider.targetFloor);
        }
      }
    }
  }

  private updateAgents(dt: number, simTime: number) {
    this.dustAccum += dt;
    const spawnDust = this.dustAccum >= 0.24;
    if (spawnDust) this.dustAccum = 0;

    for (const a of this.agents) {
      const walkSpeed = a.isPartner ? 148 : 118;

      if (a.travelPhase === "walk_to_elevator") {
        const dx = ELEVATOR_WAIT_X - a.x;
        a.facingLeft = dx < 0;
        if (Math.abs(dx) <= walkSpeed * dt) {
          a.x = ELEVATOR_WAIT_X;
          a.travelPhase = "waiting_elevator";
          a.pose = "idle";
          a.facingLeft = false;
          this.enqueueElevator(a.floor);
        } else {
          a.x += Math.sign(dx) * walkSpeed * dt;
          a.pose = "walk";
          if (spawnDust) this.spawnDustPuff(a.x, a.y, a.facingLeft);
        }
        continue;
      }

      if (a.travelPhase === "waiting_elevator") {
        a.pose = "idle";
        // Periodically ensure elevator knows we're waiting
        if (this.elevator.state === "idle" && this.elevator.currentFloor === a.floor) {
          this.elevator.state = "opening";
        } else if (this.elevator.state === "idle") {
          this.enqueueElevator(a.floor);
        }
        continue;
      }

      if (a.travelPhase === "riding_elevator") {
        a.x = ELEVATOR_CENTER_X;
        a.y = this.elevator.currentY;
        a.pose = "idle";
        continue;
      }

      if (a.travelPhase === "exiting_elevator") {
        const dx = a.targetX - a.x;
        a.facingLeft = dx < 0;
        if (Math.abs(dx) <= walkSpeed * dt) {
          a.x = a.targetX;
          a.travelPhase = "none";
          a.pose = a.desiredPose;
          if (a.floor === 6 && a.isPartner) {
            a.facingLeft = a.id === "partner-lucas";
          }
          if (a.pose === "working") {
            this.emitDataPulse(a.floor, 6, a.statusColor);
          }
        } else {
          a.x += Math.sign(dx) * walkSpeed * dt;
          a.pose = "walk";
          if (spawnDust) this.spawnDustPuff(a.x, a.y, a.facingLeft);
        }
        continue;
      }

      // Normal same-floor walking
      const dx = a.targetX - a.x;
      if (Math.abs(dx) > 4) {
        a.facingLeft = dx < 0;
        a.pose = "walk";
        if (Math.abs(dx) <= walkSpeed * dt) {
          a.x = a.targetX;
          a.pose = a.desiredPose;
          if (a.floor === 6 && a.isPartner && Math.abs(a.x - a.homeX) < 12) {
            a.facingLeft = a.id === "partner-lucas";
          }
          if (a.pose === "working" && a.floor >= 1 && a.floor <= 5) {
            this.emitDataPulse(a.floor, 6, a.statusColor);
          }
        } else {
          a.x += Math.sign(dx) * walkSpeed * dt;
          if (spawnDust) this.spawnDustPuff(a.x, a.y, a.facingLeft);
        }
        continue;
      }

      // Autonomous life behaviors so the whole TelTech tower feels organically alive!
      a.nextDecisionAt -= dt;
      if (a.nextDecisionAt <= 0 && !a.liveConversationId) {
        this.runAutonomousDecision(a, simTime);
      }
    }
  }

  private runAutonomousDecision(a: AgentEntity, _simTime: number) {
    if (a.isPartner) {
      const r = Math.random();
      if (a.floor !== 6) {
        // After visiting a product floor, ride back up to the Penthouse shared desk!
        this.commandAgentToFloor(
          a.id,
          6,
          a.homeX,
          "working",
          pick(PARTNER_TASKS[6])
        );
      } else if (r < 0.34) {
        // Ride glass elevator down to inspect a product floor!
        const productFloor = 1 + Math.floor(Math.random() * 5);
        this.commandAgentToFloor(
          a.id,
          productFloor,
          560 + Math.random() * 260,
          Math.random() < 0.5 ? "thinking" : "working",
          pick(PARTNER_TASKS[productFloor])
        );
      } else if (r < 0.62) {
        // Stand up to think near the panoramic window / lounge on the Penthouse
        const loungeX = a.id === "partner-tarcisio" ? 310 + Math.random() * 110 : 1010 + Math.random() * 140;
        a.targetX = loungeX;
        a.desiredPose = "thinking";
        a.statusText = pick(PARTNER_TASKS[6]);
        a.nextDecisionAt = 8 + Math.random() * 6;
      } else {
        // Return to the Shared Executive Desk to work together!
        a.targetX = a.homeX;
        a.desiredPose = "working";
        a.statusText = pick(PARTNER_TASKS[6]);
        a.nextDecisionAt = 12 + Math.random() * 8;
        this.emitDataPulse(6, 5, "#38BDF8");
      }
      return;
    }

    // Specialist product-floor agents
    const bank = FLOOR_AGENT_TASKS[a.floor];
    const r = Math.random();
    if (r < 0.55) {
      a.targetX = a.homeX + (Math.random() - 0.5) * 32;
      a.desiredPose = "working";
      a.statusText = bank ? pick(bank.working) : "Processando...";
      a.nextDecisionAt = 9 + Math.random() * 8;
      if (Math.random() < 0.55) {
        this.emitDataPulse(a.floor, 6, getFloor(a.floor).accent);
      }
    } else if (r < 0.82) {
      // Stroll over to central product display / whiteboard to think
      a.targetX = 560 + Math.random() * 280;
      a.desiredPose = "thinking";
      a.statusText = bank ? pick(bank.thinking) : "Analisando...";
      a.nextDecisionAt = 6 + Math.random() * 5;
    } else {
      a.targetX = Math.max(WALK_MIN_X + 40, Math.min(WALK_MAX_X - 60, a.homeX + (Math.random() - 0.5) * 190));
      a.desiredPose = "idle";
      a.statusText = bank ? pick(bank.idle) : "Pronto · Online";
      a.nextDecisionAt = 5 + Math.random() * 4;
    }
  }

  private spawnDustPuff(x: number, y: number, facingLeft: boolean) {
    this.dust.push({
      x: x + (facingLeft ? 18 : -18),
      y: y - 4,
      vx: (facingLeft ? 1 : -1) * (14 + Math.random() * 14),
      vy: -(8 + Math.random() * 12),
      life: 0,
      maxLife: 0.42,
      size: 4 + Math.random() * 3,
    });
  }

  private updatePulses(dt: number) {
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      const dir = Math.sign(p.targetY - p.y);
      p.y += dir * p.speed * dt;
      if ((dir < 0 && p.y <= p.targetY) || (dir > 0 && p.y >= p.targetY) || dir === 0) {
        this.pulses.splice(i, 1);
      }
    }
  }

  private updateDust(dt: number) {
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i];
      d.life += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.life >= d.maxLife) this.dust.splice(i, 1);
    }
  }
}
