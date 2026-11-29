// usecase/index.ts
import type { DiagramTypeDefinition } from "../../definition";
import { validateUseCase } from "./rules";
const definition: DiagramTypeDefinition = { id: "usecase", label: "Use Case", validateDocument: validateUseCase };
export default definition;