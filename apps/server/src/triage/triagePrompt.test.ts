import { assert, it } from "@effect/vitest";

import { TRIAGE_PLAYBOOK } from "./triagePrompt.ts";

it("keeps the bundled instructions and issue reporting on the Vertex fork", () => {
  assert.include(TRIAGE_PLAYBOOK, "https://github.com/Specialst2/vertex-code/issues");
  assert.include(TRIAGE_PLAYBOOK, "Get explicit approval before posting");
  assert.notInclude(TRIAGE_PLAYBOOK, "pingdotgg");
  assert.notInclude(TRIAGE_PLAYBOOK, "via-triage.yml");
});
