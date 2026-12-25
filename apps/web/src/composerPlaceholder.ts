import { vertex } from "@t3tools/shared/vertexProduct";
import { msg } from "gt-react";

export const DEFAULT_COMPOSER_PLACEHOLDER =
  vertex.stage === "Labs"
    ? msg("Ask anything, @ to add files, / for commands")
    : msg("Describe a game or ask anything. @ files, / commands");
