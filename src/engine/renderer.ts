import {
  BUILDING_CENTER_X,
  BUILDING_LEFT,
  BUILDING_RIGHT,
  BUILDING_WIDTH,
  ELEVATOR_CENTER_X,
  ELEVATOR_SHAFT_W,
  ELEVATOR_SHAFT_X,
  FIBER_CONDUIT_X,
  FLOORS,
  GROUND_Y,
  PARTNERS_DESK_CENTER_X,
  PARTNERS_DESK_WIDTH,
  ROOFTOP_HEIGHT,
  ROOFTOP_TOP_Y,
  SLAB_THICKNESS,
  TOWER_TOP_Y,
  getFloor,
} from "./buildingConfig";
import type { CameraController } from "./camera";
import type { TowerSimulation } from "./simulation";
import type { AgentEntity, FloorConfig, TimeOfDay } from "./types";

export interface LoadedAssets {
  logo: HTMLImageElement | null;
  sprites: Record<string, HTMLImageElement>;
  ready: boolean;
}

const SPRITE_NAMES = [
  "tarcisio_parado",
  "tarcisio_andando",
  "tarcisio_andando_2",
  "tarcisio_trabalhando",
  "tarcisio_trabalhando_2",
  "tarcisio_pensando",
  "lucas_parado",
  "lucas_andando",
  "lucas_andando_2",
  "lucas_trabalhando",
  "lucas_trabalhando_2",
  "lucas_pensando",
];

