import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileCode2,
  Grid,
  Minus,
  MousePointer2,
  Pencil,
  Redo2,
  RotateCw,
  Send,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import { SpacecraftSpec } from '../types/spacecraft';

type ToolId = 'select' | 'pen' | 'line' | 'text';

type StampKind =
  | 'hull'
  | 'cone'
  | 'docking'
  | 'engine'
  | 'radiator'
  | 'solar'
  | 'centrifuge'
  | 'cargo'
  | 'rcs';

interface StampItem {
  kind: 'stamp';
  id: string;
  stampType: StampKind;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  color: string;
}

interface StrokeItem {
  kind: 'pen' | 'line';
  id: string;
  points: Array<{ x: number; y: number }>;
  color: string;
  width: number;
}

interface TextItem {
  kind: 'text';
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
}

type CanvasItem = StampItem | StrokeItem | TextItem;

interface DesignCanvasViewProps {
  activeVessel: SpacecraftSpec;
  onSendToAiConcept: (prompt: string) => void;
}

const CANVAS_W = 1040;
const CANVAS_H = 600;
const GRID_PX = 20;
const PX_PER_METER = 10;

const STAMP_PALETTE: Array<{
  type: StampKind;
  label: string;
  w: number;
  h: number;
  color: string;
}> = [
  { type: 'hull', label: 'Hull Module', w: 120, h: 48, color: '#94a3b8' },
  { type: 'cone', label: 'Command Cone', w: 72, h: 46, color: '#cbd5e1' },
  { type: 'docking', label: 'UDC-18 Docking', w: 28, h: 24, color: '#38bdf8' },
  { type: 'engine', label: 'Fusion Engine', w: 68, h: 44, color: '#f59e0b' },
  { type: 'radiator', label: 'Radiator Wing', w: 96, h: 36, color: '#fb7185' },
  { type: 'solar', label: 'Solar Wing', w: 112, h: 34, color: '#60a5fa' },
  { type: 'centrifuge', label: 'Centrifuge Ring', w: 40, h: 128, color: '#22d3ee' },
  { type: 'cargo', label: 'Cargo Pod', w: 80, h: 40, color: '#a3e635' },
  { type: 'rcs', label: 'RCS Thruster', w: 22, h: 16, color: '#fb923c' },
];

