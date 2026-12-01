import { useEffect } from "react";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { getJotaiToolContext, simulationTools } from "@/features/chat/harness";
import { BridgeClient } from "@/features/chat/bridge/bridgeClient";
import { executeToolCall } from "@/features/chat/bridge/executeToolCall";
import { confirmToolActionsAtom } from "@/globals/chat";
import {
  claudeCodeBridgeConfirmationAtom,
  claudeCodeBridgeEnabledAtom,
  claudeCodeBridgePairingCodeAtom,
  claudeCodeBridgePortAtom,
  claudeCodeBridgeRetryAtom,
  claudeCodeBridgeStatusAtom,
} from "@/globals/claudeCodeBridge";

/**
 * Keeps this tab connected to the local Claude Code bridge while the user has
 * it turned on. Mounted once at the app root so it works with any panel open.
 */
export const useClaudeCodeBridge = () => {
  const store = useStore();
  const enabled = useAtomValue(claudeCodeBridgeEnabledAtom);
  const pairingCode = useAtomValue(claudeCodeBridgePairingCodeAtom);
  const port = useAtomValue(claudeCodeBridgePortAtom);
  const retry = useAtomValue(claudeCodeBridgeRetryAtom);
  const setStatus = useSetAtom(claudeCodeBridgeStatusAtom);

  useEffect(() => {
    if (!enabled || !pairingCode) {
      setStatus({ state: "off" });
      return;
    }
    const context = getJotaiToolContext(store);
    const client = new BridgeClient({
      port,
      pairingCode,
      tools: simulationTools,
      onStatus: setStatus,
      runTool: (call) =>
        executeToolCall(call, {
          tools: simulationTools,
          context,
          requireConfirmation: store.get(confirmToolActionsAtom),
          onConfirmAction: (request) =>
            new Promise<boolean>((resolve) => {
              store.set(claudeCodeBridgeConfirmationAtom, {
                request,
                resolve,
              });
            }),
        }),
    });
    client.start();
    return () => {
      // Answer an open dialog so the bridge call does not hang
      store.get(claudeCodeBridgeConfirmationAtom)?.resolve(false);
      store.set(claudeCodeBridgeConfirmationAtom, null);
      client.stop();
    };
  }, [enabled, pairingCode, port, retry, store, setStatus]);
};

export default useClaudeCodeBridge;
