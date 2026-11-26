export type AgentPose = "idle" | "walk" | "working" | "thinking";

export type TimeOfDay = "night" | "sunset" | "day";

export type FloorTheme =
  | "lobby"
  | "mcps"
  | "analytics"
  | "vendos"
  | "fagner"
  | "valem"
  | "penthouse";

export interface FloorConfig {
  index: number; // 0 = Lobby .. 6 = Cobertura dos Sócios
  code: string;
  name: string;
  shortName: string;
  subtitle: string;
  theme: FloorTheme;
  accent: string;
  accentSoft: string;
  keywords: string[];
  /** World Y coordinate of the walkable floor surface (feet baseline). */
  floorY: number;
  /** Top ceiling Y of this floor slice in world coordinates. */
  topY: number;
  height: number;
}

export interface AgentEntity {
  id: string;
  name: string;
  role: string;
  isPartner: boolean;
  spriteKey?: "tarcisio" | "lucas";
  /** For procedural Escapists-2-style product agents */
  appearance?: {
    skin: string;
    hair: string;
    hairStyle: "spiky" | "bob" | "parted" | "curly" | "bun";
    outfit: string;
    accent: string;
    glasses?: boolean;
  };
  homeFloor: number;
  homeX: number;
  floor: number;
  x: number;
  y: number; // world foot baseline Y (tracks elevator when riding)
  targetFloor: number;
  targetX: number;
  facingLeft: boolean;
  pose: AgentPose;
  /** Desired pose upon reaching targetX/targetFloor */
  desiredPose: AgentPose;
  statusText: string;
  statusColor: string;
  /** Elevator travel FSM */
  travelPhase:
    | "none"
    | "walk_to_elevator"
    | "waiting_elevator"
    | "riding_elevator"
    | "exiting_elevator";
  /** Autonomous AI timer (seconds until next micro-behavior) */
  nextDecisionAt: number;
  /** Phase offset for organic desynchronized animations */
  animOffset: number;
  /** Linked live Antigravity conversation ID, if active */
  liveConversationId?: string;
}

export interface ElevatorState {
  currentY: number;
  targetFloor: number;
  currentFloor: number;
  doorOpen: number; // 0 closed .. 1 fully open
  state: "idle" | "moving" | "opening" | "boarding" | "closing";
  stateTimer: number;
  queue: number[];
  riderIds: string[];
}

export interface DataPulse {
  id: number;
  y: number;
  targetY: number;
  speed: number;
  color: string;
  size: number;
}

export interface DustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

export interface ActivityLogItem {
  id: string;
  time: string;
  floor: number;
  agentName: string;
  message: string;
  accent: string;
}

export interface LiveConversationDTO {
  id: string;
  title: string;
  summary: string;
  runState: "RUN_STATE_IDLE" | "RUN_STATE_RUNNING" | "RUN_STATE_CANCELLING" | string;
  updateTime?: string;
}

export interface CameraSnapshot {
  x: number;
  y: number;
  zoom: number;
  mode: "overview" | "floor" | "partners" | "follow" | "free";
  focusedFloor: number | null;
  followAgentId: string | null;
  tourActive: boolean;
}
