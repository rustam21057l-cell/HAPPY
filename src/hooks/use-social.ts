import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { toast } from "sonner";

import {
  fetchMyBlocks,
  fetchMyBookmarks,
  fetchMyFollows,
  fetchMyLikes,
  setBlock,
  setBookmark,
  setFollow,
  setLike,
} from "@/lib/api";
import { localStore, useLocalStore } from "@/lib/local-store";
import type { Creator, FeedVideo, FollowState } from "@/lib/types";

import { useAuth } from "./use-auth";

const EMPTY: string[] = [];
const EMPTY_FOLLOWS: Record<string, "pending" | "accepted"> = {};
const EMPTY_BLOCKS: Creator[] = [];

/** Returns a function that gives the signed-in user id, or shows a sign-in prompt and returns null. */
export function useRequireUser() {
  const { user } = useAuth();
  const navigate = useNavigate();
  return useCallback(
    (reason: string): string | null => {
      if (user) return user.id;
      toast(reason, {
        action: { label: "Sign in", onClick: () => void navigate({ to: "/auth" }) },
      });
      return null;
    },
    [user, navigate],
  );
}

export function useMyLikes() {
  const { user } = useAuth();
  const id = user?.id;
  return useQuery({
    queryKey: ["my", "likes", id],
    queryFn: () => fetchMyLikes(id as string),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
  });
}

export function useMyBookmarks() {
  const { user } = useAuth();
  const id = user?.id;
  return useQuery({
    queryKey: ["my", "bookmarks", id],
    queryFn: () => fetchMyBookmarks(id as string),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
  });
}

export function useMyFollows() {
  const { user } = useAuth();
  const id = user?.id;
  return useQuery({
    queryKey: ["my", "follows", id],
    queryFn: () => fetchMyFollows(id as string),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
  });
}

