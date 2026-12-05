// In-memory, per-tab state for DEMO interactions and optimistic count changes.
// It is never sent to the database and resets on reload.
import { useSyncExternalStore } from "react";

import type { VideoComment } from "./types";

type State = {
  demoLikes: readonly string[];
  demoBookmarks: readonly string[];
  demoFollows: readonly string[];
  demoBlocked: readonly string[];
  hiddenVideos: readonly string[];
  demoComments: Readonly<Record<string, readonly VideoComment[]>>;
  likeDelta: Readonly<Record<string, number>>;
  commentDelta: Readonly<Record<string, number>>;
};

const initial: State = {
  demoLikes: [],
  demoBookmarks: [],
  demoFollows: [],
  demoBlocked: [],
  hiddenVideos: [],
  demoComments: {},
  likeDelta: {},
  commentDelta: {},
};

let state = initial;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

const toggle = (list: readonly string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

type ListKey = "demoLikes" | "demoBookmarks" | "demoFollows" | "demoBlocked" | "hiddenVideos";

export const localStore = {
  toggle(key: ListKey, id: string) {
    set({ [key]: toggle(state[key], id) });
  },
  bumpLike(videoId: string, by: number) {
    set({ likeDelta: { ...state.likeDelta, [videoId]: (state.likeDelta[videoId] ?? 0) + by } });
  },
  bumpComment(videoId: string, by: number) {
    set({
      commentDelta: { ...state.commentDelta, [videoId]: (state.commentDelta[videoId] ?? 0) + by },
    });
  },
  addDemoComment(videoId: string, comment: VideoComment) {
    set({
      demoComments: {
        ...state.demoComments,
        [videoId]: [...(state.demoComments[videoId] ?? []), comment],
      },
    });
  },
  removeDemoComment(videoId: string, commentId: string) {
    set({
      demoComments: {
        ...state.demoComments,
        [videoId]: (state.demoComments[videoId] ?? []).filter((c) => c.id !== commentId),
      },
    });
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useLocalStore(): State {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  );
}