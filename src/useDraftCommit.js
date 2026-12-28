import { useEffect, useRef, useState } from "react";
import { createDraftCommitController } from "./draftCommit.js";
import { noteUserEdit } from "./storagePersist.js";

/** Local draft state so high-frequency typing does not rewrite app-wide stores on every keystroke. */
export function useDraftCommit(committed, onCommit, { delayMs = 320 } = {}) {
  const [draft, setDraftState] = useState(committed ?? "");
  const committedRef = useRef(committed ?? "");
  const onCommitRef = useRef(onCommit);
  const controllerRef = useRef(null);
  committedRef.current = committed ?? "";
  onCommitRef.current = onCommit;

  if (!controllerRef.current) {
    controllerRef.current = createDraftCommitController({
      getCommitted: () => committedRef.current,
      commit: (value) => onCommitRef.current?.(value),
      delayMs,
    });
  }

  useEffect(() => {
    const controller = controllerRef.current;
    const next = controller.syncFromCommitted(committed ?? "");
    setDraftState(next);
  }, [committed]);

  useEffect(() => () => {
    controllerRef.current?.dispose();
    controllerRef.current = null;
  }, []);

  const setDraft = (next) => {
    noteUserEdit();
    controllerRef.current.setDraft(next);
    setDraftState(next);
  };

  const flush = () => {
    const value = controllerRef.current.flush();
    setDraftState(value);
    return value;
  };

  return { draft, setDraft, flush };
}
