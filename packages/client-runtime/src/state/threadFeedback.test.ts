import { describe, expect, it } from "vite-plus/test";
import { MessageId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";

import {
  codexFeedbackNotice,
  submitCodexFeedback,
  type CodexFeedbackSubmission,
} from "./threadFeedback.ts";

describe("submitCodexFeedback", () => {
  const submission = {
    id: MessageId.make("feedback-message-1"),
    command: "/feedback The agent stopped early.",
    createdAt: "2026-08-23T00:00:00.000Z",
  } as const;

  it.each([false, undefined])(
    "keeps the draft and sends nothing without confirmation (%s)",
    async (answer) => {
      const result = await submitCodexFeedback({
        submission,
        confirm: async (message) => {
          expect(message).toContain("OpenAI");
          expect(message).toContain("logs");
          expect(message).toContain("chat text");
          return answer;
        },
        clearDraft: () => {
          throw new Error("Draft was cleared");
        },
        onUpdate: () => {
          throw new Error("Upload started");
        },
        upload: async () => {
          throw new Error("Unexpected upload");
        },
      });
      expect(result).toBeUndefined();
    },
  );

  it("reports upload progress and clears the draft before the upload finishes", async () => {
    let draft: string = submission.command;
    let finishUpload:
      | ((result: ReturnType<typeof AsyncResult.success<{ feedbackId: string }>>) => void)
      | undefined;
    const states: CodexFeedbackSubmission[] = [];
    const upload = new Promise<ReturnType<typeof AsyncResult.success<{ feedbackId: string }>>>(
      (resolve) => {
        finishUpload = resolve;
      },
    );

    const result = submitCodexFeedback({
      submission,
      confirm: async () => true,
      clearDraft: () => {
        draft = "";
      },
      onUpdate: (state) => states.push(state),
      upload: () => {
        expect(draft).toBe("");
        return upload;
      },
    });

    await Promise.resolve();
    expect(draft).toBe("");
    expect(states).toEqual([{ ...submission, status: "uploading" }]);
    expect(codexFeedbackNotice(states[0]!)).toEqual({
      title: "Sending feedback to OpenAI...",
      description: undefined,
    });

    draft = "Keep this newer message.";
    finishUpload?.(AsyncResult.success({ feedbackId: "codex-thread-1" }));
    await result;

    expect(draft).toBe("Keep this newer message.");
    expect(states.at(-1)).toEqual({
      ...submission,
      status: "sent",
      feedbackId: "codex-thread-1",
    });
    expect(codexFeedbackNotice(states.at(-1)!)?.description).toContain("codex-thread-1");
  });
});
