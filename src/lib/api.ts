// Every function here talks to the live Lovable Cloud database as the signed-in user,
// so row-level security decides what is allowed.
import { supabase } from "@/integrations/supabase/client";

import type { Creator, FeedVideo, VideoComment } from "./types";

type ProfileRow = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_hue: number;
  is_private: boolean;
};

type VideoRow = {
  id: string;
  caption: string;
  hashtags: string[];
  audio_label: string;
  like_count: number;
  comment_count: number;
  created_at: string;
  storage_path: string;
  profiles: ProfileRow | null;
};

const PROFILE_COLS = "id, username, display_name, bio, avatar_hue, is_private";
const VIDEO_COLS = `id, caption, hashtags, audio_label, like_count, comment_count, created_at, storage_path, profiles!videos_user_id_fkey(${PROFILE_COLS})`;

export function toCreator(p: ProfileRow): Creator {
  return {
    id: p.id,
    username: p.username,
    displayName: p.display_name || p.username,
    bio: p.bio,
    hue: p.avatar_hue,
    isPrivate: p.is_private,
    isDemo: false,
  };
}

function toVideo(row: VideoRow): FeedVideo | null {
  if (!row.profiles) return null;
  return {
    id: row.id,
    isDemo: false,
    creator: toCreator(row.profiles),
    caption: row.caption,
    hashtags: row.hashtags,
    audio: row.audio_label,
    likeCount: row.like_count,
    commentCount: row.comment_count,
    createdAt: row.created_at,
    storagePath: row.storage_path,
  };
}

const mapVideos = (rows: VideoRow[] | null) =>
  (rows ?? []).map(toVideo).filter((v): v is FeedVideo => v !== null);

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

// ---------- Videos ----------
export async function fetchFeed(): Promise<FeedVideo[]> {
  const { data, error } = await supabase
    .from("videos")
    .select(VIDEO_COLS)
    .order("created_at", { ascending: false })
    .limit(40);
  fail(error);
  return mapVideos(data);
}

export async function fetchVideosByCreators(ids: string[]): Promise<FeedVideo[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from("videos")
    .select(VIDEO_COLS)
    .in("user_id", ids)
    .order("created_at", { ascending: false })
    .limit(60);
  fail(error);
  return mapVideos(data);
}

export async function fetchVideo(id: string): Promise<FeedVideo | null> {
  const { data, error } = await supabase.from("videos").select(VIDEO_COLS).eq("id", id).maybeSingle();
  fail(error);
  return data ? toVideo(data) : null;
}

export async function fetchBookmarkedVideos(userId: string): Promise<FeedVideo[]> {
  const { data, error } = await supabase
    .from("bookmarks")
    .select(`created_at, videos!bookmarks_video_id_fkey(${VIDEO_COLS})`)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(60);
  fail(error);
  return mapVideos((data ?? []).map((b) => b.videos));
}

export async function getVideoUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("videos").createSignedUrl(path, 60 * 60);
  fail(error);
  return data.signedUrl;
}

export async function publishVideo(input: {
  userId: string;
  file: File;
  caption: string;
  hashtags: string[];
}): Promise<string> {
  const ext = input.file.type === "video/webm" ? "webm" : input.file.type === "video/quicktime" ? "mov" : "mp4";
  const path = `${input.userId}/${crypto.randomUUID()}.${ext}`;
  const upload = await supabase.storage
    .from("videos")
    .upload(path, input.file, { contentType: input.file.type, upsert: false });
  fail(upload.error);
  const { data, error } = await supabase
    .from("videos")
    .insert({
      user_id: input.userId,
      storage_path: path,
      caption: input.caption,
      hashtags: input.hashtags,
    })
    .select("id")
    .single();
  if (error) {
    await supabase.storage.from("videos").remove([path]);
    throw new Error(error.message);
  }
  return data.id;
}

export async function deleteVideo(video: FeedVideo): Promise<void> {
  const { error } = await supabase.from("videos").delete().eq("id", video.id);
  fail(error);
  if (video.storagePath) await supabase.storage.from("videos").remove([video.storagePath]);
}

