import {
  BUILDING_CENTER_X,
  BUILDING_WIDTH,
  GROUND_Y,
  PARTNERS_DESK_CENTER_X,
  ROOFTOP_TOP_Y,
  getFloor,
} from "./buildingConfig";
import type { AgentEntity, CameraSnapshot } from "./types";

export const MIN_ZOOM = 0.28;
export const MAX_ZOOM = 2.65;

/**
 * Critically-damped smooth camera controller for TelTech Tower.
 * Supports:
 * - Full-tower Overview framing
 * - Per-floor cinematic zoom with spotlight focus
 * - Tight Penthouse Partners' Shared Desk close-up
 * - Agent follow mode (tracks seamlessly across rooms & inside the glass elevator!)
 * - Free pan with momentum inertia + zoom-to-cursor mouse wheel
 * - Automated Cinematic Tour director mode
 */
export class CameraController {
  x = BUILDING_CENTER_X;
  y = (ROOFTOP_TOP_Y + GROUND_Y) / 2;
  zoom = 0.44;

  targetX = BUILDING_CENTER_X;
  targetY = (ROOFTOP_TOP_Y + GROUND_Y) / 2;
  targetZoom = 0.44;

  /** Pan velocity for smooth inertial glide after dragging */
  velX = 0;
  velY = 0;
  isDragging = false;

  mode: CameraSnapshot["mode"] = "overview";
  focusedFloor: number | null = null;
  followAgentId: string | null = null;

  tourActive = false;
  tourTimer = 0;
  tourStep = 0;

  private viewportW = 1280;
  private viewportH = 720;

  setViewport(w: number, h: number, snapIfFirst = false) {
    this.viewportW = Math.max(320, w);
    this.viewportH = Math.max(240, h);
    if (snapIfFirst) {
      this.goToOverview(true);
    } else if (this.mode === "overview") {
      this.goToOverview(false);
    }
  }