function buildStarterItems(vessel: SpacecraftSpec): CanvasItem[] {
  const cy = CANVAS_H / 2;
  const cx = CANVAS_W / 2;
  const items: CanvasItem[] = [
    {
      kind: 'stamp',
      id: 'st-eng-1',
      stampType: 'engine',
      label: 'Fusion Engine',
      x: cx - 220,
      y: cy - 22,
      w: 68,
      h: 44,
      rotation: 0,
      color: '#f59e0b',
    },
    {
      kind: 'stamp',
      id: 'st-hull-1',
      stampType: 'hull',
      label: 'Core Truss / Tanks',
      x: cx - 150,
      y: cy - 24,
      w: 160,
      h: 48,
      rotation: 0,
      color: '#94a3b8',
    },
    {
      kind: 'stamp',
      id: 'st-hull-2',
      stampType: 'hull',
      label: 'Hab Module',
      x: cx + 10,
      y: cy - 24,
      w: 120,
      h: 48,
      rotation: 0,
      color: '#94a3b8',
    },
    {
      kind: 'stamp',
      id: 'st-cone-1',
      stampType: 'cone',
      label: 'Command Cone',
      x: cx + 130,
      y: cy - 23,
      w: 72,
      h: 46,
      rotation: 0,
      color: '#cbd5e1',
    },
    {
      kind: 'stamp',
      id: 'st-dock-1',
      stampType: 'docking',
      label: 'UDC-18',
      x: cx + 202,
      y: cy - 12,
      w: 24,
      h: 24,
      rotation: 0,
      color: '#38bdf8',
    },
    {
      kind: 'stamp',
      id: 'st-rad-top',
      stampType: 'radiator',
      label: 'Radiator Wing',
      x: cx - 132,
      y: cy - 108,
      w: 112,
      h: 64,
      rotation: 0,
      color: '#fb7185',
    },
    {
      kind: 'stamp',
      id: 'st-rad-bot',
      stampType: 'radiator',
      label: 'Radiator Wing',
      x: cx - 132,
      y: cy + 44,
      w: 112,
      h: 64,
      rotation: 0,
      color: '#fb7185',
    },
    {
      kind: 'stamp',
      id: 'st-rcs-1',
      stampType: 'rcs',
      label: 'RCS',
      x: cx + 114,
      y: cy - 42,
      w: 22,
      h: 16,
      rotation: 0,
      color: '#fb923c',
    },
    {
      kind: 'stamp',
      id: 'st-rcs-2',
      stampType: 'rcs',
      label: 'RCS',
      x: cx + 114,
      y: cy + 26,
      w: 22,
      h: 16,
      rotation: 0,
      color: '#fb923c',
    },
  ];

  if (vessel.hasCentrifuge) {
    items.push({
      kind: 'stamp',
      id: 'st-cent-1',
      stampType: 'centrifuge',
      label: 'Centrifuge Ring',
      x: cx + 20,
      y: cy - 92,
      w: 36,
      h: 184,
      rotation: 0,
      color: '#22d3ee',
    });
  }

  if (vessel.hasSolarWings) {
    items.push(
      {
        kind: 'stamp',
        id: 'st-sol-1',
        stampType: 'solar',
        label: 'Solar Wing',
        x: cx - 40,
        y: cy - 130,
        w: 96,
        h: 42,
        rotation: 0,
        color: '#60a5fa',
      },
      {
        kind: 'stamp',
        id: 'st-sol-2',
        stampType: 'solar',
        label: 'Solar Wing',
        x: cx - 40,
        y: cy + 88,
        w: 96,
        h: 42,
        rotation: 0,
        color: '#60a5fa',
      }
    );
  }

  if (vessel.hasCargoDoors) {
    items.push({
      kind: 'stamp',
      id: 'st-cargo-1',
      stampType: 'cargo',
      label: 'Cargo Pod',
      x: cx - 50,
      y: cy - 20,
      w: 88,
      h: 40,
      rotation: 0,
      color: '#a3e635',
    });
  }

  items.push({
    kind: 'text',
    id: 'txt-title',
    text: `${vessel.designation} ${vessel.name} — Concept Layout`,
    x: cx - 220,
    y: cy - 150,
    color: '#e2e8f0',
  });

  return items;
}

