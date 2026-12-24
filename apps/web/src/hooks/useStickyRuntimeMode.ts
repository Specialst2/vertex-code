import { RuntimeMode } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import {
  subscribeLocalStorageKey,
  useLocalStorage,
  writeLocalStorageValue,
} from "./useLocalStorage";

// Only an explicit composer pick is shared. Opening a chat must never promote its
// saved permissions (including full access) to the rest of the profile.
const key = "t3code:composer-runtime-mode:v1";
const StoredMode = Schema.NullOr(RuntimeMode);

export function useStickyRuntimeMode() {
  return useLocalStorage(key, null, StoredMode)[0];
}

export function setStickyRuntimeMode(mode: RuntimeMode | null) {
  writeLocalStorageValue(key, mode, null, StoredMode, { keepRejected: true });
}

export function subscribeStickyRuntimeMode(onChange: () => void) {
  return typeof window === "undefined" ? () => {} : subscribeLocalStorageKey(key, onChange);
}
