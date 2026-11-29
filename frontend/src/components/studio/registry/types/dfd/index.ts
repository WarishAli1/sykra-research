// dfd/index.ts
import type { DiagramTypeDefinition } from "../../definition";
import { validate } from "./rules";
const definition: DiagramTypeDefinition = { id: "dfd", label: "Data Flow Diagram", validateDocument: validate };
export default definition;