function drawStampShape(
  ctx: CanvasRenderingContext2D,
  s: StampItem,
  selected: boolean
) {
  ctx.save();
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  ctx.translate(cx, cy);
  ctx.rotate((s.rotation * Math.PI) / 180);

  const hw = s.w / 2;
  const hh = s.h / 2;

  ctx.fillStyle = `${s.color}28`;
  ctx.strokeStyle = selected ? '#38bdf8' : s.color;
  ctx.lineWidth = selected ? 2.2 : 1.5;

  if (s.stampType === 'cone') {
    ctx.beginPath();
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh * 0.25);
    ctx.lineTo(hw, hh * 0.25);
    ctx.lineTo(-hw, hh);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (s.stampType === 'engine') {
    // Thruster bell + chamber
    ctx.beginPath();
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw * 0.15, -hh * 0.48);
    ctx.lineTo(hw, -hh * 0.48);
    ctx.lineTo(hw, hh * 0.48);
    ctx.lineTo(hw * 0.15, hh * 0.48);
    ctx.lineTo(-hw, hh);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Internal nozzle ribs
    ctx.beginPath();
    ctx.moveTo(-hw * 0.45, -hh * 0.72);
    ctx.lineTo(-hw * 0.45, hh * 0.72);
    ctx.stroke();
  } else if (s.stampType === 'radiator') {
    ctx.fillRect(-hw, -hh, s.w, s.h);
    ctx.strokeRect(-hw, -hh, s.w, s.h);
    ctx.strokeStyle = `${s.color}80`;
    ctx.lineWidth = 1;
    for (let x = -hw + 14; x < hw; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, -hh);
      ctx.lineTo(x, hh);
      ctx.stroke();
    }
  } else if (s.stampType === 'solar') {
    ctx.fillRect(-hw, -hh, s.w, s.h);
    ctx.strokeRect(-hw, -hh, s.w, s.h);
    ctx.strokeStyle = `${s.color}88`;
    ctx.lineWidth = 1;
    for (let x = -hw + 16; x < hw; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, -hh);
      ctx.lineTo(x, hh);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.lineTo(hw, 0);
    ctx.stroke();
  } else if (s.stampType === 'centrifuge') {
    // Rotating ring edge-on silhouette with central spokes
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, s.w, s.h, Math.min(hw, 12));
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(0, hh);
    ctx.stroke();
  } else if (s.stampType === 'docking') {
    ctx.fillRect(-hw, -hh, s.w, s.h);
    ctx.strokeRect(-hw, -hh, s.w, s.h);
    ctx.beginPath();
    ctx.moveTo(hw * 0.45, -hh * 0.7);
    ctx.lineTo(hw * 0.45, hh * 0.7);
    ctx.stroke();
  } else if (s.stampType === 'cargo') {
    ctx.fillRect(-hw, -hh, s.w, s.h);
    ctx.strokeRect(-hw, -hh, s.w, s.h);
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(-hw + 5, -hh + 5, s.w - 10, s.h - 10);
    ctx.setLineDash([]);
  } else if (s.stampType === 'rcs') {
    ctx.fillRect(-hw, -hh, s.w, s.h);
    ctx.strokeRect(-hw, -hh, s.w, s.h);
  } else {
    // Hull module with frame lines
    ctx.fillRect(-hw, -hh, s.w, s.h);
    ctx.strokeRect(-hw, -hh, s.w, s.h);
    ctx.strokeStyle = `${s.color}66`;
    ctx.lineWidth = 1;
    for (let x = -hw + 24; x < hw; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, -hh);
      ctx.lineTo(x, hh);
      ctx.stroke();
    }
  }

  // Subtle module label inside wider stamps
  if (s.w >= 48 && s.h >= 24) {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.label, 0, 0, s.w - 8);
  }

  if (selected) {
    ctx.strokeStyle = '#38bdf8';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;
    ctx.strokeRect(-hw - 4, -hh - 4, s.w + 8, s.h + 8);
    ctx.setLineDash([]);
  }

  ctx.restore();
}

