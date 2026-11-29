import { z } from "zod";

export const diagramNodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    "start", "process", "decision", "data", "end",
    "external", "store", "client", "service", "database", "boundary", "note", "actor", "use-case", "system-boundary", "chart",
  ]).default("process"),
  position: z.object({ x: z.number(), y: z.number() }),
  label: z.string().max(500).default("Untitled"),
  parentId: z.string().min(1).optional(),
  style: z.record(z.string(), z.string()).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const diagramEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().max(40).optional(),
  targetHandle: z.string().max(40).optional(),
  label: z.string().max(200).optional(),
  type: z.string().max(40).optional(),
  protocol: z.string().max(40).optional(),
  dashed: z.boolean().optional(),
  bidirectional: z.boolean().optional(),
  plain: z.boolean().optional(),
});

export const diagramPageSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(100),
  diagramType: z.enum(["flowchart", "dfd", "architecture", "usecase"]),
  nodes: z.array(diagramNodeSchema),
  edges: z.array(diagramEdgeSchema),
});

export const diagramDocumentSchema = z.object({
  schemaVersion: z.literal(2),
  id: z.string().min(1),
  title: z.string().min(1).max(200),
  pages: z.array(diagramPageSchema).min(1),
  activePageId: z.string().min(1),
  updatedAt: z.string(),
  dismissedIssues: z.array(z.string()).default([]),
});

export type DiagramNode = z.infer<typeof diagramNodeSchema>;
export type DiagramEdge = z.infer<typeof diagramEdgeSchema>;
export type DiagramPage = z.infer<typeof diagramPageSchema>;
export type DiagramDocument = z.infer<typeof diagramDocumentSchema>;

export function createFlowchartDocument(): DiagramDocument {
  return createDiagramDocument("flowchart");
}

export function createDiagramDocument(diagramType: DiagramPage["diagramType"], title = `Untitled ${diagramType}`): DiagramDocument {
  const pageId = crypto.randomUUID();
  return {
    schemaVersion: 2,
    id: crypto.randomUUID(),
    title,
    activePageId: pageId,
    updatedAt: new Date().toISOString(),
    pages: [{
      id: pageId,
      name: "Page 1",
      diagramType,
      nodes: [],
      edges: [],
    }],
    dismissedIssues: [],
  };
}

export function validateDiagramDocument(value: unknown): DiagramDocument {
  return diagramDocumentSchema.parse(value);
}