// ---------- My relationships ----------
export async function fetchMyLikes(userId: string): Promise<string[]> {
  const { data, error } = await supabase.from("likes").select("video_id").eq("user_id", userId);
  fail(error);
  return (data ?? []).map((r) => r.video_id);
}

export async function fetchMyBookmarks(userId: string): Promise<string[]> {
  const { data, error } = await supabase.from("bookmarks").select("video_id").eq("user_id", userId);
  fail(error);
  return (data ?? []).map((r) => r.video_id);
}

export async function fetchMyFollows(userId: string): Promise<Record<string, "pending" | "accepted">> {
  const { data, error } = await supabase
    .from("follows")
    .select("following_id, status")
    .eq("follower_id", userId);
  fail(error);
  const out: Record<string, "pending" | "accepted"> = {};
  for (const r of data ?? []) out[r.following_id] = r.status === "pending" ? "pending" : "accepted";
  return out;
}

export async function fetchMyBlocks(userId: string): Promise<Creator[]> {
  const { data, error } = await supabase
    .from("blocks")
    .select(`blocked:profiles!blocks_blocked_id_fkey(${PROFILE_COLS})`)
    .eq("blocker_id", userId);
  fail(error);
  return (data ?? [])
    .map((r) => r.blocked)
    .filter((p): p is ProfileRow => p !== null)
    .map(toCreator);
}

export async function setLike(userId: string, videoId: string, on: boolean) {
  const q = on
    ? supabase.from("likes").insert({ user_id: userId, video_id: videoId })
    : supabase.from("likes").delete().eq("user_id", userId).eq("video_id", videoId);
  fail((await q).error);
}

export async function setBookmark(userId: string, videoId: string, on: boolean) {
  const q = on
    ? supabase.from("bookmarks").insert({ user_id: userId, video_id: videoId })
    : supabase.from("bookmarks").delete().eq("user_id", userId).eq("video_id", videoId);
  fail((await q).error);
}

export async function setFollow(userId: string, targetId: string, on: boolean) {
  const q = on
    ? supabase.from("follows").insert({ follower_id: userId, following_id: targetId })
    : supabase.from("follows").delete().eq("follower_id", userId).eq("following_id", targetId);
  fail((await q).error);
}

export async function setBlock(userId: string, targetId: string, on: boolean) {
  const q = on
    ? supabase.from("blocks").insert({ blocker_id: userId, blocked_id: targetId })
    : supabase.from("blocks").delete().eq("blocker_id", userId).eq("blocked_id", targetId);
  fail((await q).error);
}

export async function approveFollower(userId: string, followerId: string) {
  const { error } = await supabase
    .from("follows")
    .update({ status: "accepted" })
    .eq("following_id", userId)
    .eq("follower_id", followerId);
  fail(error);
}

export async function removeFollower(userId: string, followerId: string) {
  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("following_id", userId)
    .eq("follower_id", followerId);
  fail(error);
}

// ---------- Comments ----------
export async function fetchComments(videoId: string): Promise<VideoComment[]> {
  const { data, error } = await supabase
    .from("comments")
    .select(`id, body, created_at, profiles!comments_user_id_fkey(${PROFILE_COLS})`)
    .eq("video_id", videoId)
    .order("created_at", { ascending: true })
    .limit(200);
  fail(error);
  return (data ?? []).flatMap((r) =>
    r.profiles
      ? [{ id: r.id, body: r.body, createdAt: r.created_at, author: toCreator(r.profiles) }]
      : [],
  );
}

export async function addComment(userId: string, videoId: string, body: string) {
  const { error } = await supabase.from("comments").insert({ user_id: userId, video_id: videoId, body });
  fail(error);
}

export async function deleteComment(id: string) {
  const { error } = await supabase.from("comments").delete().eq("id", id);
  fail(error);
}

// ---------- Profiles ----------
export async function fetchProfileById(id: string): Promise<Creator | null> {
  const { data, error } = await supabase.from("profiles").select(PROFILE_COLS).eq("id", id).maybeSingle();
  fail(error);
  return data ? toCreator(data) : null;
}

export async function fetchProfileByUsername(username: string): Promise<Creator | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_COLS)
    .eq("username", username.toLowerCase())
    .maybeSingle();
  fail(error);
  return data ? toCreator(data) : null;
}

