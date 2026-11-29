from typing import Literal

from pydantic import BaseModel, Field

from app.models.diagram_schema import DiagramDocumentModel, DiagramType

ShapeId = Literal[
    "rectangle", "rounded", "ellipse", "diamond", "triangle", "hexagon", "cylinder", "cloud", "text", "note",
    "terminator", "process", "decision", "data", "document", "predefined", "manual-input", "connector", "database",
    "external", "dfd-process", "data-store",
    "service", "queue", "gateway", "client", "actor", "layer",
    "use-case", "system-boundary",
    "chart-bar", "chart-line", "chart-pie", "chart-scatter",
]
Relation = Literal["flow", "association", "include", "extend"]
ChartKind = Literal["bar", "line", "pie", "scatter"]


class ChartPointSpec(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    value: float


class ChartSpec(BaseModel):
    chart_type: ChartKind
    data: list[ChartPointSpec] = Field(max_length=30)


class AiDiagramNode(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    shape: ShapeId
    label: str = Field(min_length=1, max_length=200)
    chart: ChartSpec | None = None


class AiDiagramEdge(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    source: str = Field(min_length=1, max_length=80)
    target: str = Field(min_length=1, max_length=80)
    label: str | None = Field(default=None, max_length=200)
    relation: Relation = "flow"


class AiDiagramOutput(BaseModel):
    reply: str = Field(min_length=1, max_length=300)
    diagram_type: DiagramType
    title: str = Field(min_length=1, max_length=200)
    nodes: list[AiDiagramNode] = Field(max_length=100)
    edges: list[AiDiagramEdge] = Field(max_length=200)


class DiagramAiGenerateRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=200)
    diagram_type: DiagramType
    instruction: str = Field(min_length=3, max_length=4000)


class DiagramAiEditRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=200)
    document: DiagramDocumentModel
    instruction: str = Field(min_length=3, max_length=2000)


class PatchValue(BaseModel):
    shape: ShapeId | None = None
    label: str | None = Field(default=None, max_length=200)
    source: str | None = Field(default=None, max_length=80)
    target: str | None = Field(default=None, max_length=80)
    relation: Relation | None = None
    chart: ChartSpec | None = None


class DiagramPatch(BaseModel):
    op: Literal["add_node", "update_node", "remove_node", "add_edge", "update_edge", "remove_edge"]
    id: str = Field(min_length=1, max_length=80)
    value: PatchValue | None = None


class DiagramAiEditOutput(BaseModel):
    reply: str = Field(min_length=1, max_length=300)
    patches: list[DiagramPatch] = Field(max_length=100)