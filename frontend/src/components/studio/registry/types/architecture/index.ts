// architecture/index.ts
import type { DiagramTypeDefinition } from "../../definition";
import { validate } from "./rules";
const definition: DiagramTypeDefinition = { id: "architecture", label: "Architecture", validateDocument: validate };
export default definition;