  /** Smoothly frame the entire TelTech skyscraper from Rooftop Logo to Ground Plaza */
  goToOverview(instant = false) {
    this.mode = "overview";
    this.focusedFloor = null;
    this.followAgentId = null;
    this.velX = 0;
    this.velY = 0;

    const totalH = GROUND_Y - ROOFTOP_TOP_Y + 130;
    const totalW = BUILDING_WIDTH + 300;
    const usableW = Math.max(320, this.viewportW - 120);
    const usableH = Math.max(240, this.viewportH - 94);

    const fitZoom = Math.min(usableW / totalW, usableH / totalH);
    this.targetZoom = clamp(fitZoom, MIN_ZOOM, 1.0);
    this.targetX = BUILDING_CENTER_X;
    this.targetY = (ROOFTOP_TOP_Y + GROUND_Y) / 2 + 12;

    if (instant) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.zoom = this.targetZoom;
    }
  }

  /** Smooth cinematic zoom onto a specific floor/product sector */
  goToFloor(floorIndex: number) {
    const f = getFloor(floorIndex);
    this.mode = "floor";
    this.focusedFloor = f.index;
    this.followAgentId = null;
    this.velX = 0;
    this.velY = 0;

    // Account for left rail (210px), right panel (290px) & top bar (72px)
    const usableW = Math.max(360, this.viewportW - 510);
    const usableH = Math.max(260, this.viewportH - 130);
    const fitW = usableW / (BUILDING_WIDTH + 60);
    const fitH = usableH / (f.height * 1.48);
    this.targetZoom = clamp(Math.min(fitW, fitH), 0.68, 1.38);
    // Offset slightly right to balance wider right inspector panel, and slightly up so content sits cleanly below top bar
    const hudOffsetX = 40 / this.targetZoom;
    const hudOffsetY = -22 / this.targetZoom;
    this.targetX = BUILDING_CENTER_X + hudOffsetX;
    this.targetY = f.topY + f.height * 0.5 + hudOffsetY;
  }

  /** Tight executive close-up onto Tarcísio & Lucas's shared desk in the Penthouse */
  goToPartnersDesk() {
    const penthouse = getFloor(6);
    this.mode = "partners";
    this.focusedFloor = 6;
    this.followAgentId = null;
    this.velX = 0;
    this.velY = 0;

    const usableW = Math.max(360, this.viewportW - 510);
    const usableH = Math.max(260, this.viewportH - 140);
    const fitW = usableW / 600;
    const fitH = usableH / 290;
    this.targetZoom = clamp(Math.min(fitW, fitH), 1.32, 1.88);
    const hudOffsetX = 36 / this.targetZoom;
    const hudOffsetY = -28 / this.targetZoom;
    this.targetX = PARTNERS_DESK_CENTER_X + hudOffsetX;
    this.targetY = penthouse.floorY - 94 + hudOffsetY;
  }

  /** Lock smooth tracking onto any agent (even while riding the glass elevator!) */
  followAgent(agentId: string) {
    this.mode = "follow";
    this.followAgentId = agentId;
    this.velX = 0;
    this.velY = 0;
    this.targetZoom = clamp(Math.max(this.targetZoom, 1.55), 1.35, 2.05);
  }

  setTourActive(active: boolean) {
    this.tourActive = active;
    if (active) {
      this.tourTimer = 0.1;
      this.tourStep = 0;
    }
  }

  /** Zoom centered cleanly on screen cursor coordinates (sx, sy) */
  zoomAtScreenPoint(sx: number, sy: number, factor: number) {
    this.tourActive = false;
    const worldBefore = this.screenToWorld(sx, sy);

    const nextZoom = clamp(this.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.targetZoom = nextZoom;

    if (this.mode !== "follow") {
      this.mode = "free";
      // Keep worldBefore pinned under (sx, sy)
      this.targetX = worldBefore.x - (sx - this.viewportW / 2) / nextZoom;
      this.targetY = worldBefore.y - (sy - this.viewportH / 2) / nextZoom;
      this.focusedFloor = nextZoom >= 0.88 ? this.nearestFloorToY(this.targetY) : null;
    }
  }

  zoomByStep(deltaMultiplier: number) {
    this.zoomAtScreenPoint(this.viewportW / 2, this.viewportH / 2, deltaMultiplier);
  }

  startDrag() {
    this.isDragging = true;
    this.tourActive = false;
    this.velX = 0;
    this.velY = 0;
    if (this.mode !== "free") {
      this.mode = "free";
      this.followAgentId = null;
    }
  }

  dragBy(dxScreen: number, dyScreen: number, dt: number) {
    const dxWorld = -dxScreen / this.zoom;
    const dyWorld = -dyScreen / this.zoom;
    this.targetX += dxWorld;
    this.targetY += dyWorld;
    this.x += dxWorld * 0.85;
    this.y += dyWorld * 0.85;

    const safeDt = Math.max(dt, 0.008);
    this.velX = (dxWorld / safeDt) * 0.42;
    this.velY = (dyWorld / safeDt) * 0.42;
    this.clampTargets();
    this.focusedFloor = this.targetZoom >= 0.88 ? this.nearestFloorToY(this.targetY) : null;
  }

  endDrag() {
    this.isDragging = false;
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: this.x + (sx - this.viewportW / 2) / this.zoom,
      y: this.y + (sy - this.viewportH / 2) / this.zoom,
    };
  }

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: (wx - this.x) * this.zoom + this.viewportW / 2,
      y: (wy - this.y) * this.zoom + this.viewportH / 2,
    };
  }

  private nearestFloorToY(wy: number): number | null {
    if (wy < ROOFTOP_TOP_Y || wy > GROUND_Y + 40) return null;
    let best = 6;
    let bestDist = Infinity;
    for (let i = 0; i <= 6; i++) {
      const f = getFloor(i);
      const mid = f.topY + f.height / 2;
      const d = Math.abs(wy - mid);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  private clampTargets() {
    this.targetX = clamp(this.targetX, BUILDING_CENTER_X - 900, BUILDING_CENTER_X + 900);
    this.targetY = clamp(this.targetY, ROOFTOP_TOP_Y - 120, GROUND_Y + 140);
  }

  update(dt: number, agents: AgentEntity[], time: number) {
    // Cinematic Auto-Tour Director
    if (this.tourActive) {
      this.tourTimer -= dt;
      if (this.tourTimer <= 0) {
        const script: Array<() => void> = [
          () => this.goToOverview(false),
          () => this.goToPartnersDesk(),
          () => this.goToFloor(5), // Valem Chat
          () => this.goToFloor(4), // Fagner I.A
          () => this.goToFloor(3), // VENDOS
          () => this.followAgent("partner-tarcisio"),
          () => this.goToFloor(2), // Voice Score
          () => this.goToFloor(1), // MCPs
          () => this.followAgent("partner-lucas"),
        ];
        script[this.tourStep % script.length]();
        this.tourStep++;
        this.tourTimer = 6.2;
      }
    }

    // Dynamic agent tracking
    if (this.mode === "follow" && this.followAgentId) {
      const target = agents.find((a) => a.id === this.followAgentId);
      if (target) {
        this.targetX = target.x;
        this.targetY = target.y - 76;
        this.focusedFloor = target.travelPhase === "riding_elevator" ? null : target.floor;
      }
    }

    // Inertial pan glide when released
    if (!this.isDragging && this.mode === "free") {
      if (Math.hypot(this.velX, this.velY) > 1.5) {
        this.targetX += this.velX * dt;
        this.targetY += this.velY * dt;
        const decay = Math.exp(-5.5 * dt);
        this.velX *= decay;
        this.velY *= decay;
        this.clampTargets();
      } else {
        this.velX = 0;
        this.velY = 0;
      }
    }

    // Subtle cinematic breathing drift when in overview or tour
    let driftX = 0;
    let driftY = 0;
    if (this.tourActive && (this.mode === "overview" || this.mode === "floor" || this.mode === "partners")) {
      driftX = Math.sin(time * 0.45) * 14;
      driftY = Math.cos(time * 0.35) * 6;
    }

    // Perceptually smooth log-space zoom + snappier position centering so zoom-ins never drift off-target!
    const smoothPos = 1 - Math.exp(-9.8 * dt);
    const smoothZoom = 1 - Math.exp(-6.8 * dt);

    this.x += (this.targetX + driftX - this.x) * smoothPos;
    this.y += (this.targetY + driftY - this.y) * smoothPos;
    const logCur = Math.log(Math.max(0.05, this.zoom));
    const logDst = Math.log(Math.max(0.05, this.targetZoom));
    this.zoom = Math.exp(logCur + (logDst - logCur) * smoothZoom);
  }

  snapshot(): CameraSnapshot {
    return {
      x: this.x,
      y: this.y,
      zoom: this.zoom,
      mode: this.mode,
      focusedFloor: this.focusedFloor,
      followAgentId: this.followAgentId,
      tourActive: this.tourActive,
    };
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
