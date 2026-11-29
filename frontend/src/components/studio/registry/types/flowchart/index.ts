// flowchart/index.ts
import type { DiagramTypeDefinition } from "../../definition";
import { validateFlowchartConnections } from "../../../core/rules";

const definition: DiagramTypeDefinition = {
  id: "flowchart",
  label: "Flowchart",
  validateDocument: (document) =>
    validateFlowchartConnections(document).map((issue) => ({ ...issue, severity: "warning" as const, ruleId: "flowchart-valid-connection" })),
};
export default definition;