function hitTestItem(item: CanvasItem, px: number, py: number): boolean {
  if (item.kind === 'stamp') {
    return px >= item.x - 4 && px <= item.x + item.w + 4 && py >= item.y - 4 && py <= item.y + item.h + 4;
  }
  if (item.kind === 'text') {
    return px >= item.x - 4 && px <= item.x + item.text.length * 7 + 8 && py >= item.y - 14 && py <= item.y + 6;
  }
  return item.points.some((pt) => Math.hypot(pt.x - px, pt.y - py) < 10);
}

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export const DesignCanvasView: React.FC<DesignCanvasViewProps> = ({
  activeVessel,
  onSendToAiConcept,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [items, setItems] = useState<CanvasItem[]>(() => buildStarterItems(activeVessel));
  const [history, setHistory] = useState<CanvasItem[][]>([]);
  const [redoStack, setRedoStack] = useState<CanvasItem[][]>([]);

  const [tool, setTool] = useState<ToolId>('select');
  const [strokeColor, setStrokeColor] = useState('#38bdf8');
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const dragRef = useRef<{
    mode: 'move' | 'pen' | 'line';
    itemId?: string;
    offsetX: number;
    offsetY: number;
    snapshot: CanvasItem[];
  } | null>(null);
  const [previewStroke, setPreviewStroke] = useState<StrokeItem | null>(null);

  const snap = useCallback(
    (v: number) => (snapToGrid ? Math.round(v / GRID_PX) * GRID_PX : v),
    [snapToGrid]
  );

  const pushHistory = useCallback((prev: CanvasItem[]) => {
    setHistory((h) => [...h.slice(-24), prev]);
    setRedoStack([]);
  }, []);

  const flashNote = useCallback((msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => {
      setStatusNote((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const renderCanvas = useCallback(
    (ctx: CanvasRenderingContext2D, includeSelection: boolean, includeTitleBlock: boolean) => {
      ctx.fillStyle = '#080C12';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Metric drafting grid
      ctx.strokeStyle = '#131d2d';
      ctx.lineWidth = 1;
      for (let x = 0; x <= CANVAS_W; x += GRID_PX) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_H);
        ctx.stroke();
      }
      for (let y = 0; y <= CANVAS_H; y += GRID_PX) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_W, y);
        ctx.stroke();
      }

      // Major 10 m gridlines
      ctx.strokeStyle = '#1c2c44';
      for (let x = 0; x <= CANVAS_W; x += GRID_PX * 5) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_H);
        ctx.stroke();
      }
      for (let y = 0; y <= CANVAS_H; y += GRID_PX * 5) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_W, y);
        ctx.stroke();
      }

      // Subtle datum centerline
      ctx.strokeStyle = '#1e3a5f';
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(0, CANVAS_H / 2);
      ctx.lineTo(CANVAS_W, CANVAS_H / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      items.forEach((item) => {
        const isSel = includeSelection && item.id === selectedId;
        if (item.kind === 'stamp') {
          drawStampShape(ctx, item, isSel);
        } else if (item.kind === 'pen' || item.kind === 'line') {
          if (item.points.length < 2) return;
          ctx.save();
          ctx.strokeStyle = isSel ? '#38bdf8' : item.color;
          ctx.lineWidth = isSel ? item.width + 1 : item.width;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(item.points[0].x, item.points[0].y);
          for (let i = 1; i < item.points.length; i++) {
            ctx.lineTo(item.points[i].x, item.points[i].y);
          }
          ctx.stroke();
          ctx.restore();
        } else if (item.kind === 'text') {
          ctx.save();
          ctx.fillStyle = isSel ? '#38bdf8' : item.color;
          ctx.font = '13px "JetBrains Mono", monospace';
          ctx.fillText(item.text, item.x, item.y);
          ctx.restore();
        }
      });

      if (previewStroke && previewStroke.points.length >= 2) {
        ctx.save();
        ctx.strokeStyle = previewStroke.color;
        ctx.lineWidth = previewStroke.width;
        ctx.setLineDash(previewStroke.kind === 'line' ? [5, 4] : []);
        ctx.beginPath();
        ctx.moveTo(previewStroke.points[0].x, previewStroke.points[0].y);
        for (let i = 1; i < previewStroke.points.length; i++) {
          ctx.lineTo(previewStroke.points[i].x, previewStroke.points[i].y);
        }
        ctx.stroke();
        ctx.restore();
      }

      if (includeTitleBlock) {
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1;
        ctx.strokeRect(12, 12, CANVAS_W - 24, CANVAS_H - 24);
        ctx.fillStyle = '#0D1420';
        ctx.fillRect(CANVAS_W - 290, CANVAS_H - 58, 278, 46);
        ctx.strokeRect(CANVAS_W - 290, CANVAS_H - 58, 278, 46);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        ctx.fillText('AEGIS YARD · CONCEPT SHEET', CANVAS_W - 278, CANVAS_H - 38);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(
          `SCALE: 10 px = 1 m · ${activeVessel.designation} ${activeVessel.name}`,
          CANVAS_W - 278,
          CANVAS_H - 22
        );
      }
    },
    [items, selectedId, previewStroke, activeVessel.designation, activeVessel.name]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderCanvas(ctx, true, false);
  }, [renderCanvas]);

  const metrics = useMemo(() => {
    const stamps = items.filter((i): i is StampItem => i.kind === 'stamp');
    if (stamps.length === 0) {
      return { lengthM: 0, beamM: 0, counts: {} as Record<string, number> };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const counts: Record<string, number> = {};
    stamps.forEach((s) => {
      minX = Math.min(minX, s.x);
      maxX = Math.max(maxX, s.x + s.w);
      minY = Math.min(minY, s.y);
      maxY = Math.max(maxY, s.y + s.h);
      counts[s.stampType] = (counts[s.stampType] ?? 0) + 1;
    });
    return {
      lengthM: Number(((maxX - minX) / PX_PER_METER).toFixed(1)),
      beamM: Number(((maxY - minY) / PX_PER_METER).toFixed(1)),
      counts,
    };
  }, [items]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === 'text') {
      const label = textDraft.trim() || 'Section Note';
      pushHistory(items);
      const id = `txt-${Date.now()}`;
      setItems((prev) => [
        ...prev,
        { kind: 'text', id, text: label, x: snap(pt.x), y: snap(pt.y), color: strokeColor },
      ]);
      setSelectedId(id);
      setTextDraft('');
      setTool('select');
      return;
    }

    if (tool === 'pen' || tool === 'line') {
      const p = tool === 'line' ? { x: snap(pt.x), y: snap(pt.y) } : pt;
      dragRef.current = {
        mode: tool,
        offsetX: 0,
        offsetY: 0,
        snapshot: items,
      };
      setPreviewStroke({
        kind: tool,
        id: `str-${Date.now()}`,
        points: [p, p],
        color: strokeColor,
        width: 2.2,
      });
      return;
    }

    // Select & move top-most hit
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (hitTestItem(item, pt.x, pt.y)) {
        setSelectedId(item.id);
        if (item.kind === 'stamp' || item.kind === 'text') {
          dragRef.current = {
            mode: 'move',
            itemId: item.id,
            offsetX: pt.x - item.x,
            offsetY: pt.y - item.y,
            snapshot: items,
          };
        }
        return;
      }
    }
    setSelectedId(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = getCanvasPoint(e);

    if (drag.mode === 'move' && drag.itemId) {
      const nx = snap(pt.x - drag.offsetX);
      const ny = snap(pt.y - drag.offsetY);
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== drag.itemId) return it;
          if (it.kind === 'stamp' || it.kind === 'text') {
            return { ...it, x: nx, y: ny };
          }
          return it;
        })
      );
    } else if (drag.mode === 'pen' && previewStroke) {
      setPreviewStroke({
        ...previewStroke,
        points: [...previewStroke.points, pt],
      });
    } else if (drag.mode === 'line' && previewStroke) {
      setPreviewStroke({
        ...previewStroke,
        points: [previewStroke.points[0], { x: snap(pt.x), y: snap(pt.y) }],
      });
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.mode === 'move') {
      pushHistory(drag.snapshot);
    } else if (previewStroke && previewStroke.points.length >= 2) {
      pushHistory(drag.snapshot);
      setItems((prev) => [...prev, previewStroke]);
      setSelectedId(previewStroke.id);
    }
    dragRef.current = null;
    setPreviewStroke(null);
  };

  const addStamp = (def: (typeof STAMP_PALETTE)[number]) => {
    pushHistory(items);
    const jitter = (items.length % 5) * 16 - 32;
    const id = `st-${Date.now()}-${Math.floor(Math.random() * 100)}`;
    const next: StampItem = {
      kind: 'stamp',
      id,
      stampType: def.type,
      label: def.label,
      x: snap(CANVAS_W / 2 - def.w / 2 + jitter),
      y: snap(CANVAS_H / 2 - def.h / 2 + jitter),
      w: def.w,
      h: def.h,
      rotation: 0,
      color: def.color,
    };
    setItems((prev) => [...prev, next]);
    setSelectedId(id);
    setTool('select');
  };

  const rotateSelected = () => {
    if (!selectedId) return;
    pushHistory(items);
    setItems((prev) =>
      prev.map((it) =>
        it.id === selectedId && it.kind === 'stamp'
          ? { ...it, rotation: (it.rotation + 90) % 360 }
          : it
      )
    );
  };

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    pushHistory(items);
    setItems((prev) => prev.filter((it) => it.id !== selectedId));
    setSelectedId(null);
  }, [items, pushHistory, selectedId]);

  const undo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setRedoStack((r) => [...r, items]);
    setHistory((h) => h.slice(0, -1));
    setItems(prev);
  }, [history, items]);

  const redo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistory((h) => [...h, items]);
    setRedoStack((r) => r.slice(0, -1));
    setItems(next);
  }, [items, redoStack]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) {
          e.preventDefault();
          deleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteSelected, redo, selectedId, undo]);

  const exportPngForCanva = () => {
    const offscreen = document.createElement('canvas');
    offscreen.width = CANVAS_W;
    offscreen.height = CANVAS_H;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;
    renderCanvas(ctx, false, true);
    const url = offscreen.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeVessel.designation.toLowerCase()}-canva-concept.png`;
    a.click();
    flashNote('Exported PNG ready to drag into Canva.');
  };

  const exportSvg = () => {
    const elements: string[] = [
      `<rect width="${CANVAS_W}" height="${CANVAS_H}" fill="#080C12"/>`,
      `<line x1="0" y1="${CANVAS_H / 2}" x2="${CANVAS_W}" y2="${CANVAS_H / 2}" stroke="#1e3a5f" stroke-dasharray="8 6"/>`,
    ];
    items.forEach((it) => {
      if (it.kind === 'stamp') {
        const cx = it.x + it.w / 2;
        const cy = it.y + it.h / 2;
        elements.push(
          `<g transform="translate(${cx},${cy}) rotate(${it.rotation})">` +
            `<rect x="${-it.w / 2}" y="${-it.h / 2}" width="${it.w}" height="${it.h}" fill="${it.color}28" stroke="${it.color}" stroke-width="1.5"/>` +
            `<text x="0" y="4" fill="#e2e8f0" font-family="monospace" font-size="10" text-anchor="middle">${escapeXml(it.label)}</text>` +
            `</g>`
        );
      } else if ((it.kind === 'pen' || it.kind === 'line') && it.points.length >= 2) {
        const pts = it.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        elements.push(
          `<polyline points="${pts}" fill="none" stroke="${it.color}" stroke-width="${it.width}" stroke-linecap="round"/>`
        );
      } else if (it.kind === 'text') {
        elements.push(
          `<text x="${it.x}" y="${it.y}" fill="${it.color}" font-family="monospace" font-size="13">${escapeXml(it.text)}</text>`
        );
      }
    });
    const svg = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_W}" height="${CANVAS_H}" viewBox="0 0 ${CANVAS_W} ${CANVAS_H}">${elements.join('')}</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeVessel.designation.toLowerCase()}-concept.svg`;
    a.click();
    URL.revokeObjectURL(url);
    flashNote('Exported vector SVG ready for Canva or CAD reference.');
  };

  const handleSendToAi = () => {
    const partsSummary = Object.entries(metrics.counts)
      .map(([k, n]) => `${n}× ${k}`)
      .join(', ');
    const hasCentrifuge = Boolean(metrics.counts['centrifuge']);
    const hasSolar = Boolean(metrics.counts['solar']);
    const hasCargo = Boolean(metrics.counts['cargo']);
    const notes = items
      .filter((i): i is TextItem => i.kind === 'text')
      .map((t) => t.text)
      .join('; ');
    const prompt =
      `Design a near-future spacecraft from my 2D concept canvas layout: estimated envelope ${metrics.lengthM} m long by ${metrics.beamM} m beam. ` +
      `Modules placed: ${partsSummary || 'custom hull layout'}. ` +
      `${hasCentrifuge ? 'Include a rotating centrifuge hab ring. ' : ''}` +
      `${hasSolar ? 'Include deployable solar arrays. ' : ''}` +
      `${hasCargo ? 'Include ventral cargo bay doors. ' : ''}` +
      `Standardize to UDC-18 docking ports and 480 V bus.${notes ? ` Canvas notes: ${notes}` : ''}`;
    onSendToAiConcept(prompt);
  };

  const selectedItem = items.find((i) => i.id === selectedId) ?? null;

  return (
    <div className="flex h-full flex-col bg-[#080C12] text-slate-200">
      {/* Top Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0B111A] px-5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['select', 'Select', MousePointer2],
              ['pen', 'Pen', Pencil],
              ['line', 'Line', Minus],
              ['text', 'Text', Type],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setTool(id)}
              className={`flex items-center gap-1.5 border px-2.5 py-1.5 font-medium whitespace-nowrap shrink-0 ${
                tool === id
                  ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}

          {tool === 'text' && (
            <input
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
              placeholder="Label text, then click canvas..."
              className="ml-1 w-48 border border-sky-500/50 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:outline-none"
            />
          )}

          <div className="mx-1 h-5 w-px bg-slate-800" />

          {['#38bdf8', '#f59e0b', '#fb7185', '#a3e635', '#e2e8f0'].map((c) => (
            <button
              key={c}
              onClick={() => setStrokeColor(c)}
              aria-label={`Set stroke color ${c}`}
              className={`h-5 w-5 border ${
                strokeColor === c ? 'border-white scale-110' : 'border-slate-700'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}

          <div className="mx-1 h-5 w-px bg-slate-800" />

          <button
            onClick={() => setSnapToGrid((v) => !v)}
            className={`flex items-center gap-1 border px-2 py-1.5 whitespace-nowrap ${
              snapToGrid
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            Snap
          </button>

          <button
            onClick={undo}
            disabled={history.length === 0}
            className="border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={redoStack.length === 0}
            className="border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
            title="Redo"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          {selectedItem?.kind === 'stamp' && (
            <button
              onClick={rotateSelected}
              className="border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800"
              title="Rotate selected 90°"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={deleteSelected}
            disabled={!selectedId}
            className="border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-rose-400 disabled:opacity-35"
            title="Delete selected"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={exportPngForCanva}
            className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-100 hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-sky-400" />
            Export PNG (Canva)
          </button>
          <button
            onClick={exportSvg}
            className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <FileCode2 className="h-3.5 w-3.5 text-slate-400" />
            Export SVG
          </button>
          <button
            onClick={handleSendToAi}
            className="flex items-center gap-1.5 bg-sky-500 px-3 py-1.5 font-medium text-slate-950 hover:bg-sky-400 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" />
            Send to AI Concept
          </button>
        </div>
      </div>

      {/* Main Split: Stamp Library Sidebar + Drafting Canvas */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <aside className="w-60 shrink-0 overflow-y-auto border-r border-slate-800 bg-[#0A0F18] p-4 space-y-5 text-xs">
          <div>
            <div className="font-mono text-[10px] text-sky-400">COMPONENT STAMPS</div>
            <p className="mt-1 text-[11px] text-slate-400">
              Click any module to drop onto the drafting sheet, then drag to compose.
            </p>
            <div className="mt-3 space-y-1.5">
              {STAMP_PALETTE.map((def) => (
                <button
                  key={def.type}
                  onClick={() => addStamp(def)}
                  className="flex w-full items-center justify-between border border-slate-800 bg-[#0F1622] px-2.5 py-2 text-left text-slate-200 hover:border-slate-600 hover:bg-slate-800/70 transition-colors"
                >
                  <span>{def.label}</span>
                  <span
                    className="h-2.5 w-2.5 shrink-0"
                    style={{ backgroundColor: def.color }}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-800 pt-4 space-y-2 font-mono tabular-nums">
            <div className="text-[10px] text-slate-500">ESTIMATED ENVELOPE</div>
            <div className="flex justify-between">
              <span className="text-slate-400">Length</span>
              <span className="text-slate-100">{metrics.lengthM.toFixed(1)} m</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Beam</span>
              <span className="text-slate-100">{metrics.beamM.toFixed(1)} m</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Items</span>
              <span className="text-slate-100">{items.length}</span>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-4 space-y-2">
            <button
              onClick={() => {
                pushHistory(items);
                setItems(buildStarterItems(activeVessel));
                setSelectedId(null);
              }}
              className="w-full border border-slate-700 bg-slate-900 py-1.5 text-slate-200 hover:bg-slate-800"
            >
              Load {activeVessel.name} Template
            </button>
            <button
              onClick={() => {
                pushHistory(items);
                setItems([]);
                setSelectedId(null);
              }}
              className="w-full border border-slate-800 bg-transparent py-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
            >
              Clear Sheet
            </button>
          </div>

          <p className="border-t border-slate-800 pt-3 text-[11px] leading-relaxed text-slate-500">
            Exported PNG and SVG layers drop straight into Canva for concept decks, mission briefs, and presentation boards.
          </p>
        </aside>

        {/* Responsive Canvas Stage */}
        <div className="flex flex-1 flex-col items-center justify-center overflow-auto bg-[#06090F] p-5">
          {statusNote && (
            <div className="mb-3 border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] text-emerald-300">
              {statusNote}
            </div>
          )}
          <div className="border border-slate-800 shadow-2xl">
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`block max-w-full h-auto touch-none ${
                tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
              }`}
            />
          </div>
          <div className="mt-2.5 flex w-full max-w-[1040px] items-center justify-between font-mono text-[10px] text-slate-500 tabular-nums">
            <span>Grid: 2.0 m minor · 10.0 m major · Scale 10 px/m</span>
            <span>Ctrl+Z undo · Del remove selected · Drag to position</span>
          </div>
        </div>
      </div>
    </div>
  );
};
