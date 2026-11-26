import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  Camera,
  Crosshair,
  Eye,
  EyeOff,
  Maximize2,
  Moon,
  Play,
  Radio,
  Sparkles,
  Sun,
  Sunset,
  Users,
  Video,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { FLOORS, getFloor } from "./engine/buildingConfig";
import { CameraController } from "./engine/camera";
import { loadTowerAssets, TowerRenderer, type LoadedAssets } from "./engine/renderer";
import { TowerSimulation } from "./engine/simulation";
import type {
  ActivityLogItem,
  AgentEntity,
  AgentPose,
  CameraSnapshot,
  LiveConversationDTO,
  TimeOfDay,
} from "./engine/types";

interface HudSyncState {
  camera: CameraSnapshot;
  agents: AgentEntity[];
  logs: ActivityLogItem[];
  elevatorFloor: number;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<TowerSimulation | null>(null);
  const cameraRef = useRef<CameraController | null>(null);
  const rendererRef = useRef<TowerRenderer | null>(null);
  const assetsRef = useRef<LoadedAssets>({ logo: null, sprites: {}, ready: false });

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>("partner-tarcisio");
  const selectedAgentRef = useRef<string | null>("partner-tarcisio");
  selectedAgentRef.current = selectedAgentId;

  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>("night");
  const timeOfDayRef = useRef<TimeOfDay>("night");
  timeOfDayRef.current = timeOfDay;

  const [hudVisible, setHudVisible] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [liveStatus, setLiveStatus] = useState<{ connected: boolean; count: number; reason?: string }>({
    connected: false,
    count: 0,
  });

  const [hud, setHud] = useState<HudSyncState>(() => ({
    camera: {
      x: 800,
      y: 1080,
      zoom: 0.44,
      mode: "overview",
      focusedFloor: null,
      followAgentId: null,
      tourActive: false,
    },
    agents: [],
    logs: [],
    elevatorFloor: 6,
  }));

