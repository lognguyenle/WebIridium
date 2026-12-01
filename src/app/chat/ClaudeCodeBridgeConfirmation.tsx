import { useAtom } from "jotai";
import Dialog from "@/components/Dialog";
import { claudeCodeBridgeConfirmationAtom } from "@/globals/claudeCodeBridge";
import { ConfirmationCard } from "./ConfirmationCard";

/** Approval dialog for changes Claude Code asks to make through the bridge. */
export const ClaudeCodeBridgeConfirmation = () => {
  const [pending, setPending] = useAtom(claudeCodeBridgeConfirmationAtom);
  if (!pending) return null;

  const resolve = (approved: boolean) => {
    pending.resolve(approved);
    setPending(null);
  };

  return (
    <Dialog
      // New dialog per request so Radix opens it fresh
      key={pending.request.id}
      title="Claude Code wants to change your project"
      description="Claude Code asked to run this action through the WebIridium connector."
      onClose={() => resolve(false)}
    >
      <ConfirmationCard request={pending.request} onResolve={resolve} />
    </Dialog>
  );
};

export default ClaudeCodeBridgeConfirmation;
