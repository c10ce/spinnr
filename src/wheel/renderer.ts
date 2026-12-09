import type { LookSettings } from "../core/types";
import { getImage } from "../core/assets";
import { textColorFor, themeOf } from "../core/themes";
import { TAU, type Slice } from "./geometry";
import { layoutLabel, LINE_OFFSET, type Measure } from "./labels";

export interface DrawOptions {
  rotation: number;
  slices: readonly Slice[];
  look: LookSettings;
  /** Index of the slice to highlight (the winner); others are dimmed. */
  highlight?: number;
  /** Called when a lazily-loaded image becomes ready. */
  requestRedraw: () => void;
}

export function sliceColor(slice: Slice, index: number, count: number, look: LookSettings): string {
  if (slice.entry.color) return slice.entry.color;
  const colors = themeOf(look.theme).colors;
  let c = colors[index % colors.length];
  // Avoid the last slice matching the first when wrapping around.
  if (count > 1 && index === count - 1 && c === colors[0] && colors.length > 2) {
    c = colors[(index + 1) % colors.length];
  }
  return c;
}

export function drawWheel(ctx: CanvasRenderingContext2D, w: number, h: number, o: DrawOptions): void {
  const { look, slices, rotation } = o;
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const pointerRoom = Math.min(w, h) * 0.06;
  const cy = h / 2 + pointerRoom / 3;
  const r = Math.max(10, Math.min(w, h) / 2 - pointerRoom);

  // Drop shadow under the wheel.
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = r * 0.08;
  ctx.shadowOffsetY = r * 0.02;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = "#222";
  ctx.fill();
  ctx.restore();

  if (slices.length === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = "#3a3d4a";
    ctx.fill();
    ctx.fillStyle = "#c9ccd6";
    ctx.font = `600 ${Math.round(r * 0.08)}px ${look.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Add some entries", cx, cy);
    drawPointer(ctx, cx, cy, r, look);
    return;
  }

  const hubR = r * 0.14;

  slices.forEach((slice, i) => {
    const color = sliceColor(slice, i, slices.length, look);
    const a0 = slice.start + rotation;
    const a1 = slice.end + rotation;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a0, a1);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();

    if (slices.length > 1) {
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = Math.max(1, r * 0.006);
      ctx.stroke();
    }

    const span = slice.end - slice.start;
    const mid = (a0 + a1) / 2;
    const img = slice.entry.imageId ? getImage(slice.entry.imageId, o.requestRedraw) : undefined;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(mid);

    const outer = r * 0.93;
    const inner = hubR + r * 0.05;
    let textOuter = outer;
    let showLabel = look.showLabels;
    if (img && slice.entry.imageOnly) {
      // Image takes the whole slice: as large as fits, pushed out toward the rim.
      let size = r * 0.42;
      let at = outer - size / 2;
      for (let k = 0; k < 4; k++) {
        size = Math.min(r * 0.42, outer - inner, span * (at - size / 2) * 0.9);
        at = outer - size / 2;
      }
      if (size > 4) drawSliceImage(ctx, img, at, size);
      showLabel = false;
    } else if (img) {
      const imgR = r * 0.8;
      const size = Math.min(r * 0.24, span * imgR * 0.8);
      if (size > 4) {
        drawSliceImage(ctx, img, imgR, size);
        textOuter = imgR - size / 2 - r * 0.03;
      }
    }

    if (showLabel) {
      const maxWidth = textOuter - inner;
      // Font size limited by the slice's width at ~60% radius and by the radius itself.
      const arcHeight = span * r * 0.6;
      const baseSize = Math.max(7, Math.min(r * 0.085, arcHeight * 0.62));
      if (arcHeight > 5 && maxWidth > 10) {
        const font = (px: number) => `600 ${px}px ${look.fontFamily}`;
        const measure: Measure = (text, px) => { ctx.font = font(px); return ctx.measureText(text).width; };
        const layout = layoutLabel(slice.entry.label,
          { baseSize, minSize: Math.max(7, baseSize * 0.55), maxWidth, arcHeight }, look.labelFit ?? "wrap", measure);
        ctx.font = font(layout.size);
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = textColorFor(color);
        if (layout.lines.length === 1) ctx.fillText(layout.lines[0], textOuter, 0);
        else {
          const off = layout.size * LINE_OFFSET;
          ctx.fillText(layout.lines[0], textOuter, -off);
          ctx.fillText(layout.lines[1], textOuter, off);
        }
      }
    }
    ctx.restore();

    if (o.highlight !== undefined && o.highlight !== i) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a0, a1);
      ctx.closePath();
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fill();
    }
  });

  // Rim.
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = Math.max(2, r * 0.018);
  ctx.stroke();

  drawHub(ctx, cx, cy, hubR, rotation, look, o.requestRedraw);
  drawPointer(ctx, cx, cy, r, look);
}

function drawSliceImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, at: number, size: number): void {
  ctx.save();
  ctx.translate(at, 0);
  ctx.rotate(Math.PI / 2);
  const scale = size / Math.max(img.width, img.height);
  ctx.drawImage(img, (-img.width * scale) / 2, (-img.height * scale) / 2, img.width * scale, img.height * scale);
  ctx.restore();
}

function drawHub(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, hubR: number,
  rotation: number, look: LookSettings, requestRedraw: () => void,
): void {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = hubR * 0.4;
  ctx.beginPath();
  ctx.arc(cx, cy, hubR, 0, TAU);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  const img = look.centerImageId ? getImage(look.centerImageId, requestRedraw) : undefined;
  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, hubR * 0.92, 0, TAU);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    const d = hubR * 1.84;
    const scale = d / Math.min(img.width, img.height);
    ctx.drawImage(img, (-img.width * scale) / 2, (-img.height * scale) / 2, img.width * scale, img.height * scale);
    ctx.restore();
  } else {
    ctx.fillStyle = "#1b1d27";
    ctx.font = `800 ${Math.round(hubR * 0.42)}px ${look.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SPIN", cx, cy + hubR * 0.03);
  }
}

function drawPointer(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, look: LookSettings): void {
  const top = cy - r;
  const s = r * 0.09;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = s * 0.4;
  ctx.shadowOffsetY = s * 0.1;
  ctx.fillStyle = look.pointerColor;
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = Math.max(1, s * 0.06);
  ctx.beginPath();
  switch (look.pointer) {
    case "arrow":
      ctx.moveTo(cx, top + s * 1.1);
      ctx.lineTo(cx - s * 0.75, top - s * 0.1);
      ctx.lineTo(cx - s * 0.28, top - s * 0.1);
      ctx.lineTo(cx - s * 0.28, top - s * 0.9);
      ctx.lineTo(cx + s * 0.28, top - s * 0.9);
      ctx.lineTo(cx + s * 0.28, top - s * 0.1);
      ctx.lineTo(cx + s * 0.75, top - s * 0.1);
      break;
    case "pin":
      ctx.arc(cx, top - s * 0.3, s * 0.55, Math.PI * 0.85, Math.PI * 0.15);
      ctx.lineTo(cx, top + s * 1.0);
      break;
    default:
      ctx.moveTo(cx, top + s * 1.0);
      ctx.lineTo(cx - s * 0.7, top - s * 0.6);
      ctx.lineTo(cx + s * 0.7, top - s * 0.6);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