  const hoveredFloorRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    lastX: number;
    lastY: number;
    lastTime: number;
  }>({ active: false, moved: false, lastX: 0, lastY: 0, lastTime: 0 });

  // Initialize Simulation, Camera, Renderer & Assets
  useEffect(() => {
    const sim = new TowerSimulation();
    const camera = new CameraController();
    const renderer = new TowerRenderer();
    simRef.current = sim;
    cameraRef.current = camera;
    rendererRef.current = renderer;

    loadTowerAssets().then((loaded) => {
      assetsRef.current = loaded;
    });

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let initialized = false;
    const handleResize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      camera.setViewport(w, h, !initialized);
      initialized = true;
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    let rafId = 0;
    let lastTs = performance.now();
    let hudAccum = 0;
    let elapsed = 0;

    const frame = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      elapsed += dt;

      sim.update(dt, elapsed);
      camera.update(dt, sim.agents, elapsed);

      renderer.render(
        ctx,
        window.innerWidth,
        window.innerHeight,
        sim,
        camera,
        assetsRef.current,
        elapsed,
        timeOfDayRef.current,
        selectedAgentRef.current,
        hoveredFloorRef.current
      );

      // Sync React HUD cleanly at ~10 Hz (never slows down 60fps canvas!)
      hudAccum += dt;
      if (hudAccum >= 0.1) {
        hudAccum = 0;
        setHud({
          camera: camera.snapshot(),
          agents: sim.agents.map((a) => ({ ...a })),
          logs: [...sim.logs],
          elevatorFloor: sim.elevator.currentFloor,
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  // Poll optional Antigravity Live Bridge every 4s
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch("/api/antigravity/live");
        if (!res.ok) return;
        const data = (await res.json()) as {
          connected: boolean;
          conversations?: LiveConversationDTO[];
          reason?: string;
        };
        if (!active) return;
        const convs = data.conversations ?? [];
        setLiveStatus({
          connected: data.connected,
          count: convs.filter((c) => c.runState === "RUN_STATE_RUNNING").length,
          reason: data.reason,
        });
        if (data.connected && convs.length > 0 && simRef.current) {
          simRef.current.applyLiveConversations(convs);
        }
      } catch {
        // stay in rich simulation mode cleanly
      }
    };
    poll();
    const timer = window.setInterval(poll, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Keyboard Camera Shortcuts (0=Overview, 1-6=Floors, S=Sócios, T=Tour, F=Follow, H=HUD, +/-=Zoom)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const cam = cameraRef.current;
      if (!cam) return;
      const key = e.key.toLowerCase();

      if (key === "0" || key === "escape") {
        cam.setTourActive(false);
        cam.goToOverview();
      } else if (key >= "1" && key <= "6") {
        cam.setTourActive(false);
        cam.goToFloor(Number(key));
      } else if (key === "l") {
        cam.setTourActive(false);
        cam.goToFloor(0);
      } else if (key === "s") {
        cam.setTourActive(false);
        cam.goToPartnersDesk();
      } else if (key === "t") {
        cam.setTourActive(!cam.tourActive);
      } else if (key === "f" && selectedAgentRef.current) {
        cam.setTourActive(false);
        cam.followAgent(selectedAgentRef.current);
      } else if (key === "h") {
        setHudVisible((v) => !v);
      } else if (key === "+" || key === "=") {
        cam.zoomByStep(1.22);
      } else if (key === "-") {
        cam.zoomByStep(0.82);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Mouse & Wheel Camera Interactions
  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    const cam = cameraRef.current;
    if (!cam) return;
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    cam.zoomAtScreenPoint(e.clientX, e.clientY, factor);
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      moved: false,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
    };
    cameraRef.current?.startDrag();
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const cam = cameraRef.current;
    const ren = rendererRef.current;
    if (!cam || !ren) return;

    const drag = dragStateRef.current;
    if (drag.active) {
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
      const now = performance.now();
      const dt = (now - drag.lastTime) / 1000;
      cam.dragBy(dx, dy, dt);
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      drag.lastTime = now;
    } else {
      const world = cam.screenToWorld(e.clientX, e.clientY);
      hoveredFloorRef.current = ren.hitTestFloor(world.x, world.y);
    }
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active) return;
    drag.active = false;
    cameraRef.current?.endDrag();

    if (!drag.moved && cameraRef.current && rendererRef.current && simRef.current) {
      const world = cameraRef.current.screenToWorld(e.clientX, e.clientY);
      const hitAgent = rendererRef.current.hitTestAgent(world.x, world.y, simRef.current.agents);
      if (hitAgent) {
        setSelectedAgentId(hitAgent.id);
        setRightOpen(true);
      } else {
        const hitFloor = rendererRef.current.hitTestFloor(world.x, world.y);
        if (hitFloor !== null && cameraRef.current.mode === "overview") {
          cameraRef.current.setTourActive(false);
          cameraRef.current.goToFloor(hitFloor);
        }
      }
    }
  }, []);

  const handleDoubleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const cam = cameraRef.current;
    const ren = rendererRef.current;
    const sim = simRef.current;
    if (!cam || !ren || !sim) return;

    cam.setTourActive(false);
    const world = cam.screenToWorld(e.clientX, e.clientY);
    const hitAgent = ren.hitTestAgent(world.x, world.y, sim.agents);
    if (hitAgent) {
      setSelectedAgentId(hitAgent.id);
      cam.followAgent(hitAgent.id);
      return;
    }
    const hitFloor = ren.hitTestFloor(world.x, world.y);
    if (hitFloor !== null) {
      if (hitFloor === 6) {
        cam.goToPartnersDesk();
      } else {
        cam.goToFloor(hitFloor);
      }
    } else {
      cam.goToOverview();
    }
  }, []);

  const selectedAgent = hud.agents.find((a) => a.id === selectedAgentId) ?? null;

  return (
    <div style={{ position: "relative", width: "100vw", height: "100vh", overflow: "hidden" }}>
      {/* Main 60 FPS Fullscreen Canvas */}
      <canvas
        ref={canvasRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        style={{ display: "block", cursor: dragStateRef.current.active ? "grabbing" : "grab" }}
      />

      {/* Minimal Floating Show-HUD Toggle when Cinema Mode is active */}
      {!hudVisible && (
        <button
          onClick={() => setHudVisible(true)}
          className="glass-btn"
          style={{
            position: "fixed",
            top: 14,
            right: 14,
            padding: "8px 14px",
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 12,
            fontWeight: 600,
            zIndex: 40,
          }}
        >
          <Eye size={14} /> Mostrar HUD (H)
        </button>
      )}

      {hudVisible && (
        <>
          {/* === TOP FLOATING COMMAND BAR === */}
          <header
            className="glass-panel"
            style={{
              position: "fixed",
              top: 14,
              left: 14,
              right: 14,
              height: 54,
              borderRadius: 14,
              padding: "0 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              zIndex: 30,
            }}
          >
            {/* Brand: Real TelTech Logo */}
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  background: "linear-gradient(135deg, rgba(14,165,233,0.28), rgba(56,189,248,0.08))",
                  border: "1px solid rgba(56,189,248,0.4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <img
                  src="/assets/teltech-logo.png"
                  alt="TelTech"
                  style={{ width: 22, height: 22, objectFit: "contain", filter: "drop-shadow(0 0 6px rgba(56,189,248,0.8))" }}
                />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: "0.04em", lineHeight: 1.1 }}>
                  TELTECH <span style={{ color: "#38bdf8" }}>TOWER</span>
                </div>
                <div className="font-mono-code" style={{ fontSize: 10, color: "#94a3b8" }}>
                  ANTIGRAVITY AGENT HARNESS · 6 ANDARES
                </div>
              </div>
            </div>

            {/* Primary Camera Presets */}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                onClick={() => {
                  cameraRef.current?.setTourActive(false);
                  cameraRef.current?.goToOverview();
                }}
                className={`glass-btn ${hud.camera.mode === "overview" && !hud.camera.tourActive ? "active" : ""}`}
                style={{ padding: "7px 12px", borderRadius: 9, display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
              >
                <Building2 size={14} /> Visão Geral
              </button>

              <button
                onClick={() => {
                  cameraRef.current?.setTourActive(false);
                  cameraRef.current?.goToPartnersDesk();
                }}
                className={`glass-btn ${hud.camera.mode === "partners" ? "active" : ""}`}
                style={{ padding: "7px 12px", borderRadius: 9, display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
              >
                <Users size={14} /> Mesa Sócios
              </button>

              <button
                onClick={() => cameraRef.current?.setTourActive(!hud.camera.tourActive)}
                className={`glass-btn ${hud.camera.tourActive ? "active" : ""}`}
                style={{ padding: "7px 12px", borderRadius: 9, display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
              >
                <Video size={14} /> {hud.camera.tourActive ? "Tour ON" : "Tour Auto"}
              </button>

              <button
                onClick={() => simRef.current?.triggerTowerSprint()}
                className="glass-btn"
                style={{
                  padding: "7px 12px",
                  borderRadius: 9,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  borderColor: "rgba(34, 211, 238, 0.35)",
                }}
              >
                <Zap size={14} color="#22d3ee" /> Sprint
              </button>
            </div>

            {/* Right Controls: Live Status, Lighting & HUD Toggle */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {/* Live Antigravity Status */}
              <div
                title={liveStatus.reason || "Ponte local ConversationService"}
                style={{
                  padding: "5px 10px",
                  borderRadius: 999,
                  background: liveStatus.connected ? "rgba(16,185,129,0.16)" : "rgba(56,189,248,0.12)",
                  border: `1px solid ${liveStatus.connected ? "rgba(52,211,153,0.45)" : "rgba(56,189,248,0.32)"}`,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 600,
                  color: liveStatus.connected ? "#6ee7b7" : "#bae6fd",
                }}
              >
                <Radio size={12} />
                {liveStatus.connected ? `Antigravity Live (${liveStatus.count})` : "Modo Simulação"}
              </div>

              {/* Time of day switcher */}
              <div
                style={{
                  display: "flex",
                  background: "rgba(15, 23, 42, 0.7)",
                  borderRadius: 9,
                  padding: 2,
                  border: "1px solid rgba(148,163,184,0.16)",
                }}
              >
                {(
                  [
                    ["night", Moon, "Noite"],
                    ["sunset", Sunset, "Pôr do Sol"],
                    ["day", Sun, "Dia"],
                  ] as const
                ).map(([id, Icon, label]) => (
                  <button
                    key={id}
                    title={label}
                    onClick={() => setTimeOfDay(id)}
                    style={{
                      padding: "5px 8px",
                      borderRadius: 7,
                      border: "none",
                      cursor: "pointer",
                      background: timeOfDay === id ? "rgba(56,189,248,0.28)" : "transparent",
                      color: timeOfDay === id ? "#e0f2fe" : "#94a3b8",
                      display: "flex",
                      alignItems: "center",
                    }}
                  >
                    <Icon size={13} />
                  </button>
                ))}
              </div>

              <button
                onClick={() => setHudVisible(false)}
                className="glass-btn"
                title="Modo Cinema (Ocultar HUD — tecla H)"
                style={{ padding: "7px 9px", borderRadius: 9, display: "flex", alignItems: "center" }}
              >
                <EyeOff size={14} />
              </button>
            </div>
          </header>

          {/* === LEFT VERTICAL ELEVATOR FLOOR SELECTOR === */}
          <aside
            className="glass-panel"
            style={{
              position: "fixed",
              left: 14,
              top: 82,
              width: 196,
              borderRadius: 14,
              padding: 10,
              display: "flex",
              flexDirection: "column",
              gap: 5,
              zIndex: 25,
            }}
          >
            <div
              className="font-mono-code"
              style={{
                fontSize: 10,
                color: "#94a3b8",
                padding: "2px 6px 6px",
                display: "flex",
                justifyContent: "space-between",
                borderBottom: "1px solid rgba(148,163,184,0.12)",
              }}
            >
              <span>ANDARES · SETORES</span>
              <span style={{ color: "#38bdf8" }}>ELV {getFloor(hud.elevatorFloor).code}</span>
            </div>

            {FLOORS.map((floor) => {
              const active = hud.camera.focusedFloor === floor.index;
              const agentsOnFloor = hud.agents.filter((a) => a.floor === floor.index);
              return (
                <button
                  key={floor.index}
                  onClick={() => {
                    cameraRef.current?.setTourActive(false);
                    if (floor.index === 6 && active) {
                      cameraRef.current?.goToPartnersDesk();
                    } else {
                      cameraRef.current?.goToFloor(floor.index);
                    }
                  }}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "8px 9px",
                    borderRadius: 10,
                    cursor: "pointer",
                    background: active ? floor.accentSoft : "rgba(15, 23, 42, 0.48)",
                    border: `1px solid ${active ? floor.accent : "rgba(148, 163, 184, 0.12)"}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    transition: "all 0.16s ease",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <span
                      className="font-mono-code"
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 6,
                        background: active ? floor.accent : "rgba(30, 41, 59, 0.9)",
                        color: active ? "#050811" : floor.accent,
                        fontSize: 11,
                        fontWeight: 800,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {floor.code}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: active ? "#ffffff" : "#dbe6f6",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {floor.shortName}
                      </div>
                      <div style={{ fontSize: 9.5, color: "#94a3b8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {floor.index === 6 ? "Tarcísio & Lucas" : `${agentsOnFloor.length} agentes`}
                      </div>
                    </div>
                  </div>
                  {/* Live activity dots */}
                  <div style={{ display: "flex", gap: 3, flexShrink: 0 }}>
                    {agentsOnFloor.slice(0, 3).map((ag) => (
                      <span
                        key={ag.id}
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: "50%",
                          background: ag.isPartner ? "#f8fafc" : floor.accent,
                          boxShadow: `0 0 6px ${floor.accent}`,
                        }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}

            {/* Quick Follow Partners */}
            <div
              style={{
                marginTop: 4,
                paddingTop: 8,
                borderTop: "1px solid rgba(148,163,184,0.12)",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 5,
              }}
            >
              {(["partner-tarcisio", "partner-lucas"] as const).map((pid) => {
                const label = pid === "partner-tarcisio" ? "Tarcísio" : "Lucas";
                const following = hud.camera.followAgentId === pid;
                return (
                  <button
                    key={pid}
                    onClick={() => {
                      setSelectedAgentId(pid);
                      setRightOpen(true);
                      cameraRef.current?.setTourActive(false);
                      cameraRef.current?.followAgent(pid);
                    }}
                    className={`glass-btn ${following ? "active" : ""}`}
                    style={{
                      padding: "6px 6px",
                      borderRadius: 8,
                      fontSize: 11,
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 4,
                    }}
                  >
                    <Crosshair size={11} /> {label}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* === RIGHT INSPECTOR & DIRECTOR PANEL === */}
          <aside
            className="glass-panel"
            style={{
              position: "fixed",
              right: 14,
              top: 82,
              width: rightOpen ? 276 : 44,
              maxHeight: "calc(100vh - 154px)",
              borderRadius: 14,
              padding: rightOpen ? 12 : 6,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              overflow: "hidden",
              zIndex: 25,
              transition: "width 0.2s ease",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              {rightOpen && (
                <span className="font-mono-code" style={{ fontSize: 10.5, fontWeight: 700, color: "#94a3b8" }}>
                  COMANDO & TELEMETRIA
                </span>
              )}
              <button
                onClick={() => setRightOpen((v) => !v)}
                className="glass-btn"
                style={{ padding: "4px 7px", borderRadius: 7, fontSize: 11 }}
                title={rightOpen ? "Recolher painel" : "Expandir painel"}
              >
                {rightOpen ? "›" : "‹"}
              </button>
            </div>

            {rightOpen && (
              <>
                {/* Selected Agent Card */}
                {selectedAgent && (
                  <div
                    style={{
                      background: "rgba(15, 23, 42, 0.72)",
                      border: `1px solid ${selectedAgent.statusColor}55`,
                      borderRadius: 12,
                      padding: 10,
                      display: "flex",
                      flexDirection: "column",
                      gap: 9,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {selectedAgent.spriteKey ? (
                        <img
                          src={`/sprites/${selectedAgent.spriteKey}_parado.png`}
                          alt={selectedAgent.name}
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 10,
                            background: "rgba(30, 41, 59, 0.9)",
                            objectFit: "contain",
                            padding: 2,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 10,
                            background: `${selectedAgent.statusColor}25`,
                            border: `1px solid ${selectedAgent.statusColor}66`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: selectedAgent.statusColor,
                          }}
                        >
                          <Sparkles size={18} />
                        </div>
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 800, color: "#ffffff" }}>
                          {selectedAgent.name}
                        </div>
                        <div style={{ fontSize: 10.5, color: "#94a3b8" }}>{selectedAgent.role}</div>
                        <div
                          className="font-mono-code"
                          style={{ fontSize: 10, color: selectedAgent.statusColor, marginTop: 2 }}
                        >
                          {getFloor(selectedAgent.floor).code} · {selectedAgent.statusText}
                        </div>
                      </div>
                    </div>

                    {/* Camera Follow + Pose Controls */}
                    <div style={{ display: "flex", gap: 5 }}>
                      <button
                        onClick={() => {
                          cameraRef.current?.setTourActive(false);
                          if (hud.camera.followAgentId === selectedAgent.id) {
                            cameraRef.current?.goToFloor(selectedAgent.floor);
                          } else {
                            cameraRef.current?.followAgent(selectedAgent.id);
                          }
                        }}
                        className={`glass-btn ${hud.camera.followAgentId === selectedAgent.id ? "active" : ""}`}
                        style={{
                          flex: 1,
                          padding: "6px 8px",
                          borderRadius: 8,
                          fontSize: 11,
                          fontWeight: 700,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 5,
                        }}
                      >
                        <Camera size={12} />
                        {hud.camera.followAgentId === selectedAgent.id ? "Seguindo" : "Seguir (F)"}
                      </button>

                      {(["working", "thinking", "idle"] as AgentPose[]).map((p) => (
                        <button
                          key={p}
                          onClick={() => simRef.current?.setAgentPose(selectedAgent.id, p)}
                          className={`glass-btn ${selectedAgent.pose === p ? "active" : ""}`}
                          title={p === "working" ? "Trabalhando" : p === "thinking" ? "Pensando" : "Parado"}
                          style={{ padding: "6px 7px", borderRadius: 8, fontSize: 10.5, fontWeight: 700 }}
                        >
                          {p === "working" ? "PC" : p === "thinking" ? "···" : "OK"}
                        </button>
                      ))}
                    </div>

                    {/* Send Agent via Glass Elevator to Any Floor */}
                    <div>
                      <div className="font-mono-code" style={{ fontSize: 9.5, color: "#94a3b8", marginBottom: 4 }}>
                        ENVIAR PELO ELEVADOR PARA:
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
                        {FLOORS.filter((f) => f.index >= 0).map((f) => (
                          <button
                            key={f.index}
                            onClick={() => {
                              simRef.current?.commandAgentToFloor(selectedAgent.id, f.index);
                              cameraRef.current?.setTourActive(false);
                              cameraRef.current?.followAgent(selectedAgent.id);
                            }}
                            className="glass-btn font-mono-code"
                            style={{
                              padding: "4px 4px",
                              borderRadius: 6,
                              fontSize: 10,
                              fontWeight: 700,
                              borderColor: selectedAgent.targetFloor === f.index ? f.accent : undefined,
                            }}
                            title={f.name}
                          >
                            {f.code}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Quick Partner Command */}
                <button
                  onClick={() => {
                    simRef.current?.summonPartnersToDesk();
                    cameraRef.current?.setTourActive(false);
                    cameraRef.current?.goToPartnersDesk();
                  }}
                  className="glass-btn"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 10,
                    fontSize: 11.5,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                    borderColor: "rgba(56, 189, 248, 0.35)",
                  }}
                >
                  <Play size={12} color="#38bdf8" /> Chamar Sócios p/ Mesa
                </button>

                {/* Live Activity Log */}
                <div style={{ display: "flex", flexDirection: "column", gap: 5, overflowY: "auto", maxHeight: 240 }}>
                  <div className="font-mono-code" style={{ fontSize: 10, color: "#94a3b8" }}>
                    ATIVIDADE DA TORRE
                  </div>
                  {hud.logs.slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      style={{
                        padding: "6px 8px",
                        borderRadius: 8,
                        background: "rgba(15, 23, 42, 0.55)",
                        borderLeft: `2.5px solid ${log.accent}`,
                        fontSize: 11,
                        lineHeight: 1.32,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, color: "#94a3b8" }}>
                        <span style={{ fontWeight: 700, color: "#e2e8f0" }}>{log.agentName}</span>
                        <span className="font-mono-code">{log.time}</span>
                      </div>
                      <div style={{ color: "#cbd5e1", marginTop: 1 }}>{log.message}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </aside>

          {/* === BOTTOM-RIGHT ZOOM CONTROLS & SHORTCUTS === */}
          <div
            style={{
              position: "fixed",
              bottom: 14,
              right: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
              zIndex: 30,
            }}
          >
            <div
              className="glass-panel font-mono-code"
              style={{
                padding: "7px 12px",
                borderRadius: 10,
                fontSize: 10.5,
                color: "#94a3b8",
              }}
            >
              Scroll: Zoom · Arrastar: Mover · 0-6: Andares · S: Sócios · T: Tour
            </div>

            <div
              className="glass-panel"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: 4,
                borderRadius: 10,
              }}
            >
              <button
                onClick={() => cameraRef.current?.zoomByStep(0.8)}
                className="glass-btn"
                style={{ padding: "5px 7px", borderRadius: 7, display: "flex" }}
                title="Afastar (-)"
              >
                <ZoomOut size={14} />
              </button>
              <span
                className="font-mono-code"
                style={{ minWidth: 44, textAlign: "center", fontSize: 11, fontWeight: 700, color: "#e2e8f0" }}
              >
                {Math.round(hud.camera.zoom * 100)}%
              </span>
              <button
                onClick={() => cameraRef.current?.zoomByStep(1.25)}
                className="glass-btn"
                style={{ padding: "5px 7px", borderRadius: 7, display: "flex" }}
                title="Aproximar (+)"
              >
                <ZoomIn size={14} />
              </button>
              <button
                onClick={() => {
                  cameraRef.current?.setTourActive(false);
                  cameraRef.current?.goToOverview();
                }}
                className="glass-btn"
                style={{ padding: "5px 7px", borderRadius: 7, display: "flex" }}
                title="Resetar Visão Geral (0)"
              >
                <Maximize2 size={14} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
