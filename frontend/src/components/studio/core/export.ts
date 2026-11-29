import { getNodesBounds, type Node } from "@xyflow/react";
import { toPng, toSvg } from "html-to-image";

export type ExportOptions = { background: "light" | "dark" | "transparent"; scale: 1 | 2 | 3 | 4 };

const BACKGROUND = { light: "#ffffff", dark: "#051f20", transparent: undefined };
const HIDDEN = ".react-flow__handle, .react-flow__resize-control, .studio-rotate";
const PAD = 48;

export async function exportImage(kind: "png" | "svg", nodes: Node[], options: ExportOptions): Promise<string> {
  const viewport = document.querySelector<HTMLElement>(".react-flow__viewport");
  if (!viewport || nodes.length === 0) throw new Error("Nothing to export.");
  const bounds = getNodesBounds(nodes);
  const width = Math.ceil(bounds.width + PAD * 2);
  const height = Math.ceil(bounds.height + PAD * 2);
  return (kind === "png" ? toPng : toSvg)(viewport, {
    backgroundColor: BACKGROUND[options.background],
    width,
    height,
    pixelRatio: options.scale,
    filter: (element) => !element.matches?.(HIDDEN),
    style: { width: `${width}px`, height: `${height}px`, transform: `translate(${PAD - bounds.x}px, ${PAD - bounds.y}px) scale(1)` },
  });
}