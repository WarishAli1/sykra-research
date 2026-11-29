import type { DiagramTypeDefinition } from "./definition";

const cache = new Map<string, DiagramTypeDefinition>();

const loaders: Record<string, () => Promise<{ default: DiagramTypeDefinition }>> = {
  flowchart: () => import("./types/flowchart"),
  dfd: () => import("./types/dfd"),
  architecture: () => import("./types/architecture"),
  usecase: () => import("./types/usecase"),
};

export async function loadDiagramType(id: string): Promise<DiagramTypeDefinition> {
  const cached = cache.get(id);
  if (cached) return cached;
  const loader = loaders[id];
  if (!loader) throw new Error(`Unknown diagram type: ${id}`);
  const { default: definition } = await loader();
  cache.set(id, definition);
  return definition;
}