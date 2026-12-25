import { useGT } from "gt-react";
import { BookOpenIcon, FileDiffIcon, TestTubeDiagonalIcon } from "lucide-react";
import {
  composerDraftHasUserContent,
  useComposerDraftStore,
  type DraftId,
} from "~/composerDraftStore";
import { Button } from "../ui/button";

export function DraftStarters({
  draftId,
  isGitRepo,
  onPick,
}: {
  draftId: DraftId;
  isGitRepo: boolean;
  onPick: (prompt: string) => void;
}) {
  const gt = useGT();
  const hasContent = useComposerDraftStore((store) =>
    composerDraftHasUserContent(store.getComposerDraft(draftId)),
  );
  if (hasContent) return null;

  const starters = [
    {
      label: gt`Explain this project`,
      shortLabel: gt`Explain`,
      icon: BookOpenIcon,
      prompt: gt`Walk me through this project. Show me where it starts, how the main pieces fit together, and which files to read first.`,
    },
    ...(isGitRepo
      ? [
          {
            label: gt`Review changes`,
            shortLabel: gt`Review`,
            icon: FileDiffIcon,
            prompt: gt`Review my uncommitted changes for bugs and regressions. List findings by severity with file and line references. Leave the files unchanged.`,
          },
        ]
      : []),
    {
      label: gt`Find test gaps`,
      shortLabel: gt`Test gaps`,
      icon: TestTubeDiagonalIcon,
      prompt: gt`Look for important behaviors that the tests miss. Suggest specific regression tests and explain what each one would catch.`,
    },
  ];
  return (
    <div
      role="group"
      aria-label={gt`Prompt suggestions`}
      className="absolute inset-x-0 top-full flex flex-wrap justify-center gap-1 pt-5 sm:gap-2 [@media(max-height:37rem)]:hidden"
    >
      {starters.map(({ label, shortLabel, icon: Icon, prompt }) => (
        <Button
          key={label}
          type="button"
          aria-label={label}
          size="sm-pill"
          variant="suggestion"
          onClick={() => onPick(prompt)}
        >
          <Icon aria-hidden className="size-3.5" />
          <span className="hidden sm:inline">{label}</span>
          <span className="sm:hidden">{shortLabel}</span>
        </Button>
      ))}
    </div>
  );
}