export async function loadTowerAssets(): Promise<LoadedAssets> {
  const sprites: Record<string, HTMLImageElement> = {};
  const loadImg = (src: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  const [logo, ...loadedSprites] = await Promise.all([
    loadImg("/assets/teltech-logo.png"),
    ...SPRITE_NAMES.map((n) => loadImg(`/sprites/${n}.png`)),
  ]);

  SPRITE_NAMES.forEach((n, idx) => {
    const img = loadedSprites[idx];
    if (img) sprites[n] = img;
  });

  return { logo, sprites, ready: true };
}

/** Pre-generated starfield & distant city skyline for smooth 3-layer parallax */
const STARS = Array.from({ length: 95 }, (_, i) => ({
  x: ((i * 197.3) % 1) * 2600 - 500,
  y: ((i * 73.1) % 1) * 1450 - 300,
  r: 0.7 + ((i * 19) % 10) * 0.14,
  phase: i * 1.13,
}));

const SKYLINE_BACK = Array.from({ length: 28 }, (_, i) => ({
  x: -950 + i * 145 + ((i * 37) % 30),
  w: 88 + ((i * 53) % 72),
  h: 260 + ((i * 131) % 520),
  seed: i,
}));

const SKYLINE_MID = Array.from({ length: 22 }, (_, i) => ({
  x: -850 + i * 175 + ((i * 41) % 35),
  w: 96 + ((i * 67) % 80),
  h: 180 + ((i * 97) % 360),
  seed: i + 50,
}));

export class TowerRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    sim: TowerSimulation,
    camera: CameraController,
    assets: LoadedAssets,
    time: number,
    timeOfDay: TimeOfDay,
    selectedAgentId: string | null,
    hoveredFloor: number | null
  ) {
    ctx.save();

    // 1. Sky backdrop + 3-layer parallax cityscape (screen space with camera parallax)
    this.drawSkyAndParallaxCity(ctx, viewportW, viewportH, camera, time, timeOfDay);

    // 2. Apply world camera transform
    ctx.translate(viewportW / 2, viewportH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 3. Street plaza & ground reflections
    this.drawGroundPlaza(ctx, time, timeOfDay);

    // 4. Tower exterior frame, shadow, and Rooftop Crown with glowing TelTech Logo
    this.drawTowerShellAndRooftop(ctx, assets, time, timeOfDay);

    // 5. Render each floor interior (Lobby 0 .. Penthouse 6)
    for (const floor of FLOORS) {
      const isFocused = camera.focusedFloor === null || camera.focusedFloor === floor.index;
      const isHovered = hoveredFloor === floor.index && camera.mode === "overview";
      this.drawFloorInterior(ctx, floor, assets, time, timeOfDay, isHovered);

      // Draw agents currently on this floor (and not inside elevator)
      const floorAgents = sim.agents.filter(
        (a) => a.floor === floor.index && a.travelPhase !== "riding_elevator"
      );

      // In Penthouse (floor 6), draw Tarcísio & Lucas BEHIND or AT the Shared Executive Desk cleanly!
      if (floor.theme === "penthouse") {
        // First draw agents walking behind the desk area or sitting at desk
        for (const agent of floorAgents) {
          this.drawAgent(ctx, agent, assets, time, camera.zoom, agent.id === selectedAgentId);
        }
        // Draw foreground executive desk lip / subtle tabletop reflection in front of lower legs if sitting at desk?
        // Actually our working sprites already include their sleek laptops, so drawing the grand Shared Executive Desk
        // right behind/under them (in drawPenthouseDecor) keeps Tarcísio & Lucas 100% unobstructed and crisp!
      } else {
        for (const agent of floorAgents) {
          this.drawAgent(ctx, agent, assets, time, camera.zoom, agent.id === selectedAgentId);
        }
      }

      // Spotlight dimming on non-focused floors when zoomed into a specific sector
      if (!isFocused && camera.zoom > 0.72) {
        const dimAlpha = Math.min(0.46, (camera.zoom - 0.72) * 0.65);
        ctx.fillStyle = `rgba(5, 8, 16, ${dimAlpha.toFixed(3)})`;
        ctx.fillRect(BUILDING_LEFT + 6, floor.topY, BUILDING_WIDTH - 12, floor.height);
      }
    }

    // 6. Vertical Fiber-Optic Conduit + live glowing data pulses
    this.drawFiberConduit(ctx, sim, time);

    // 7. Panoramic Glass Elevator Shaft & Cabin (with riders visible inside!)
    this.drawElevatorShaft(ctx, sim, assets, time, camera.zoom, selectedAgentId);

    // 8. Dust puffs
    for (const d of sim.dust) {
      const alpha = (1 - d.life / d.maxLife) * 0.45;
      ctx.fillStyle = `rgba(186, 204, 232, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.size * (1 + d.life), 0, Math.PI * 2);
      ctx.fill();
    }

    // 9. Exterior structural vertical glass mullions & floor code badges
    this.drawExteriorOverlay(ctx, camera, hoveredFloor);

    ctx.restore();
  }

  private drawSkyAndParallaxCity(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camera: CameraController,
    time: number,
    tod: TimeOfDay
  ) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (tod === "night") {
      grad.addColorStop(0, "#050811");
      grad.addColorStop(0.55, "#0b1326");
      grad.addColorStop(1, "#111c34");
    } else if (tod === "sunset") {
      grad.addColorStop(0, "#141029");
      grad.addColorStop(0.48, "#3b1d45");
      grad.addColorStop(0.82, "#7c3042");
      grad.addColorStop(1, "#c2613a");
    } else {
      grad.addColorStop(0, "#0f2847");
      grad.addColorStop(0.5, "#1e4b7a");
      grad.addColorStop(1, "#4c84b5");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle atmospheric horizon glow behind tower
    const glowX = w / 2 + (BUILDING_CENTER_X - camera.x) * camera.zoom * 0.35;
    const glowY = h * 0.42;
    const rad = ctx.createRadialGradient(glowX, glowY, 20, glowX, glowY, Math.max(w, h) * 0.62);
    if (tod === "night") {
      rad.addColorStop(0, "rgba(56, 189, 248, 0.12)");
      rad.addColorStop(0.5, "rgba(99, 102, 241, 0.05)");
      rad.addColorStop(1, "rgba(0,0,0,0)");
    } else if (tod === "sunset") {
      rad.addColorStop(0, "rgba(251, 146, 60, 0.24)");
      rad.addColorStop(1, "rgba(0,0,0,0)");
    } else {
      rad.addColorStop(0, "rgba(186, 230, 253, 0.22)");
      rad.addColorStop(1, "rgba(0,0,0,0)");
    }
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // Stars (night & sunset)
    if (tod !== "day") {
      const starMult = tod === "night" ? 1 : 0.45;
      const px = -camera.x * 0.08;
      const py = -camera.y * 0.06;
      for (const s of STARS) {
        const sx = ((s.x + px) % (w + 200) + (w + 200)) % (w + 200) - 100;
        const sy = ((s.y + py) % (h * 0.72) + h * 0.72) % (h * 0.72);
        const tw = 0.45 + 0.55 * Math.sin(time * 1.8 + s.phase);
        ctx.fillStyle = `rgba(226, 238, 255, ${(tw * 0.7 * starMult).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Parallax Layer 1 (Distant city silhouette)
    const groundScreenY = (GROUND_Y - camera.y) * camera.zoom + h / 2;
    const drawSkyline = (
      buildings: typeof SKYLINE_BACK,
      parallax: number,
      fill: string,
      winColor: string
    ) => {
      const baseScale = Math.max(0.45, Math.min(1.1, camera.zoom * 0.9 + 0.28));
      const baseY = Math.min(h + 120, groundScreenY + (1 - parallax) * 120);
      ctx.fillStyle = fill;
      for (const b of buildings) {
        const bx = w / 2 + (b.x + 800 - camera.x) * parallax * baseScale;
        const bw = b.w * baseScale;
        const bh = b.h * baseScale;
        if (bx + bw < -40 || bx > w + 40) continue;
        ctx.fillRect(bx, baseY - bh, bw, bh + 300);

        // Sparse glowing city windows at night/sunset
        if (tod !== "day" && bw > 28) {
          ctx.fillStyle = winColor;
          const cols = Math.floor(bw / 14);
          const rows = Math.floor(bh / 18);
          for (let r = 1; r < rows; r += 2) {
            for (let c = 0; c < cols; c++) {
              if (((b.seed * 31 + r * 17 + c * 13) % 7) === 0) {
                ctx.fillRect(bx + 6 + c * 13, baseY - bh + 10 + r * 16, 5, 7);
              }
            }
          }
          ctx.fillStyle = fill;
        }
      }
    };

    drawSkyline(
      SKYLINE_BACK,
      0.22,
      tod === "night" ? "#0a1120" : tod === "sunset" ? "#261630" : "#22456c",
      "rgba(148, 197, 255, 0.16)"
    );
    drawSkyline(
      SKYLINE_MID,
      0.4,
      tod === "night" ? "#0e172b" : tod === "sunset" ? "#1d1429" : "#1c3858",
      "rgba(250, 204, 21, 0.18)"
    );
  }

  private drawGroundPlaza(ctx: CanvasRenderingContext2D, time: number, tod: TimeOfDay) {
    // Wide architectural street & sidewalk plaza
    ctx.fillStyle = tod === "day" ? "#1b2434" : "#0a0f1a";
    ctx.fillRect(BUILDING_LEFT - 1200, GROUND_Y, BUILDING_WIDTH + 2400, 340);

    // Sidewalk slab
    ctx.fillStyle = "#182132";
    ctx.fillRect(BUILDING_LEFT - 560, GROUND_Y, BUILDING_WIDTH + 1120, 26);
    ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
    ctx.fillRect(BUILDING_LEFT - 320, GROUND_Y, BUILDING_WIDTH + 640, 2);

    // Road lane dashes
    ctx.fillStyle = "rgba(148, 163, 184, 0.22)";
    for (let rx = BUILDING_LEFT - 900; rx < BUILDING_RIGHT + 900; rx += 90) {
      ctx.fillRect(rx, GROUND_Y + 62, 42, 4);
    }

    // Subtle passing ambient light-streak cars on avenue
    const carX1 = BUILDING_LEFT - 800 + ((time * 240) % (BUILDING_WIDTH + 1600));
    const carX2 = BUILDING_RIGHT + 800 - ((time * 195 + 600) % (BUILDING_WIDTH + 1600));
    // Car 1 (going right — headlights cyan-white)
    ctx.fillStyle = "#1e293b";
    roundRect(ctx, carX1, GROUND_Y + 34, 58, 18, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(224, 242, 254, 0.9)";
    ctx.fillRect(carX1 + 52, GROUND_Y + 39, 6, 5);
    ctx.fillStyle = "rgba(248, 113, 113, 0.85)";
    ctx.fillRect(carX1, GROUND_Y + 39, 4, 5);

    // Car 2 (going left)
    ctx.fillStyle = "#0f172a";
    roundRect(ctx, carX2, GROUND_Y + 70, 62, 18, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(254, 240, 138, 0.9)";
    ctx.fillRect(carX2, GROUND_Y + 75, 6, 5);
    ctx.fillStyle = "rgba(239, 68, 68, 0.85)";
    ctx.fillRect(carX2 + 57, GROUND_Y + 75, 5, 5);

    // Stylized exterior plaza trees & glowing bollards
    for (const tx of [BUILDING_LEFT - 110, BUILDING_LEFT - 230, BUILDING_RIGHT + 110, BUILDING_RIGHT + 230]) {
      ctx.fillStyle = "#33261d";
      ctx.fillRect(tx - 5, GROUND_Y - 38, 10, 38);
      ctx.fillStyle = "#14532d";
      ctx.beginPath();
      ctx.arc(tx, GROUND_Y - 56, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#166534";
      ctx.beginPath();
      ctx.arc(tx - 7, GROUND_Y - 62, 17, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawTowerShellAndRooftop(
    ctx: CanvasRenderingContext2D,
    assets: LoadedAssets,
    time: number,
    tod: TimeOfDay
  ) {
    // Deep architectural drop shadow behind building
    ctx.fillStyle = "rgba(0, 0, 0, 0.52)";
    roundRect(ctx, BUILDING_LEFT - 14, TOWER_TOP_Y - 12, BUILDING_WIDTH + 28, GROUND_Y - TOWER_TOP_Y + 14, 14);
    ctx.fill();

    // Main exterior steel shell
    const shellGrad = ctx.createLinearGradient(BUILDING_LEFT, 0, BUILDING_RIGHT, 0);
    shellGrad.addColorStop(0, "#111827");
    shellGrad.addColorStop(0.5, "#0d1320");
    shellGrad.addColorStop(1, "#111827");
    ctx.fillStyle = shellGrad;
    roundRect(ctx, BUILDING_LEFT, TOWER_TOP_Y, BUILDING_WIDTH, GROUND_Y - TOWER_TOP_Y, 10);
    ctx.fill();

    // === ARCHITECTURAL ROOFTOP CROWN WITH GLOWING TELTECH LOGO ===
    const crownW = 680;
    const crownX = BUILDING_CENTER_X - crownW / 2;
    const crownY = ROOFTOP_TOP_Y + 56;
    const crownH = TOWER_TOP_Y - crownY;

    // Rooftop stepped architectural plinth
    ctx.fillStyle = "#131c2e";
    roundRect(ctx, BUILDING_LEFT + 24, TOWER_TOP_Y - 34, BUILDING_WIDTH - 48, 38, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Helipad / communication spires on left & right of rooftop
    for (const ax of [BUILDING_LEFT + 95, BUILDING_RIGHT - 95]) {
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax, TOWER_TOP_Y - 34);
      ctx.lineTo(ax, ROOFTOP_TOP_Y + 34);
      ctx.stroke();

      // Blinking red aviation beacon
      const blink = 0.35 + 0.65 * Math.max(0, Math.sin(time * 3.4));
      ctx.fillStyle = `rgba(248, 113, 113, ${blink.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(ax, ROOFTOP_TOP_Y + 32, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(248, 113, 113, ${(blink * 0.25).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(ax, ROOFTOP_TOP_Y + 32, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center Neon Monumental Sign Box
    const signGrad = ctx.createLinearGradient(crownX, crownY, crownX, TOWER_TOP_Y - 12);
    signGrad.addColorStop(0, "#0f172a");
    signGrad.addColorStop(1, "#1e293b");
    ctx.fillStyle = signGrad;
    roundRect(ctx, crownX, crownY, crownW, crownH - 12, 18);
    ctx.fill();

    // Glowing cyan architectural rim on rooftop sign
    ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Radial neon aura behind TelTech logo
    const pulse = 0.8 + 0.2 * Math.sin(time * 2.2);
    const aura = ctx.createRadialGradient(
      BUILDING_CENTER_X - 155,
      crownY + crownH * 0.46,
      10,
      BUILDING_CENTER_X - 155,
      crownY + crownH * 0.46,
      140
    );
    aura.addColorStop(0, `rgba(56, 189, 248, ${(0.34 * pulse).toFixed(3)})`);
    aura.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = aura;
    ctx.fillRect(crownX, crownY, crownW, crownH);

    // Draw REAL TelTech Logo PNG on Rooftop!
    if (assets.logo) {
      ctx.save();
      ctx.shadowColor = tod === "day" ? "rgba(56, 189, 248, 0.55)" : "rgba(56, 189, 248, 0.92)";
      ctx.shadowBlur = 22;
      const logoSize = 118;
      ctx.drawImage(
        assets.logo,
        crownX + 86,
        crownY + (crownH - 12 - logoSize) / 2,
        logoSize,
        logoSize
      );
      ctx.restore();
    }

    // TELTECH Architectural Typography next to logo
    ctx.save();
    ctx.shadowColor = "rgba(56, 189, 248, 0.45)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#f8fafc";
    ctx.font = '800 58px "Inter", sans-serif';
    ctx.textBaseline = "middle";
    ctx.fillText("TELTECH", crownX + 226, crownY + crownH * 0.4);
    ctx.restore();

    ctx.fillStyle = "#38bdf8";
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText("HEADQUARTERS  ·  AGENT HARNESS", crownX + 229, crownY + crownH * 0.72);
  }

  private drawFloorInterior(
    ctx: CanvasRenderingContext2D,
    floor: FloorConfig,
    assets: LoadedAssets,
    time: number,
    tod: TimeOfDay,
    isHovered: boolean
  ) {
    const left = BUILDING_LEFT + 12;
    const right = ELEVATOR_SHAFT_X - 8;
    const w = right - left;
    const top = floor.topY;
    const h = floor.height;

    // Back wall gradient per floor theme
    const wallGrad = ctx.createLinearGradient(0, top, 0, top + h);
    if (floor.theme === "penthouse") {
      wallGrad.addColorStop(0, "#131c31");
      wallGrad.addColorStop(1, "#1e293b");
    } else if (floor.theme === "lobby") {
      wallGrad.addColorStop(0, "#111827");
      wallGrad.addColorStop(1, "#1a2333");
    } else {
      wallGrad.addColorStop(0, "#0f1626");
      wallGrad.addColorStop(1, "#162033");
    }
    ctx.fillStyle = wallGrad;
    ctx.fillRect(left, top, w, h - SLAB_THICKNESS);

    // Subtle colored theme ambient ceiling wash
    const wash = ctx.createLinearGradient(0, top, 0, top + 120);
    wash.addColorStop(0, floor.accentSoft);
    wash.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = wash;
    ctx.fillRect(left, top, w, 120);

    // Panoramic rear glass windows showing soft sky tint
    this.drawFloorWindows(ctx, left, top, w, h, floor, tod);

    // Floor-specific rich thematic furniture & props
    switch (floor.theme) {
      case "penthouse":
        this.drawPenthouseDecor(ctx, floor, assets, time);
        break;
      case "valem":
        this.drawValemDecor(ctx, floor, time);
        break;
      case "fagner":
        this.drawFagnerDecor(ctx, floor, time);
        break;
      case "vendos":
        this.drawVendosDecor(ctx, floor, time);
        break;
      case "analytics":
        this.drawAnalyticsDecor(ctx, floor, time);
        break;
      case "mcps":
        this.drawMcpsDecor(ctx, floor, time);
        break;
      case "lobby":
        this.drawLobbyDecor(ctx, floor, assets);
        break;
    }

    // Floor Slab & baseboard
    ctx.fillStyle = floor.theme === "penthouse" ? "#2d241e" : "#1e293b";
    ctx.fillRect(BUILDING_LEFT + 6, top + h - SLAB_THICKNESS, BUILDING_WIDTH - 12, SLAB_THICKNESS);
    // Crisp glowing accent trim line on floor slab
    ctx.fillStyle = floor.accent;
    ctx.globalAlpha = floor.theme === "penthouse" ? 0.65 : 0.35;
    ctx.fillRect(left, top + h - SLAB_THICKNESS, w, 2.5);
    ctx.globalAlpha = 1;

    // Ceiling LED strip lights
    ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
    for (let lx = left + 120; lx < right - 120; lx += 240) {
      roundRect(ctx, lx, top + 5, 92, 4, 2);
      ctx.fill();
    }

    // Subtle hover highlight in Overview mode
    if (isHovered) {
      ctx.strokeStyle = floor.accent;
      ctx.lineWidth = 3;
      ctx.strokeRect(left + 2, top + 2, w - 4, h - SLAB_THICKNESS - 4);
    }
  }

  private drawFloorWindows(
    ctx: CanvasRenderingContext2D,
    left: number,
    top: number,
    w: number,
    h: number,
    floor: FloorConfig,
    tod: TimeOfDay
  ) {
    const winTop = top + 24;
    const winH = h - SLAB_THICKNESS - 52;
    const winColor =
      tod === "night"
        ? "rgba(8, 16, 34, 0.62)"
        : tod === "sunset"
        ? "rgba(124, 45, 68, 0.32)"
        : "rgba(96, 165, 250, 0.24)";

    if (floor.theme === "penthouse") {
      // Grand floor-to-ceiling panoramic glass windows flanking the central TelTech feature wall
      for (const [wx, ww] of [
        [left + 58, 310],
        [left + w - 368, 310],
      ]) {
        ctx.fillStyle = winColor;
        roundRect(ctx, wx, winTop - 6, ww, winH + 18, 6);
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // Diagonal glass reflection
        ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
        ctx.beginPath();
        ctx.moveTo(wx + 24, winTop + winH + 12);
        ctx.lineTo(wx + 95, winTop - 6);
        ctx.lineTo(wx + 135, winTop - 6);
        ctx.lineTo(wx + 64, winTop + winH + 12);
        ctx.fill();
      }
      return;
    }

    // Modern wide office window bays
    for (let wx = left + 76; wx < left + w - 180; wx += 260) {
      ctx.fillStyle = winColor;
      roundRect(ctx, wx, winTop, 180, winH - 22, 5);
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();
      // Mullion divider
      ctx.beginPath();
      ctx.moveTo(wx + 90, winTop);
      ctx.lineTo(wx + 90, winTop + winH - 22);
      ctx.stroke();
    }
  }

  /** FLOOR 6: COBERTURA EXECUTIVA — SALA DOS SÓCIOS (TARCÍSIO & LUCAS DIVIDINDO A MESA!) */
  private drawPenthouseDecor(
    ctx: CanvasRenderingContext2D,
    floor: FloorConfig,
    assets: LoadedAssets,
    time: number
  ) {
    const fy = floor.floorY;
    const top = floor.topY;

    // Warm dark walnut luxury flooring trim
    ctx.fillStyle = "rgba(120, 82, 48, 0.22)";
    ctx.fillRect(BUILDING_LEFT + 14, fy - 12, ELEVATOR_SHAFT_X - BUILDING_LEFT - 24, 14);

    // Center Architectural Smoked-Glass Accent Wall behind the Partners' Shared Desk
    const wallW = 430;
    const wallX = PARTNERS_DESK_CENTER_X - wallW / 2;
    const wallY = top + 18;
    const wallH = fy - wallY - 4;
    const wg = ctx.createLinearGradient(wallX, wallY, wallX, fy);
    wg.addColorStop(0, "#0c1322");
    wg.addColorStop(1, "#162033");
    ctx.fillStyle = wg;
    roundRect(ctx, wallX, wallY, wallW, wallH, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.36)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Subtle vertical wood slats flanking the glass feature wall
    ctx.fillStyle = "#3f2e22";
    for (let sx = 0; sx < 4; sx++) {
      ctx.fillRect(wallX + 12 + sx * 10, wallY + 10, 5, wallH - 20);
      ctx.fillRect(wallX + wallW - 17 - sx * 10, wallY + 10, 5, wallH - 20);
    }

    // Glowing TelTech Logo mounted high on the Penthouse Wall right between Tarcísio & Lucas!
    if (assets.logo) {
      ctx.save();
      const pulse = 0.72 + 0.28 * Math.sin(time * 2.0);
      ctx.shadowColor = `rgba(56, 189, 248, ${(0.85 * pulse).toFixed(2)})`;
      ctx.shadowBlur = 18;
      ctx.globalAlpha = 0.94;
      ctx.drawImage(assets.logo, PARTNERS_DESK_CENTER_X - 30, wallY + 8, 60, 60);
      ctx.restore();
    }

    ctx.fillStyle = "rgba(186, 230, 253, 0.85)";
    ctx.font = '700 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillText("SALA DOS SÓCIOS  ·  TARCÍSIO & LUCAS", PARTNERS_DESK_CENTER_X, wallY + 80);
    ctx.textAlign = "left";

    // === THE SHARED EXECUTIVE DESK (DIVIDIDA POR TARCÍSIO E LUCAS!) ===
    const deskW = PARTNERS_DESK_WIDTH;
    const deskX = PARTNERS_DESK_CENTER_X - deskW / 2;
    const deskY = fy - 56;

    // Warm rug underneath the shared desk
    ctx.fillStyle = "rgba(30, 41, 59, 0.75)";
    roundRect(ctx, deskX - 44, fy - 12, deskW + 88, 12, 5);
    ctx.fill();

    // Sleek steel architectural desk legs
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(deskX + 18, deskY + 14, 14, 42);
    ctx.fillRect(deskX + deskW - 32, deskY + 14, 14, 42);
    ctx.fillRect(PARTNERS_DESK_CENTER_X - 8, deskY + 14, 16, 42);

    // Modesty panel in smoked glass with soft cyan under-desk LED glow
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    roundRect(ctx, deskX + 28, deskY + 14, deskW - 56, 30, 4);
    ctx.fill();
    ctx.fillStyle = "rgba(56, 189, 248, 0.65)";
    ctx.fillRect(deskX + 32, deskY + 14, deskW - 64, 2.5);

    // Grand Double-Partner Walnut + Obsidian Tabletop
    const topGrad = ctx.createLinearGradient(deskX, deskY, deskX, deskY + 16);
    topGrad.addColorStop(0, "#5c402c");
    topGrad.addColorStop(1, "#3b281c");
    ctx.fillStyle = topGrad;
    roundRect(ctx, deskX, deskY, deskW, 16, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Shared desk centerpiece: ultra-wide dual monitor stand + 2 coffee mugs + subtle desk lamp
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(PARTNERS_DESK_CENTER_X - 24, deskY - 3, 48, 5);
    // Tiny coffee mugs for Tarcísio & Lucas
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(deskX + 26, deskY - 10, 9, 10);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(deskX + deskW - 36, deskY - 10, 9, 10);

    // Desk label plaque in center
    ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
    roundRect(ctx, PARTNERS_DESK_CENTER_X - 72, deskY + 22, 144, 18, 5);
    ctx.fill();
    ctx.fillStyle = "#bae6fd";
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillText("MESA COMPARTILHADA", PARTNERS_DESK_CENTER_X, deskY + 34);
    ctx.textAlign = "left";

    // Left Zone: Live Executive KPI TV Screen + Architectural Indoor Plant
    const tvX = BUILDING_LEFT + 128;
    const tvY = top + 58;
    ctx.fillStyle = "#0b1120";
    roundRect(ctx, tvX, tvY, 178, 96, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#7dd3fc";
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText("TELTECH LIVE KPIs", tvX + 12, tvY + 18);
    // Animated KPI bars
    const barCols = ["#38bdf8", "#a855f7", "#06b6d4", "#10b981", "#f97316"];
    barCols.forEach((col, i) => {
      const bh = 24 + Math.sin(time * 2 + i * 1.1) * 14 + i * 5;
      ctx.fillStyle = col;
      roundRect(ctx, tvX + 18 + i * 30, tvY + 84 - bh, 18, bh, 3);
      ctx.fill();
    });

    // Potted executive plant on far left
    this.drawPlant(ctx, BUILDING_LEFT + 78, fy);

    // Right Zone: Black Leather Executive Sofa & Espresso Bar
    const sofaX = BUILDING_LEFT + 985;
    ctx.fillStyle = "#1e293b";
    roundRect(ctx, sofaX, fy - 42, 140, 26, 8);
    ctx.fill();
    ctx.fillStyle = "#0f172a";
    roundRect(ctx, sofaX - 6, fy - 24, 152, 24, 7);
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // Espresso machine side table
    ctx.fillStyle = "#334155";
    roundRect(ctx, sofaX + 158, fy - 36, 46, 36, 4);
    ctx.fill();
    ctx.fillStyle = "#0f172a";
    roundRect(ctx, sofaX + 168, fy - 58, 26, 22, 4);
    ctx.fill();
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(sofaX + 174, fy - 52, 6, 3);
  }

  /** FLOOR 5: VALEM CHAT & CRM */
  private drawValemDecor(ctx: CanvasRenderingContext2D, floor: FloorConfig, time: number) {
    const fy = floor.floorY;
    const top = floor.topY;

    this.drawFloorHeaderBadge(ctx, floor);

    // Giant Live CRM Kanban Wall Monitor in center
    const bx = BUILDING_LEFT + 540;
    const by = top + 52;
    ctx.fillStyle = "#0a1224";
    roundRect(ctx, bx, by, 260, 108, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(14, 165, 233, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#7dd3fc";
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText("VALEM CHAT · CRM KANBAN", bx + 14, by + 18);

    // 4 Kanban columns with animated pulsing cards
    const cols = ["#38bdf8", "#818cf8", "#22d3ee", "#34d399"];
    cols.forEach((c, ci) => {
      const cx = bx + 14 + ci * 60;
      ctx.fillStyle = "rgba(30, 41, 59, 0.85)";
      roundRect(ctx, cx, by + 28, 52, 70, 5);
      ctx.fill();
      for (let k = 0; k < 3; k++) {
        const glow = ((Math.floor(time * 2) + ci + k) % 5) === 0 ? 1 : 0.6;
        ctx.fillStyle = c;
        ctx.globalAlpha = glow;
        roundRect(ctx, cx + 5, by + 34 + k * 20, 42, 14, 3);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });

    this.drawWorkstationDesk(ctx, 330, fy, "#0EA5E9");
    this.drawWorkstationDesk(ctx, 880, fy, "#38BDF8");
    this.drawPlant(ctx, BUILDING_LEFT + 82, fy);
  }

  /** FLOOR 4: FAGNER I.A & TRIAGEM SDR */
  private drawFagnerDecor(ctx: CanvasRenderingContext2D, floor: FloorConfig, time: number) {
    const fy = floor.floorY;
    const top = floor.topY;

    this.drawFloorHeaderBadge(ctx, floor);

    // Center Neural Network Live Graph Panel
    const nx = BUILDING_LEFT + 530;
    const ny = top + 48;
    const nw = 280;
    const nh = 112;
    ctx.fillStyle = "#120c24";
    roundRect(ctx, nx, ny, nw, nh, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(168, 85, 247, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#d8b4fe";
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText("FAGNER I.A · NEURAL TRIAGE & RAG", nx + 14, ny + 18);

    // Animated neural nodes & synapses
    const layers = [
      [ny + 42, ny + 68, ny + 94],
      [ny + 38, ny + 60, ny + 82, ny + 100],
      [ny + 48, ny + 76, ny + 96],
      [ny + 56, ny + 84],
    ];
    const lx = [nx + 36, nx + 106, nx + 178, nx + 244];
    for (let l = 0; l < layers.length - 1; l++) {
      for (const y1 of layers[l]) {
        for (const y2 of layers[l + 1]) {
          ctx.strokeStyle = "rgba(192, 132, 252, 0.25)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(lx[l], y1);
          ctx.lineTo(lx[l + 1], y2);
          ctx.stroke();
        }
      }
    }
    layers.forEach((ys, l) => {
      ys.forEach((y, i) => {
        const fire = 0.45 + 0.55 * Math.sin(time * 4.2 - l * 1.1 + i * 0.9);
        ctx.fillStyle = `rgba(216, 180, 254, ${fire.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(lx[l], y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    this.drawWorkstationDesk(ctx, 350, fy, "#A855F7");
    this.drawWorkstationDesk(ctx, 860, fy, "#C084FC");
    this.drawServerRack(ctx, BUILDING_LEFT + 72, fy, "#A855F7", time);
  }

  /** FLOOR 3: VENDOS — PDV ADEGAS & BEBIDAS */
  private drawVendosDecor(ctx: CanvasRenderingContext2D, floor: FloorConfig, time: number) {
    const fy = floor.floorY;
    const top = floor.topY;

    this.drawFloorHeaderBadge(ctx, floor);

    // Illuminated Beverage Display Shelf (Signature VENDOS Adega Lab!)
    const sx = BUILDING_LEFT + 545;
    const sy = top + 50;
    const sw = 250;
    const sh = 112;
    ctx.fillStyle = "#0d1b24";
    roundRect(ctx, sx, sy, sw, sh, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(6, 182, 212, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#67e8f9";
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText("VENDOS · LAB PDV & ADEGA", sx + 14, sy + 18);

    // Two backlit shelves with stylized neon-lit bottles
    const bottleColors = ["#22d3ee", "#f59e0b", "#38bdf8", "#fbbf24", "#06b6d4", "#f97316", "#67e8f9"];
    for (let shelf = 0; shelf < 2; shelf++) {
      const shelfY = sy + 58 + shelf * 40;
      ctx.fillStyle = "rgba(6, 182, 212, 0.35)";
      ctx.fillRect(sx + 16, shelfY, sw - 32, 3);
      for (let b = 0; b < 7; b++) {
        const bx = sx + 26 + b * 31;
        const glow = 0.65 + 0.35 * Math.sin(time * 2.4 + b + shelf);
        ctx.fillStyle = bottleColors[(b + shelf * 2) % bottleColors.length];
        ctx.globalAlpha = glow;
        // Bottle body + neck
        roundRect(ctx, bx, shelfY - 22, 12, 22, 3);
        ctx.fill();
        ctx.fillRect(bx + 3.5, shelfY - 30, 5, 9);
      }
      ctx.globalAlpha = 1;
    }

    this.drawWorkstationDesk(ctx, 360, fy, "#06B6D4");
    this.drawWorkstationDesk(ctx, 865, fy, "#F59E0B");
    this.drawPlant(ctx, BUILDING_LEFT + 82, fy);
  }

  /** FLOOR 2: VOICE SCORE & ANALYTICS */
  private drawAnalyticsDecor(ctx: CanvasRenderingContext2D, floor: FloorConfig, time: number) {
    const fy = floor.floorY;
    const top = floor.topY;

    this.drawFloorHeaderBadge(ctx, floor);

    // Live Audio Waveform + BI Trend Wall Screen
    const ax = BUILDING_LEFT + 530;
    const ay = top + 48;
    const aw = 280;
    const ah = 112;
    ctx.fillStyle = "#081c18";
    roundRect(ctx, ax, ay, aw, ah, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(16, 185, 129, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#6ee7b7";
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText("VOICE SCORE · WAVEFORM & BI", ax + 14, ay + 18);

    // Live animated emerald audio equalizer bars
    const midY = ay + 68;
    for (let i = 0; i < 26; i++) {
      const amp = 8 + Math.abs(Math.sin(time * 5.2 + i * 0.45) * Math.cos(time * 2.1 + i * 0.2)) * 28;
      ctx.fillStyle = i % 3 === 0 ? "#34d399" : "#10b981";
      roundRect(ctx, ax + 16 + i * 9.6, midY - amp, 6, amp * 2, 3);
      ctx.fill();
    }

    this.drawWorkstationDesk(ctx, 350, fy, "#10B981");
    this.drawWorkstationDesk(ctx, 875, fy, "#34D399");
    this.drawPlant(ctx, BUILDING_LEFT + 82, fy);
  }

  /** FLOOR 1: MCPS AUTÔNOMOS & HUB */
  private drawMcpsDecor(ctx: CanvasRenderingContext2D, floor: FloorConfig, time: number) {
    const fy = floor.floorY;
    const top = floor.topY;

    this.drawFloorHeaderBadge(ctx, floor);

    // Central MCP Server Cluster & Routing Matrix
    const mx = BUILDING_LEFT + 545;
    const my = top + 50;
    ctx.fillStyle = "#1a110a";
    roundRect(ctx, mx, my, 250, 110, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(249, 115, 22, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#fdba74";
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText("MCPs AUTÔNOMOS · WEBHOOK HUB", mx + 14, my + 18);

    // Blinking server blades inside center console
    for (let row = 0; row < 4; row++) {
      const ry = my + 30 + row * 19;
      ctx.fillStyle = "#291d14";
      roundRect(ctx, mx + 14, ry, 222, 13, 3);
      ctx.fill();
      for (let led = 0; led < 10; led++) {
        const on = Math.sin(time * 6 + row * 2.3 + led * 1.7) > 0.1;
        ctx.fillStyle = on ? (led % 3 === 0 ? "#38bdf8" : "#f97316") : "#431407";
        ctx.fillRect(mx + 22 + led * 18, ry + 4, 8, 5);
      }
    }

    this.drawServerRack(ctx, BUILDING_LEFT + 72, fy, "#F97316", time);
    this.drawWorkstationDesk(ctx, 355, fy, "#F97316");
    this.drawWorkstationDesk(ctx, 875, fy, "#FB923C");
  }

  /** FLOOR 0: LOBBY TELTECH */
  private drawLobbyDecor(ctx: CanvasRenderingContext2D, floor: FloorConfig, assets: LoadedAssets) {
    const fy = floor.floorY;
    const top = floor.topY;

    // Glass entrance doors on left side
    const dx = BUILDING_LEFT + 120;
    ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
    roundRect(ctx, dx, top + 40, 190, fy - top - 40, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(dx + 95, top + 40);
    ctx.lineTo(dx + 95, fy);
    ctx.stroke();

    // Reception marble desk in center with TelTech logo behind
    const rx = PARTNERS_DESK_CENTER_X - 130;
    if (assets.logo) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.drawImage(assets.logo, PARTNERS_DESK_CENTER_X - 38, top + 28, 76, 76);
      ctx.restore();
    }
    ctx.fillStyle = "#1e293b";
    roundRect(ctx, rx, fy - 52, 260, 52, 8);
    ctx.fill();
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(rx + 18, fy - 42, 224, 3);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = '800 15px "Inter", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("RECEPÇÃO TELTECH", PARTNERS_DESK_CENTER_X, fy - 18);
    ctx.textAlign = "left";

    // Glass turnstiles on right approaching elevator
    for (const gx of [BUILDING_LEFT + 980, BUILDING_LEFT + 1045]) {
      ctx.fillStyle = "#334155";
      roundRect(ctx, gx, fy - 38, 18, 38, 4);
      ctx.fill();
      ctx.fillStyle = "#34d399";
      ctx.fillRect(gx + 5, fy - 34, 8, 4);
    }

    this.drawPlant(ctx, BUILDING_LEFT + 76, fy);
    this.drawPlant(ctx, BUILDING_LEFT + 340, fy);
  }

  private drawFloorHeaderBadge(ctx: CanvasRenderingContext2D, floor: FloorConfig) {
    const x = BUILDING_LEFT + 76;
    const y = floor.topY + 14;
    ctx.fillStyle = "rgba(10, 15, 28, 0.78)";
    roundRect(ctx, x, y, 274, 28, 8);
    ctx.fill();
    ctx.strokeStyle = floor.accent;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = floor.accent;
    ctx.beginPath();
    ctx.arc(x + 14, y + 14, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f1f5f9";
    ctx.font = '700 11.5px "Inter", sans-serif';
    ctx.fillText(`${floor.code} · ${floor.name.toUpperCase()}`, x + 26, y + 18);
  }

  private drawWorkstationDesk(ctx: CanvasRenderingContext2D, x: number, floorY: number, accent: string) {
    const w = 156;
    const deskY = floorY - 48;
    // Legs
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x + 10, deskY + 10, 8, 38);
    ctx.fillRect(x + w - 18, deskY + 10, 8, 38);
    // Surface
    ctx.fillStyle = "#263248";
    roundRect(ctx, x, deskY, w, 12, 4);
    ctx.fill();
    // Accent LED strip
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.6;
    ctx.fillRect(x + 12, deskY + 10, w - 24, 2);
    ctx.globalAlpha = 1;
    // Monitor silhouette
    ctx.fillStyle = "#0b1120";
    roundRect(ctx, x + w / 2 - 28, deskY - 34, 56, 30, 4);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#334155";
    ctx.fillRect(x + w / 2 - 4, deskY - 4, 8, 5);
  }

  private drawServerRack(ctx: CanvasRenderingContext2D, x: number, floorY: number, accent: string, time: number) {
    const h = 114;
    const y = floorY - h;
    ctx.fillStyle = "#0f172a";
    roundRect(ctx, x, y, 48, h, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();
    for (let r = 0; r < 6; r++) {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 6, y + 10 + r * 16, 36, 10);
      const on = Math.sin(time * 5 + r * 1.4) > 0;
      ctx.fillStyle = on ? accent : "#334155";
      ctx.fillRect(x + 10, y + 13 + r * 16, 6, 4);
    }
  }

  private drawPlant(ctx: CanvasRenderingContext2D, x: number, floorY: number) {
    // Pot
    ctx.fillStyle = "#334155";
    roundRect(ctx, x - 14, floorY - 26, 28, 26, 5);
    ctx.fill();
    // Leaves
    ctx.fillStyle = "#15803d";
    ctx.beginPath();
    ctx.ellipse(x - 10, floorY - 40, 10, 18, -0.45, 0, Math.PI * 2);
    ctx.ellipse(x + 10, floorY - 40, 10, 18, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.ellipse(x, floorY - 46, 9, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawFiberConduit(ctx: CanvasRenderingContext2D, sim: TowerSimulation, time: number) {
    const topY = getFloor(6).topY + 40;
    const botY = getFloor(1).floorY - 20;

    // Glass conduit pipe
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    roundRect(ctx, FIBER_CONDUIT_X - 7, topY, 14, botY - topY, 7);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Subtle steady core line
    const pulseA = 0.22 + 0.1 * Math.sin(time * 3);
    ctx.fillStyle = `rgba(56, 189, 248, ${pulseA.toFixed(3)})`;
    ctx.fillRect(FIBER_CONDUIT_X - 2, topY + 6, 4, botY - topY - 12);

    // Live data pulses streaking vertically between product floors and Penthouse!
    for (const p of sim.pulses) {
      ctx.save();
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 16;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(FIBER_CONDUIT_X, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      // Luminous tail
      const tailDir = p.targetY < p.y ? 1 : -1;
      const tg = ctx.createLinearGradient(0, p.y, 0, p.y + tailDir * 36);
      tg.addColorStop(0, p.color);
      tg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.strokeStyle = tg;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(FIBER_CONDUIT_X, p.y);
      ctx.lineTo(FIBER_CONDUIT_X, p.y + tailDir * 36);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawElevatorShaft(
    ctx: CanvasRenderingContext2D,
    sim: TowerSimulation,
    assets: LoadedAssets,
    time: number,
    zoom: number,
    selectedAgentId: string | null
  ) {
    const shaftTop = TOWER_TOP_Y + 8;
    const shaftBot = GROUND_Y - 12;
    const sx = ELEVATOR_SHAFT_X;
    const sw = ELEVATOR_SHAFT_W;

    // Dark glass elevator shaft background
    ctx.fillStyle = "rgba(8, 13, 24, 0.92)";
    ctx.fillRect(sx, shaftTop, sw, shaftBot - shaftTop);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(sx, shaftTop, sw, shaftBot - shaftTop);

    // Steel hoisting cables
    const cabH = 152;
    const cabY = sim.elevator.currentY - cabH;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.38)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx + sw * 0.35, shaftTop);
    ctx.lineTo(sx + sw * 0.35, cabY);
    ctx.moveTo(sx + sw * 0.65, shaftTop);
    ctx.lineTo(sx + sw * 0.65, cabY);
    ctx.stroke();

    // Floor indicators along shaft
    for (const f of FLOORS) {
      const isCurrent = sim.elevator.currentFloor === f.index;
      ctx.fillStyle = isCurrent ? f.accent : "rgba(148, 163, 184, 0.25)";
      ctx.fillRect(sx - 5, f.floorY - 72, 4, 24);
    }

    // Illuminated Glass Cabin
    const cabX = sx + 8;
    const cabW = sw - 16;
    const cabGrad = ctx.createLinearGradient(cabX, cabY, cabX, cabY + cabH);
    cabGrad.addColorStop(0, "rgba(30, 58, 95, 0.62)");
    cabGrad.addColorStop(1, "rgba(15, 23, 42, 0.85)");
    ctx.fillStyle = cabGrad;
    roundRect(ctx, cabX, cabY, cabW, cabH, 8);
    ctx.fill();

    // Cabin interior warm LED top strip
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(cabX + 10, cabY + 4, cabW - 20, 3);

    // Draw riders INSIDE the glass elevator cabin!
    for (const riderId of sim.elevator.riderIds) {
      const rider = sim.agents.find((a) => a.id === riderId);
      if (rider) {
        this.drawAgent(ctx, rider, assets, time, zoom, rider.id === selectedAgentId, true);
      }
    }

    // Translucent sliding glass doors
    const doorHalfW = (cabW / 2) * (1 - sim.elevator.doorOpen * 0.85);
    ctx.fillStyle = "rgba(186, 230, 253, 0.16)";
    ctx.fillRect(cabX + 2, cabY + 8, doorHalfW, cabH - 16);
    ctx.fillRect(cabX + cabW - 2 - doorHalfW, cabY + 8, doorHalfW, cabH - 16);

    // Cabin metallic frame
    ctx.strokeStyle = "rgba(125, 211, 252, 0.72)";
    ctx.lineWidth = 2;
    roundRect(ctx, cabX, cabY, cabW, cabH, 8);
    ctx.stroke();

    // Floor number LED above cabin
    ctx.fillStyle = "#0f172a";
    roundRect(ctx, ELEVATOR_CENTER_X - 18, cabY - 22, 36, 18, 5);
    ctx.fill();
    ctx.fillStyle = "#38bdf8";
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillText(getFloor(sim.elevator.currentFloor).code, ELEVATOR_CENTER_X, cabY - 9);
    ctx.textAlign = "left";
  }

  private drawExteriorOverlay(
    ctx: CanvasRenderingContext2D,
    camera: CameraController,
    hoveredFloor: number | null
  ) {
    // Crisp building perimeter frame
    ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = 3;
    roundRect(ctx, BUILDING_LEFT, TOWER_TOP_Y, BUILDING_WIDTH, GROUND_Y - TOWER_TOP_Y, 10);
    ctx.stroke();

    // Exterior Left Floor Marker Tabs (always legible in Overview!)
    for (const floor of FLOORS) {
      const isActive = camera.focusedFloor === floor.index || hoveredFloor === floor.index;
      const tabW = 54;
      const tabH = 34;
      const tx = BUILDING_LEFT - tabW - 8;
      const ty = floor.topY + floor.height / 2 - tabH / 2;

      ctx.fillStyle = isActive ? floor.accent : "rgba(15, 23, 42, 0.88)";
      roundRect(ctx, tx, ty, tabW, tabH, 8);
      ctx.fill();
      ctx.strokeStyle = floor.accent;
      ctx.lineWidth = isActive ? 2 : 1;
      ctx.stroke();

      ctx.fillStyle = isActive ? "#050811" : "#e2e8f0";
      ctx.font = '800 14px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(floor.code, tx + tabW / 2, ty + 22);
      ctx.textAlign = "left";
    }
  }

  /**
   * Draws Tarcísio & Lucas (using our 12 transparent 512x512 PNG sprites + 60 FPS procedural physics)
   * OR procedural Escapists-2-style product floor specialist agents!
   */
  private drawAgent(
    ctx: CanvasRenderingContext2D,
    agent: AgentEntity,
    assets: LoadedAssets,
    time: number,
    zoom: number,
    isSelected: boolean,
    insideElevator = false
  ) {
    const tp = time + agent.animOffset * 5.0;
    const sprH = agent.isPartner ? 148 : 122;

    let sx = 1;
    let sy = 1;
    let hop = 0;
    let lean = 0;
    let spriteName = "";

    if (agent.pose === "idle") {
      const b = Math.sin(tp * 2.6);
      sx = 1 - 0.015 * b;
      sy = 1 + 0.026 * b;
      spriteName = `${agent.spriteKey}_parado`;
    } else if (agent.pose === "walk") {
      const cycle = (tp * 2.2) % 1;
      const beat = Math.floor(cycle * 4) % 4;
      const frames = [
        `${agent.spriteKey}_andando`,
        `${agent.spriteKey}_parado`,
        `${agent.spriteKey}_andando_2`,
        `${agent.spriteKey}_parado`,
      ];
      spriteName = frames[beat];
      hop = Math.abs(Math.sin(cycle * Math.PI * 2)) * 9.5;
      lean = Math.sin(cycle * Math.PI * 2) * (agent.facingLeft ? -0.055 : 0.055);
    } else if (agent.pose === "working") {
      const step = Math.floor(tp * 5.2) % 2;
      spriteName = step === 0 ? `${agent.spriteKey}_trabalhando` : `${agent.spriteKey}_trabalhando_2`;
      sx = 1 + 0.008 * step;
      sy = 1 - 0.012 * step;
    } else {
      lean = Math.sin(tp * 2.0) * 0.036;
      hop = Math.sin(tp * 4.0) * 1.4;
      spriteName = `${agent.spriteKey}_pensando`;
    }

    // Contact shadow on floor
    ctx.fillStyle = "rgba(4, 7, 14, 0.45)";
    ctx.beginPath();
    ctx.ellipse(
      agent.x,
      agent.y + 1,
      Math.max(18, (agent.isPartner ? 34 : 26) - hop * 0.5),
      6.5,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Selection glow ring under feet
    if (isSelected) {
      const pulse = 0.65 + 0.35 * Math.sin(time * 5);
      ctx.strokeStyle = agent.statusColor;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.ellipse(agent.x, agent.y + 1, 44, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Soft cyan screen glow when working
    if (agent.pose === "working" && !insideElevator) {
      const glowA = Math.floor(tp * 5.2) % 2 === 1 ? 0.34 : 0.18;
      const g = ctx.createRadialGradient(
        agent.x + (agent.facingLeft ? -16 : 16),
        agent.y - 54,
        4,
        agent.x + (agent.facingLeft ? -16 : 16),
        agent.y - 54,
        52
      );
      g.addColorStop(0, `rgba(56, 210, 255, ${glowA})`);
      g.addColorStop(1, "rgba(56, 210, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(agent.x + (agent.facingLeft ? -16 : 16), agent.y - 54, 52, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw Character Sprite or Procedural Escapists-2 Agent
    ctx.save();
    ctx.translate(agent.x, agent.y - hop);
    ctx.rotate(lean);
    // Keep Lucas & Tarcísio oriented naturally (flip horizontally when walking left; when sitting at shared desk,
    // keep Tarcísio facing right and Lucas facing left toward each other!)
    const shouldFlip =
      agent.pose === "working" && agent.isPartner && agent.floor === 6
        ? agent.id === "partner-lucas"
        : agent.facingLeft && agent.pose !== "working";
    ctx.scale((shouldFlip ? -1 : 1) * sx, sy);

    const img = agent.spriteKey ? assets.sprites[spriteName] : undefined;
    if (img) {
      // Exact foot anchor from manifest.json (0.5, 0.953)
      const drawW = sprH;
      const drawH = sprH;
      const padBottom = (1 - 0.953) * drawH;
      ctx.drawImage(img, -drawW / 2, -drawH + padBottom, drawW, drawH);
    } else {
      this.drawProceduralEscapistAgent(ctx, agent, tp);
    }
    ctx.restore();

    // Animated floating thinking dots (for thinking pose)
    if (agent.pose === "thinking" && !insideElevator) {
      this.drawThinkingDots(ctx, agent.x + 36, agent.y - sprH + 14, tp);
    }

    // Animated tiny code particles when working
    if (agent.pose === "working" && !insideElevator && zoom >= 0.55) {
      const glyphs = [">_", "{}", "()"];
      ctx.font = '700 10px "JetBrains Mono", monospace';
      glyphs.forEach((g, i) => {
        const p = ((tp * 0.7 + i * 0.33) % 1);
        const gx = agent.x + (shouldFlip ? -24 : 20) + Math.sin(p * 5 + i) * 10;
        const gy = agent.y - 76 - p * 36;
        const alpha = Math.sin(p * Math.PI) * 0.85;
        ctx.fillStyle = i % 2 === 0 ? `rgba(103, 232, 249, ${alpha.toFixed(2)})` : `rgba(110, 231, 183, ${alpha.toFixed(2)})`;
        ctx.fillText(g, gx, gy);
      });
    }

    // Floating Name & Status Pill (staggered outward on the Shared Executive Desk so partners' pills never collide!)
    if (!insideElevator && (zoom >= 0.56 || agent.isPartner || isSelected)) {
      const pillY = agent.y - sprH - 6 - hop * 0.5;
      const showFull = zoom >= 0.72 || (isSelected && zoom >= 0.55);
      const text = showFull ? `${agent.name} · ${agent.statusText}` : agent.name;
      const deskSpreadX =
        agent.isPartner && agent.floor === 6 && showFull
          ? agent.id === "partner-tarcisio"
            ? -54
            : 54
          : 0;
      this.drawStatusPill(ctx, agent.x + deskSpreadX, pillY, text, agent.statusColor, isSelected || agent.isPartner);
    }
  }

  /** Draws specialist product agents matching the EXACT blocky 3D-sticker Escapists 2 aesthetic! */
  private drawProceduralEscapistAgent(ctx: CanvasRenderingContext2D, agent: AgentEntity, tp: number) {
    const app = agent.appearance ?? {
      skin: "#D9A87E",
      hair: "#1F2937",
      hairStyle: "spiky" as const,
      outfit: "#1E293B",
      accent: "#38BDF8",
    };
    const walkSwing = agent.pose === "walk" ? Math.sin(tp * Math.PI * 4.4) * 7 : 0;

    // Thick 3D black sticker silhouette base
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Legs
    ctx.fillStyle = "#111827";
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 5;
    roundRect(ctx, -18, -32 + Math.max(0, walkSwing), 15, 30, 4);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, 3, -32 + Math.max(0, -walkSwing), 15, 30, 4);
    ctx.fill();
    ctx.stroke();

    // Torso (outfit with vertical highlight stripe just like Tarcísio & Lucas)
    ctx.fillStyle = app.outfit;
    roundRect(ctx, -24, -68, 48, 39, 6);
    ctx.fill();
    ctx.stroke();
    // Cel-shading accent stripe
    ctx.fillStyle = app.accent;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(-19, -64, 5, 30);
    ctx.globalAlpha = 1;

    // Arms
    const armY = agent.pose === "working" ? -52 + (Math.floor(tp * 5.2) % 2) * 3 : -60;
    ctx.fillStyle = app.outfit;
    roundRect(ctx, -33, armY, 12, 24, 4);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, 21, armY - (agent.pose === "thinking" ? 14 : 0), 12, 24, 4);
    ctx.fill();
    ctx.stroke();
    // Hands
    ctx.fillStyle = app.skin;
    roundRect(ctx, -32, armY + 18, 10, 10, 3);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, 22, armY + 18 - (agent.pose === "thinking" ? 14 : 0), 10, 10, 3);
    ctx.fill();
    ctx.stroke();

    // Iconic Blocky Escapists 2 Head (with notched lower corners!)
    ctx.fillStyle = app.skin;
    ctx.beginPath();
    ctx.moveTo(-28, -108);
    ctx.lineTo(28, -108);
    ctx.lineTo(28, -76);
    ctx.lineTo(22, -76);
    ctx.lineTo(22, -67);
    ctx.lineTo(-22, -67);
    ctx.lineTo(-22, -76);
    ctx.lineTo(-28, -76);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Stylized Hair
    ctx.fillStyle = app.hair;
    ctx.beginPath();
    if (app.hairStyle === "curly") {
      for (let i = -24; i <= 24; i += 12) {
        ctx.arc(i, -112, 12, 0, Math.PI * 2);
      }
      ctx.arc(-18, -120, 11, 0, Math.PI * 2);
      ctx.arc(0, -123, 12, 0, Math.PI * 2);
      ctx.arc(18, -120, 11, 0, Math.PI * 2);
    } else {
      roundRect(ctx, -31, -122, 62, 20, 9);
    }
    ctx.fill();
    ctx.stroke();

    // Glossy 3D sticker specular highlight along upper-left edge
    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-26, -120);
    ctx.lineTo(-10, -124);
    ctx.stroke();

    // Vertical oval black eyes (100% Escapists 2!)
    ctx.fillStyle = "#090b10";
    roundRect(ctx, -13, -94, 7, 15, 3.5);
    ctx.fill();
    roundRect(ctx, 6, -94, 7, 15, 3.5);
    ctx.fill();

    // Optional clean blocky glasses
    if (app.glasses) {
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      ctx.strokeRect(-18, -96, 15, 18);
      ctx.strokeRect(3, -96, 15, 18);
      ctx.beginPath();
      ctx.moveTo(-3, -88);
      ctx.lineTo(3, -88);
      ctx.stroke();
    }

    // Compact laptop when working
    if (agent.pose === "working") {
      ctx.fillStyle = "#334155";
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 4;
      roundRect(ctx, -16, -46, 38, 22, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = app.accent;
      ctx.fillRect(-10, -40, 26, 10);
    }
  }

  private drawThinkingDots(ctx: CanvasRenderingContext2D, cx: number, cy: number, tp: number) {
    const w = 38;
    const h = 19;
    ctx.fillStyle = "rgba(18, 25, 40, 0.92)";
    roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 9.5);
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let i = 0; i < 3; i++) {
      const b = Math.max(0, Math.sin(tp * 4.5 - i * 0.85));
      ctx.fillStyle = `rgba(186, 230, 253, ${(0.5 + b * 0.5).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx - 10 + i * 10, cy - b * 3.5, 2.3 + b * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawStatusPill(
    ctx: CanvasRenderingContext2D,
    cx: number,
    y: number,
    text: string,
    dotColor: string,
    emphasized: boolean
  ) {
    ctx.font = emphasized ? '700 11px "Inter", sans-serif' : '600 10px "Inter", sans-serif';
    const tw = ctx.measureText(text).width;
    const padX = 9;
    const w = tw + padX * 2 + 11;
    const h = 21;
    const x0 = cx - w / 2;
    const y0 = y - h;

    ctx.fillStyle = emphasized ? "rgba(12, 18, 32, 0.94)" : "rgba(12, 18, 32, 0.82)";
    roundRect(ctx, x0, y0, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = emphasized ? dotColor : "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = emphasized ? 1.4 : 1;
    ctx.stroke();

    ctx.fillStyle = dotColor;
    ctx.beginPath();
    ctx.arc(x0 + padX + 2, y0 + h / 2, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f1f5f9";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x0 + padX + 10, y0 + h / 2 + 0.5);
    ctx.textBaseline = "alphabetic";
  }

  /** World-space hit testing for clicking agents or floors */
  hitTestAgent(worldX: number, worldY: number, agents: AgentEntity[]): AgentEntity | null {
    for (let i = agents.length - 1; i >= 0; i--) {
      const a = agents[i];
      const halfW = a.isPartner ? 46 : 36;
      const h = a.isPartner ? 148 : 122;
      if (worldX >= a.x - halfW && worldX <= a.x + halfW && worldY >= a.y - h && worldY <= a.y + 10) {
        return a;
      }
    }
    return null;
  }

  hitTestFloor(worldX: number, worldY: number): number | null {
    if (worldX < BUILDING_LEFT - 70 || worldX > BUILDING_RIGHT + 20) return null;
    for (const f of FLOORS) {
      if (worldY >= f.topY && worldY <= f.topY + f.height) {
        return f.index;
      }
    }
    return null;
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
