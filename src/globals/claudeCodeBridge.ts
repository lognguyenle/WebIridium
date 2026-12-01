import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import type { ConfirmationRequest } from "@/features/chat/harness/types";
import {
  BRIDGE_DEFAULT_PORT,
  type BridgeStatus,
} from "@/features/chat/bridge/bridgeClient";

/** Whether this tab should stay connected to the Claude Code bridge. */
export const claudeCodeBridgeEnabledAtom = atomWithStorage<boolean>(
  "claudeCodeBridge_enabled",
  false,
);

export const claudeCodeBridgePairingCodeAtom = atomWithStorage<string>(
  "claudeCodeBridge_pairingCode",
  "",
);

export const claudeCodeBridgePortAtom = atomWithStorage<number>(
  "claudeCodeBridge_port",
  BRIDGE_DEFAULT_PORT,
);

/** Bumped to restart the connection after an error. */
export const claudeCodeBridgeRetryAtom = atom(0);

export const claudeCodeBridgeStatusAtom = atom<BridgeStatus>({ state: "off" });

/** The approval dialog for a Claude Code tool call, while one is open. */
export const claudeCodeBridgeConfirmationAtom = atom<{
  request: ConfirmationRequest;
  resolve: (approved: boolean) => void;
} | null>(null);