export async function fetchProfileStats(id: string): Promise<{ followers: number; following: number }> {
  const [followers, following] = await Promise.all([
    supabase
      .from("follows")
      .select("follower_id", { count: "exact", head: true })
      .eq("following_id", id)
      .eq("status", "accepted"),
    supabase
      .from("follows")
      .select("following_id", { count: "exact", head: true })
      .eq("follower_id", id)
      .eq("status", "accepted"),
  ]);
  fail(followers.error);
  fail(following.error);
  return { followers: followers.count ?? 0, following: following.count ?? 0 };
}

export async function updateProfile(
  id: string,
  patch: { username?: string; display_name?: string; bio?: string; is_private?: boolean },
) {
  const { error } = await supabase.from("profiles").update(patch).eq("id", id);
  if (error?.code === "23505") throw new Error("That username is taken");
  fail(error);
}

// ---------- Search ----------
const clean = (q: string) => q.replace(/[^\p{L}\p{N}\s_.]/gu, " ").trim().slice(0, 40);

export async function searchLive(query: string): Promise<{ creators: Creator[]; videos: FeedVideo[] }> {
  const q = clean(query);
  if (!q) return { creators: [], videos: [] };
  const like = `%${q.replace(/\s+/g, "%")}%`;
  const tag = q.toLowerCase().replace(/[^a-z0-9_]/g, "");
  const [creators, byCaption, byTag] = await Promise.all([
    supabase
      .from("profiles")
      .select(PROFILE_COLS)
      .or(`username.ilike.${like},display_name.ilike.${like}`)
      .limit(20),
    supabase.from("videos").select(VIDEO_COLS).ilike("caption", like).limit(30),
    tag
      ? supabase.from("videos").select(VIDEO_COLS).contains("hashtags", [tag]).limit(30)
      : Promise.resolve({ data: [] as VideoRow[], error: null }),
  ]);
  fail(creators.error);
  fail(byCaption.error);
  fail(byTag.error);
  const seen = new Set<string>();
  const videos = [...mapVideos(byTag.data), ...mapVideos(byCaption.data)].filter((v) =>
    seen.has(v.id) ? false : (seen.add(v.id), true),
  );
  return { creators: (creators.data ?? []).map(toCreator), videos };
}

// ---------- Notifications ----------
export type LiveNotification = {
  id: string;
  type: "like" | "comment" | "follow" | "follow_request";
  actor: Creator;
  videoId: string | null;
  read: boolean;
  createdAt: string;
};

export async function fetchNotifications(userId: string): Promise<LiveNotification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select(`id, type, video_id, read_at, created_at, actor:profiles!notifications_actor_id_fkey(${PROFILE_COLS})`)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(60);
  fail(error);
  return (data ?? []).flatMap((n) =>
    n.actor
      ? [
          {
            id: n.id,
            type: n.type as LiveNotification["type"],
            actor: toCreator(n.actor),
            videoId: n.video_id,
            read: n.read_at !== null,
            createdAt: n.created_at,
          },
        ]
      : [],
  );
}

export async function fetchPendingFollowers(userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("follows")
    .select("follower_id")
    .eq("following_id", userId)
    .eq("status", "pending");
  fail(error);
  return (data ?? []).map((r) => r.follower_id);
}

export async function markNotificationsRead(userId: string) {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  fail(error);
}

// ---------- Safety ----------
export const REPORT_REASONS = [
  { value: "spam", label: "Spam or scam" },
  { value: "harassment", label: "Bullying or harassment" },
  { value: "nudity", label: "Nudity or sexual content" },
  { value: "violence", label: "Violence or dangerous acts" },
  { value: "self_harm", label: "Self-harm" },
  { value: "minor_safety", label: "Safety of someone under 18" },
  { value: "private_info", label: "Shares private information" },
  { value: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export async function fileReport(input: {
  userId: string;
  targetType: "video" | "comment" | "user";
  targetId: string;
  reason: ReportReason;
  details: string;
}) {
  const { error } = await supabase.from("reports").insert({
    reporter_id: input.userId,
    target_type: input.targetType,
    target_id: input.targetId,
    reason: input.reason,
    details: input.details,
  });
  fail(error);
}