export function useMyBlocks() {
  const { user } = useAuth();
  const id = user?.id;
  return useQuery({
    queryKey: ["my", "blocks", id],
    queryFn: () => fetchMyBlocks(id as string),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
  });
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

/** Like and bookmark state for one video. Demo videos stay on this device; live videos save to the database. */
export function useVideoActions(video: FeedVideo) {
  const store = useLocalStore();
  const queryClient = useQueryClient();
  const requireUser = useRequireUser();
  const likes = useMyLikes().data ?? EMPTY;
  const bookmarks = useMyBookmarks().data ?? EMPTY;

  const liked = video.isDemo ? store.demoLikes.includes(video.id) : likes.includes(video.id);
  const bookmarked = video.isDemo
    ? store.demoBookmarks.includes(video.id)
    : bookmarks.includes(video.id);
  const likeCount = Math.max(0, video.likeCount + (store.likeDelta[video.id] ?? 0));
  const commentCount = Math.max(0, video.commentCount + (store.commentDelta[video.id] ?? 0));

  const toggleLike = useCallback(async () => {
    const next = !liked;
    if (video.isDemo) {
      localStore.toggle("demoLikes", video.id);
      localStore.bumpLike(video.id, next ? 1 : -1);
      return;
    }
    const userId = requireUser("Sign in to like videos");
    if (!userId) return;
    const key = ["my", "likes", userId];
    const apply = (on: boolean) => {
      queryClient.setQueryData<string[]>(key, (old = []) =>
        on ? [...old.filter((x) => x !== video.id), video.id] : old.filter((x) => x !== video.id),
      );
      localStore.bumpLike(video.id, on ? 1 : -1);
    };
    apply(next);
    try {
      await setLike(userId, video.id, next);
    } catch (e) {
      apply(!next);
      toast.error(errorText(e));
    }
  }, [liked, video.id, video.isDemo, requireUser, queryClient]);

  const toggleBookmark = useCallback(async () => {
    const next = !bookmarked;
    if (video.isDemo) {
      localStore.toggle("demoBookmarks", video.id);
      toast(next ? "Saved on this device (demo)" : "Removed from saved");
      return;
    }
    const userId = requireUser("Sign in to save videos");
    if (!userId) return;
    const key = ["my", "bookmarks", userId];
    const apply = (on: boolean) =>
      queryClient.setQueryData<string[]>(key, (old = []) =>
        on ? [...old.filter((x) => x !== video.id), video.id] : old.filter((x) => x !== video.id),
      );
    apply(next);
    try {
      await setBookmark(userId, video.id, next);
      void queryClient.invalidateQueries({ queryKey: ["videos", "saved"] });
      toast(next ? "Saved to your profile" : "Removed from saved");
    } catch (e) {
      apply(!next);
      toast.error(errorText(e));
    }
  }, [bookmarked, video.id, video.isDemo, requireUser, queryClient]);

  return { liked, bookmarked, likeCount, commentCount, toggleLike, toggleBookmark };
}

export function useFollow(creator: Creator) {
  const store = useLocalStore();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const requireUser = useRequireUser();
  const follows = useMyFollows().data ?? EMPTY_FOLLOWS;

  const isSelf = !creator.isDemo && user?.id === creator.id;
  const live = follows[creator.id];
  const state: FollowState = creator.isDemo
    ? store.demoFollows.includes(creator.id)
      ? "following"
      : "none"
    : live === "accepted"
      ? "following"
      : live === "pending"
        ? "pending"
        : "none";

  const toggle = useCallback(async () => {
    if (creator.isDemo) {
      localStore.toggle("demoFollows", creator.id);
      return;
    }
    const userId = requireUser(`Sign in to follow @${creator.username}`);
    if (!userId || userId === creator.id) return;
    const key = ["my", "follows", userId];
    const previous = queryClient.getQueryData<Record<string, "pending" | "accepted">>(key) ?? {};
    const next = state === "none";
    const optimistic = { ...previous };
    if (next) optimistic[creator.id] = creator.isPrivate ? "pending" : "accepted";
    else delete optimistic[creator.id];
    queryClient.setQueryData(key, optimistic);
    try {
      await setFollow(userId, creator.id, next);
      void queryClient.invalidateQueries({ queryKey: ["profile", "stats", creator.id] });
      void queryClient.invalidateQueries({ queryKey: ["feed", "following"] });
      if (next && creator.isPrivate) toast("Follow request sent");
    } catch (e) {
      queryClient.setQueryData(key, previous);
      toast.error(errorText(e));
    }
  }, [creator, state, requireUser, queryClient]);

  return { state, toggle, isSelf };
}

export function useBlock(creator: Creator) {
  const store = useLocalStore();
  const queryClient = useQueryClient();
  const requireUser = useRequireUser();
  const blocks = useMyBlocks().data ?? EMPTY_BLOCKS;
  const blocked = creator.isDemo
    ? store.demoBlocked.includes(creator.id)
    : blocks.some((b) => b.id === creator.id);

  const toggle = useCallback(async () => {
    if (creator.isDemo) {
      localStore.toggle("demoBlocked", creator.id);
      toast(blocked ? `Unblocked @${creator.username}` : `Blocked @${creator.username} (demo)`);
      return;
    }
    const userId = requireUser("Sign in to block people");
    if (!userId) return;
    try {
      await setBlock(userId, creator.id, !blocked);
      await queryClient.invalidateQueries({ queryKey: ["my"] });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      toast(blocked ? `Unblocked @${creator.username}` : `Blocked @${creator.username}`);
    } catch (e) {
      toast.error(errorText(e));
    }
  }, [creator, blocked, requireUser, queryClient]);

  return { blocked, toggle };
}

/** Removes videos from blocked creators and ones the viewer hid. */
export function useVisibleVideos(videos: FeedVideo[]): FeedVideo[] {
  const store = useLocalStore();
  const blocks = useMyBlocks().data ?? EMPTY_BLOCKS;
  return videos.filter(
    (v) =>
      !store.hiddenVideos.includes(v.id) &&
      !store.demoBlocked.includes(v.creator.id) &&
      !blocks.some((b) => b.id === v.creator.id),
  );
}