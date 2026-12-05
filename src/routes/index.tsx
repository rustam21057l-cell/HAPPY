import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import {
  Home, Compass, PlusSquare, MessageCircle, UserRound, Search, Bell,
  Heart, MessageSquare, Share2, Bookmark, Volume2, VolumeX, MoreHorizontal,
  Play, X, Upload, Sun, Hash, Music2, Settings
} from "lucide-react";

type Video = {
  id: number | string; userId?: string; creator: string; handle: string; caption: string; tags: string[];
  image: string; videoUrl?: string; storagePath?: string; createdAt?: string; avatarUrl?: string; likes: number; comments: number; sound: string; following?: boolean;
};

type UploadRequest = {
  id: string; user_id: string; file_name: string; file_size_bytes: number;
  caption: string; status: "pending" | "approved" | "rejected"; review_note: string; created_at: string;
};

type ModerationReport = {
  id: string; reporter_id: string; target_type: string; target_id: string; reason: string;
  details: string; status: "open" | "reviewed" | "dismissed"; created_at: string; review_note: string;
};



async function compressVideoForUpload(file: File): Promise<File> {
  if (file.size < 12 * 1024 * 1024 || typeof MediaRecorder === "undefined") return file;

  const video = document.createElement("video");
  video.preload = "auto";
  video.playsInline = true;
  video.muted = false;
  const objectUrl = URL.createObjectURL(file);
  const cleanup = (streams: MediaStream[] = []) => {
    streams.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  };

  try {
    const metadataReady = new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Не удалось прочитать видео"));
    });
    video.src = objectUrl;
    video.load();
    const firstPlay = video.play();
    await metadataReady;
    await firstPlay;
    video.pause();
    if (video.currentTime !== 0) {
      await new Promise<void>((resolve) => {
        video.addEventListener("seeked", () => resolve(), { once: true });
        video.currentTime = 0;
      });
    }

    const captureVideo = video as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    const sourceStream = captureVideo.captureStream?.() ?? captureVideo.mozCaptureStream?.();
    if (!sourceStream || typeof MediaRecorder.isTypeSupported !== "function") {
      cleanup(sourceStream ? [sourceStream] : []);
      return file;
    }

    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1280 / video.videoWidth, 720 / video.videoHeight);
    canvas.width = Math.max(2, Math.floor(video.videoWidth * scale / 2) * 2);
    canvas.height = Math.max(2, Math.floor(video.videoHeight * scale / 2) * 2);
    const context = canvas.getContext("2d");
    if (!context || typeof canvas.captureStream !== "function") {
      cleanup([sourceStream]);
      return file;
    }

    const outputStream = canvas.captureStream(24);
    sourceStream.getAudioTracks().forEach((track) => outputStream.addTrack(track));
    const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
      .find((candidate) => MediaRecorder.isTypeSupported(candidate));
    if (!mimeType) {
      cleanup([sourceStream, outputStream]);
      return file;
    }

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 30;
    const targetBitrate = Math.max(450_000, Math.min(1_600_000, Math.floor((file.size * 8 / duration) * 0.72)));
    const recorder = new MediaRecorder(outputStream, {
      mimeType,
      videoBitsPerSecond: targetBitrate,
      audioBitsPerSecond: 96_000,
    });
    const chunks: BlobPart[] = [];
    const result = await new Promise<Blob>((resolve, reject) => {
      let animationFrame = 0;
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
      recorder.onerror = () => reject(new Error("Не удалось сжать видео"));
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      const drawFrame = () => {
        if (video.readyState >= 2) context.drawImage(video, 0, 0, canvas.width, canvas.height);
        if (!video.ended && recorder.state === "recording") animationFrame = requestAnimationFrame(drawFrame);
      };
      recorder.start(1000);
      void video.play().then(() => drawFrame()).catch(reject);
      video.onended = () => {
        cancelAnimationFrame(animationFrame);
        if (recorder.state === "recording") recorder.stop();
      };
    });

    cleanup([sourceStream, outputStream]);
    if (result.size >= file.size * 0.98) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "") || "happy-video";
    return new File([result], baseName + ".webm", { type: "video/webm", lastModified: Date.now() });
  } catch {
    cleanup();
    return file;
  }
}

const starterVideos: Video[] = [];

const navItems = [
  { id: "home", label: "Главная", icon: Home },
  { id: "explore", label: "Интересное", icon: Compass },
  { id: "inbox", label: "Сообщения", icon: MessageCircle },
  { id: "profile", label: "Профиль", icon: UserRound },
];

export default function Index() {
  const [videos, setVideos] = useState<Video[]>(starterVideos);
  const [sessionUser, setSessionUser] = useState<{ id: string; email?: string } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [uploadRequests, setUploadRequests] = useState<UploadRequest[]>([]);
  const [moderationReports, setModerationReports] = useState<ModerationReport[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [storageUsedBytes, setStorageUsedBytes] = useState<number | null>(null);
  const [liked, setLiked] = useState<number[]>([]);
  const [saved, setSaved] = useState<number[]>([]);
  const [tab, setTab] = useState<"for-you" | "following">("for-you");
  const [page, setPage] = useState("home");
  const [query, setQuery] = useState("");
  const [muted, setMuted] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [caption, setCaption] = useState("");
  const [preview, setPreview] = useState("");
  const [notice, setNotice] = useState("");
  const [profileName, setProfileName] = useState("Твой профиль");
  const [profileBio, setProfileBio] = useState("Лови хорошие моменты ☀️");
  const [avatarPath, setAvatarPath] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [isPrivateProfile, setIsPrivateProfile] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [messageDraft, setMessageDraft] = useState("");
  const [activeChat, setActiveChat] = useState("");
  const [chatProfiles, setChatProfiles] = useState<{id:string;username:string;display_name:string;avatarUrl:string}[]>([]);
  const [dmMessages, setDmMessages] = useState<{id:string;sender_id:string;recipient_id:string;body:string;created_at:string}[]>([]);
  const [commentVideo, setCommentVideo] = useState<Video | null>(null);
  const [commentRows, setCommentRows] = useState<{id:string;body:string;created_at:string;user_id:string;profiles?:{username:string;display_name:string}}[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const [actionVideo, setActionVideo] = useState<string | null>(null);
  const [reportVideo, setReportVideo] = useState<Video | null>(null);
  const [reportReason, setReportReason] = useState("spam");
  const [reportDetails, setReportDetails] = useState("");
  const [profileUsername, setProfileUsername] = useState("guest");
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [followRequests, setFollowRequests] = useState<{follower_id:string;profiles?:{username:string;display_name:string;avatar_path?:string}}[]>([]);
  const [profileStats, setProfileStats] = useState({ followers: 0, following: 0, posts: 0 });
  const [notifications, setNotifications] = useState<{id:string;type:string;created_at:string;read_at:string|null;profiles?:{username:string;display_name:string}}[]>([]);
  const [notificationUnreadCount, setNotificationUnreadCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (alive) setSessionUser(data.session?.user ? { id: data.session.user.id, email: data.session.user.email } : null);
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive) setSessionUser(session?.user ? { id: session.user.id, email: session.user.email } : null);
    });
    return () => { alive = false; authListener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let alive = true;
    const loadAccountAndRequests = async () => {
      if (!sessionUser) { setIsAdmin(false); setUploadRequests([]); setModerationReports([]); return; }
      const { data: adminResult, error: adminError } = await (supabase as any).rpc("is_happy_admin");
      const admin = !adminError && adminResult === true;
      if (alive) setIsAdmin(admin);
      const { data: usageBytes } = await supabase.rpc("get_happy_video_storage_usage");
      if (alive && usageBytes !== null && usageBytes !== undefined) setStorageUsedBytes(Number(usageBytes));
      let requestQuery = supabase.from("video_upload_requests")
        .select("id,user_id,file_name,file_size_bytes,caption,status,review_note,created_at")
        .order("created_at", { ascending: false }).limit(50);
      if (!admin) requestQuery = requestQuery.eq("user_id", sessionUser.id);
      const { data } = await requestQuery;
      if (alive) setUploadRequests((data ?? []) as UploadRequest[]);
      if (admin) {
        const { data: reportData } = await (supabase as any).from("reports")
          .select("id,reporter_id,target_type,target_id,reason,details,status,created_at,review_note")
          .order("created_at", { ascending: false }).limit(100);
        if (alive) setModerationReports((reportData ?? []) as ModerationReport[]);
      } else if (alive) setModerationReports([]);
    };
    void loadAccountAndRequests();
    return () => { alive = false; };
  }, [sessionUser?.id]);

  useEffect(() => {
    let alive = true;
    const loadCloudVideos = async () => {
      const { data, error } = await (supabase as any).from("videos")
        .select("id,user_id,storage_path,caption,hashtags,like_count,comment_count,audio_label,created_at,profiles!videos_user_id_fkey(username,display_name,avatar_path)")
        .order("created_at", { ascending: false }).limit(30);
      if (error || !data?.length) return;
      const paths = data.map((item) => item.storage_path);
      const { data: signed, error: signedError } = await supabase.storage.from("videos").createSignedUrls(paths, 3600);
      if (signedError || !signed) return;
      const urlByPath = new Map(signed.map((item) => [item.path, item.signedUrl]));
      const cloudItems: Video[] = data.map((item) => ({
        id: item.id, userId: item.user_id, creator: item.profiles?.display_name || item.profiles?.username || "HAPPY user",
        handle: "@" + (item.profiles?.username || "happy_user"),
        avatarUrl: item.profiles?.avatar_path ? supabase.storage.from("avatars").getPublicUrl(item.profiles.avatar_path).data.publicUrl : "",
        caption: item.caption,
        tags: item.hashtags ?? [], image: "", videoUrl: urlByPath.get(item.storage_path) ?? undefined,
        storagePath: item.storage_path, createdAt: item.created_at, likes: item.like_count ?? 0,
        comments: item.comment_count ?? 0, sound: item.audio_label ?? "Original sound",
      })).filter((item) => !!item.videoUrl);
      if (alive && cloudItems.length) setVideos((current) => [...cloudItems, ...current.filter((item) => !cloudItems.some((cloud) => cloud.id === item.id))]);
    };
    void loadCloudVideos();
    return () => { alive = false; };
  }, [sessionUser?.id]);

  useEffect(() => {
    if (!sessionUser) { setProfileStats({ followers: 0, following: 0, posts: 0 }); return; }
    let alive = true;
    const loadProfileStats = async () => {
      const [followers, following, posts] = await Promise.all([
        (supabase as any).from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", sessionUser.id).eq("status", "accepted"),
        (supabase as any).from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", sessionUser.id).eq("status", "accepted"),
        (supabase as any).from("videos").select("id", { count: "exact", head: true }).eq("user_id", sessionUser.id),
      ]);
      if (alive) setProfileStats({ followers: followers.count ?? 0, following: following.count ?? 0, posts: posts.count ?? 0 });
    };
    void loadProfileStats();
    return () => { alive = false; };
  }, [sessionUser?.id, followingIds.length, videos.length]);

  const visibleVideos = useMemo(() => videos.filter(v =>
    (!query || [v.creator, v.handle, v.caption, ...v.tags].join(" ").toLowerCase().includes(query.toLowerCase())) &&
    (tab !== "following" || (!!sessionUser && (followingIds.includes(String((v as any).userId ?? "")) || String((v as any).userId ?? "") === sessionUser.id)))
  ), [videos, query, tab, followingIds, sessionUser?.id]);

  const toast = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  };

  const createUploadRequest = async (file: File) => {
    if (!sessionUser) throw new Error("Сначала войди через Google");
    const { error } = await supabase.from("video_upload_requests").insert({
      user_id: sessionUser.id,
      file_name: file.name.slice(0, 255),
      mime_type: (file.type || "video/mp4").slice(0, 120),
      file_size_bytes: file.size,
      caption: (caption.trim() || "Моё новое видео ☀️").slice(0, 300),
    });
    if (error) throw error;
    const { data } = await supabase.from("video_upload_requests")
      .select("id,user_id,file_name,file_size_bytes,caption,status,review_note,created_at")
      .eq("user_id", sessionUser.id).order("created_at", { ascending: false }).limit(50);
    setUploadRequests((data ?? []) as UploadRequest[]);
    setUploadOpen(false);
    setCaption("");
    setPreview("");
    setSelectedFile(null);
    toast("Заявка отправлена. Сохрани оригинал: после одобрения его нужно будет выбрать заново.");
  };

  const reviewReport = async (reportId: string, status: "reviewed" | "dismissed") => {
    if (!sessionUser) return;
    const { error } = await (supabase as any).from("reports").update({
      status,
      reviewer_id: sessionUser.id,
      reviewed_at: new Date().toISOString(),
      review_note: status === "reviewed" ? "Жалоба проверена модератором." : "Жалоба отклонена модератором.",
    }).eq("id", reportId);
    if (error) { toast("Не удалось обновить жалобу: " + error.message); return; }
    setModerationReports(current => current.map(report => report.id === reportId ? { ...report, status } : report));
    toast(status === "reviewed" ? "Жалоба отмечена как проверенная" : "Жалоба отклонена");
  };

  const reviewUploadRequest = async (requestId: string, status: "approved" | "rejected") => {
    const { error } = await supabase.from("video_upload_requests").update({
      status, reviewer_id: sessionUser?.id, reviewed_at: new Date().toISOString(),
      review_note: status === "approved" ? "Можно повторить загрузку после освобождения места." : "Заявка отклонена администратором.",
    }).eq("id", requestId);
    if (error) { toast("Не удалось обновить заявку: " + error.message); return; }
    setUploadRequests(current => current.map(item => item.id === requestId ? { ...item, status } : item));
    toast(status === "approved" ? "Повторная загрузка разрешена" : "Заявка отклонена");
  };

  const toggleLike = async (id: number | string) => {
    if (!sessionUser) { toast("Войди через Google, чтобы ставить лайки"); return; }
    const videoId = String(id);
    const wasLiked = liked.includes(id as number) || liked.includes(videoId as never);
    if (wasLiked) {
      const { error } = await (supabase as any).from("likes").delete().eq("user_id", sessionUser.id).eq("video_id", videoId);
      if (error) { toast("Не удалось убрать лайк"); return; }
      setLiked(current => current.filter(x => String(x) !== videoId));
      setVideos(current => current.map(v => String(v.id) === videoId ? { ...v, likes: Math.max(0, v.likes - 1) } : v));
    } else {
      const { error } = await (supabase as any).from("likes").insert({ user_id: sessionUser.id, video_id: videoId });
      if (error) { toast("Не удалось поставить лайк: " + error.message); return; }
      setLiked(current => [...current, id as number]);
      setVideos(current => current.map(v => String(v.id) === videoId ? { ...v, likes: v.likes + 1 } : v));
    }
  };

  const toggleBookmark = async (id: number | string) => {
    if (!sessionUser) { toast("Войди через Google, чтобы сохранять видео"); return; }
    const videoId = String(id);
    const wasSaved = saved.some(value => String(value) === videoId);
    const query = (supabase as any).from("bookmarks");
    const result = wasSaved
      ? await query.delete().eq("user_id", sessionUser.id).eq("video_id", videoId)
      : await query.insert({ user_id: sessionUser.id, video_id: videoId });
    if (result.error) { toast("Не удалось сохранить видео"); return; }
    setSaved(current => wasSaved ? current.filter(value => String(value) !== videoId) : [...current, id as number]);
  };

  const openComments = async (video: Video) => {
    setCommentVideo(video);
    setCommentRows([]);
    const { data, error } = await (supabase as any).from("comments")
      .select("id,body,created_at,user_id,profiles(username,display_name)")
      .eq("video_id", String(video.id)).order("created_at", { ascending: true }).limit(100);
    if (error) { toast("Не удалось загрузить комментарии"); return; }
    setCommentRows(data ?? []);
  };

  const submitComment = async () => {
    if (!sessionUser) { toast("Войди через Google, чтобы комментировать"); return; }
    if (!commentVideo || !commentDraft.trim()) return;
    const { error } = await (supabase as any).from("comments").insert({
      video_id: String(commentVideo.id), user_id: sessionUser.id, body: commentDraft.trim().slice(0, 500),
    });
    if (error) { toast("Не удалось отправить комментарий: " + error.message); return; }
    setCommentDraft("");
    await openComments(commentVideo);
    setVideos(current => current.map(video => String(video.id) === String(commentVideo.id)
      ? { ...video, comments: video.comments + 1 } : video));
  };

  const chooseFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("video/")) { toast("Выбери видеофайл"); return; }
    if (preview) URL.revokeObjectURL(preview);
    setSelectedFile(file);
    setPreview(URL.createObjectURL(file));
  };

  useEffect(() => {
    if (!sessionUser) { setFollowRequests([]); setNotificationUnreadCount(0); return; }
    let alive = true;
    const loadFollowRequests = async () => {
      const { data } = await (supabase as any).from("follows")
        .select("follower_id,profiles!follows_follower_id_fkey(username,display_name,avatar_path)")
        .eq("following_id", sessionUser.id).eq("status", "pending").order("created_at", { ascending: false });
      if (alive) setFollowRequests(data ?? []);
    };
    void loadFollowRequests();
    return () => { alive = false; };
  }, [sessionUser?.id]);

  useEffect(() => {
    if (!sessionUser) { setNotificationUnreadCount(0); return; }
    let alive = true;
    const loadUnreadCount = async () => {
      const { count } = await (supabase as any).from("notifications")
        .select("id", { count: "exact", head: true }).eq("user_id", sessionUser.id).is("read_at", null);
      if (alive) setNotificationUnreadCount(count ?? 0);
    };
    void loadUnreadCount();
    const channel = supabase.channel("happy-notifications-" + sessionUser.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: "user_id=eq." + sessionUser.id }, () => {
        if (alive) setNotificationUnreadCount(current => current + 1);
      }).subscribe();
    return () => { alive = false; void supabase.removeChannel(channel); };
  }, [sessionUser?.id]);

  useEffect(() => {
    if (!sessionUser) { setLiked([]); setSaved([]); setFollowingIds([]); return; }
    let alive = true;
    const loadPersonalData = async () => {
      const [likeResult, bookmarkResult, followResult, profileResult] = await Promise.all([
        (supabase as any).from("likes").select("video_id").eq("user_id", sessionUser.id),
        (supabase as any).from("bookmarks").select("video_id").eq("user_id", sessionUser.id),
        (supabase as any).from("follows").select("following_id").eq("follower_id", sessionUser.id).eq("status", "accepted"),
        (supabase as any).from("profiles").select("username,display_name,bio,is_private,avatar_path").eq("id", sessionUser.id).maybeSingle(),
      ]);
      if (!alive) return;
      setLiked((likeResult.data ?? []).map((row:any) => row.video_id));
      setSaved((bookmarkResult.data ?? []).map((row:any) => row.video_id));
      setFollowingIds((followResult.data ?? []).map((row:any) => row.following_id));
      if (profileResult.data) {
        setProfileUsername(profileResult.data.username);
        setProfileName(profileResult.data.display_name || profileResult.data.username);
        setProfileBio(profileResult.data.bio || "");
        setIsPrivateProfile(profileResult.data.is_private === true);
        const path = profileResult.data.avatar_path || "";
        setAvatarPath(path);
        setAvatarUrl(path ? supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl : "");
      }
    };
    void loadPersonalData();
    return () => { alive = false; };
  }, [sessionUser?.id]);

  useEffect(() => {
    let alive = true;
    const loadProfiles = async () => {
      const { data } = await (supabase as any).from("profiles")
        .select("id,username,display_name,avatar_path").order("username").limit(100);
      if (alive) setChatProfiles((data ?? [])
        .filter((person:any) => person.id !== sessionUser?.id)
        .map((person:any) => ({
          id: person.id,
          username: person.username,
          display_name: person.display_name,
          avatarUrl: person.avatar_path ? supabase.storage.from("avatars").getPublicUrl(person.avatar_path).data.publicUrl : "",
        })));
    };
    void loadProfiles();
    return () => { alive = false; };
  }, [sessionUser?.id]);

  useEffect(() => {
    if (!sessionUser || !activeChat) { setDmMessages([]); return; }
    let alive = true;
    const loadMessages = async () => {
      const filter = `and(sender_id.eq.${sessionUser.id},recipient_id.eq.${activeChat}),and(sender_id.eq.${activeChat},recipient_id.eq.${sessionUser.id})`;
      const { data } = await (supabase as any).from("direct_messages").select("id,sender_id,recipient_id,body,created_at")
        .or(filter).order("created_at", { ascending: true }).limit(200);
      if (alive) setDmMessages(data ?? []);
      await (supabase as any).from("direct_messages").update({ read_at: new Date().toISOString() })
        .eq("sender_id", activeChat).eq("recipient_id", sessionUser.id).is("read_at", null);
    };
    void loadMessages();
    const channel = supabase.channel("happy-dm-" + sessionUser.id + "-" + activeChat)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages" }, () => { void loadMessages(); })
      .subscribe();
    return () => { alive = false; void supabase.removeChannel(channel); };
  }, [sessionUser?.id, activeChat]);

  const sendDirectMessage = async () => {
    if (!sessionUser || !activeChat || !messageDraft.trim()) return;
    const { error } = await (supabase as any).from("direct_messages").insert({
      sender_id: sessionUser.id, recipient_id: activeChat, body: messageDraft.trim().slice(0, 2000),
    });
    if (error) { toast("Сообщение не отправлено: " + error.message); return; }
    setMessageDraft("");
  };

  const uploadAvatar = async (file?: File) => {
    if (!sessionUser) { toast("Сначала войди через Google"); return; }
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { toast("Аватар должен быть JPG, PNG или WebP"); return; }
    if (file.size > 2 * 1024 * 1024) { toast("Аватар должен быть меньше 2 МБ"); return; }
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = sessionUser.id + "/" + crypto.randomUUID() + "." + extension;
    const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type, cacheControl: "3600", upsert: false });
    if (uploadError) { toast("Не удалось загрузить аватар: " + uploadError.message); return; }
    const { error: updateError } = await (supabase as any).from("profiles").update({ avatar_path: path }).eq("id", sessionUser.id);
    if (updateError) { await supabase.storage.from("avatars").remove([path]); toast("Не удалось сохранить аватар"); return; }
    if (avatarPath) await supabase.storage.from("avatars").remove([avatarPath]);
    setAvatarPath(path);
    setAvatarUrl(supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
    toast("Аватар обновлён ☀️");
  };

  const saveProfile = async () => {
    if (!sessionUser) { toast("Сначала войди через Google"); return; }
    const cleanUsername = profileUsername.trim().toLowerCase().replace(/^@/, "");
    if (!/^[a-z0-9_.]{3,24}$/.test(cleanUsername)) { toast("Username: 3–24 символа, только латиница, цифры, точка и _"); return; }
    const { error } = await (supabase as any).from("profiles").update({
      username: cleanUsername,
      display_name: profileName.trim().slice(0, 40),
      bio: profileBio.trim().slice(0, 160),
      is_private: isPrivateProfile,
    }).eq("id", sessionUser.id);
    if (error) { toast("Не удалось сохранить профиль: " + error.message); return; }
    setEditingProfile(false);
    toast("Профиль сохранён ☀️");
  };

  const openNotifications = async () => {
    if (!sessionUser) { toast("Войди через Google, чтобы видеть уведомления"); return; }
    const { data, error } = await (supabase as any).from("notifications")
      .select("id,type,created_at,read_at,profiles!notifications_actor_id_fkey(username,display_name)")
      .eq("user_id", sessionUser.id).order("created_at", { ascending: false }).limit(50);
    if (error) { toast("Не удалось загрузить уведомления"); return; }
    setNotifications(data ?? []);
    setNotificationsOpen(true);
    const unread = (data ?? []).filter((item:any) => !item.read_at).map((item:any) => item.id);
    if (unread.length) {
      await (supabase as any).from("notifications").update({ read_at: new Date().toISOString() }).in("id", unread);
      setNotifications(current => current.map(item => unread.includes(item.id) ? { ...item, read_at: new Date().toISOString() } : item));
    }
    setNotificationUnreadCount(0);
  };

  const reviewFollowRequest = async (followerId: string, accept: boolean) => {
    if (!sessionUser) return;
    const result = accept
      ? await (supabase as any).from("follows").update({ status: "accepted" }).eq("follower_id", followerId).eq("following_id", sessionUser.id).eq("status", "pending")
      : await (supabase as any).from("follows").delete().eq("follower_id", followerId).eq("following_id", sessionUser.id).eq("status", "pending");
    if (result.error) { toast("Не удалось обработать запрос: " + result.error.message); return; }
    setFollowRequests(current => current.filter(request => request.follower_id !== followerId));
    if (accept) setProfileStats(current => ({ ...current, followers: current.followers + 1 }));
    toast(accept ? "Подписчик одобрен ☀️" : "Запрос отклонён");
  };

  const toggleFollow = async (targetId: string) => {
    if (!sessionUser) { toast("Войди через Google, чтобы подписываться"); return; }
    if (targetId === sessionUser.id) return;
    const isFollowing = followingIds.includes(targetId);
    const result = isFollowing
      ? await (supabase as any).from("follows").delete().eq("follower_id", sessionUser.id).eq("following_id", targetId)
      : await (supabase as any).from("follows").insert({ follower_id: sessionUser.id, following_id: targetId }).select("status").single();
    if (result.error) { toast("Не удалось изменить подписку: " + result.error.message); return; }
    if (isFollowing) {
      setFollowingIds(current => current.filter(id => id !== targetId));
    } else if (result.data?.status === "pending") {
      toast("Запрос на подписку отправлен ☀️");
    } else {
      setFollowingIds(current => [...current, targetId]);
    }
  };

  const submitReport = async () => {
    if (!sessionUser || !reportVideo) { toast("Войди, чтобы отправить жалобу"); return; }
    if (!reportVideo.userId) { toast("Демо-видео нельзя отправить на модерацию"); setReportVideo(null); return; }
    const { error } = await (supabase as any).from("reports").insert({
      reporter_id: sessionUser.id,
      target_type: "video",
      target_id: String(reportVideo.id),
      reason: reportReason,
      details: reportDetails.trim().slice(0, 500),
    });
    if (error) { toast("Не удалось отправить жалобу: " + error.message); return; }
    setReportVideo(null);
    setReportDetails("");
    setReportReason("spam");
    toast("Жалоба отправлена модераторам HAPPY");
  };

  const blockCreator = async (video: Video) => {
    if (!sessionUser || !video.userId) { toast("Нельзя заблокировать демо-автора"); return; }
    if (video.userId === sessionUser.id) { toast("Себя блокировать не надо 🙂"); return; }
    const { error } = await (supabase as any).from("blocks").insert({ blocker_id: sessionUser.id, blocked_id: video.userId });
    if (error && !String(error.message).toLowerCase().includes("duplicate")) { toast("Не удалось заблокировать пользователя: " + error.message); return; }
    setVideos(current => current.filter(item => item.userId !== video.userId));
    setFollowingIds(current => current.filter(id => id !== video.userId));
    setChatProfiles(current => current.filter(person => person.id !== video.userId));
    if (activeChat === video.userId) setActiveChat("");
    setActionVideo(null);
    toast("Пользователь заблокирован. Его видео и сообщения скрыты.");
  };

  const signInWithGoogle = () => {
    window.location.assign("/auth");
  };

  const publishDemo = async () => {
    if (!selectedFile) { toast("Сначала выбери видео"); return; }
    if (!sessionUser) { toast("Сначала войди через Google"); return; }
    setPublishing(true);
    let uploadFile = selectedFile;
    try {
      if (selectedFile.size >= 12 * 1024 * 1024) {
        setUploadStatus("Сжимаю видео без потери звука...");
        uploadFile = await compressVideoForUpload(selectedFile);
        if (uploadFile.size < selectedFile.size) {
          toast("Видео уменьшено: " + (selectedFile.size / (1024 * 1024)).toFixed(1) + " → " + (uploadFile.size / (1024 * 1024)).toFixed(1) + " МБ");
        }
      }
      if (uploadFile.size > 100 * 1024 * 1024) {
        toast("После сжатия видео всё ещё больше лимита 100 МБ. Выбери файл поменьше.");
        return;
      }
      setUploadStatus("Проверяю свободное место...");
      const { data: usedBytes, error: usageError } = await supabase.rpc("get_happy_video_storage_usage");
      if (usageError || usedBytes === null || usedBytes === undefined) {
        toast("Не удалось проверить свободное место. Попробуй позже.");
        return;
      }
      const appStorageLimit = 1024 * 1024 * 1024;
      if (Number(usedBytes) + uploadFile.size > appStorageLimit) {
        await createUploadRequest(selectedFile);
        return;
      }
      const extension = uploadFile.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
      const storagePath = sessionUser.id + "/" + crypto.randomUUID() + "." + extension;
      const cleanCaption = caption.trim() || "Моё новое видео ☀️";
      setUploadStatus("Загружаю в HAPPY Cloud...");
      const { error: uploadError } = await supabase.storage.from("videos").upload(storagePath, uploadFile, {
        contentType: uploadFile.type || "video/mp4", cacheControl: "3600", upsert: false,
      });
      if (uploadError) {
        const message = uploadError.message.toLowerCase();
        if (message.includes("quota") || message.includes("storage limit") || message.includes("exceeded") || message.includes("not enough")) {
          await createUploadRequest(selectedFile);
          return;
        }
        throw uploadError;
      }
      const { data: row, error: insertError } = await supabase.from("videos").insert({
        user_id: sessionUser.id, storage_path: storagePath, caption: cleanCaption,
        hashtags: [], audio_label: "Original sound",
      }).select("id,like_count,comment_count").single();
      if (insertError) {
        await supabase.storage.from("videos").remove([storagePath]);
        throw insertError;
      }
      const { data: signed, error: signedError } = await supabase.storage.from("videos").createSignedUrl(storagePath, 3600);
      if (signedError) throw signedError;
      setVideos(current => [{
        id: row.id, userId: sessionUser.id, creator: profileName || "Ты", handle: "@" + profileUsername, caption: cleanCaption, tags: [], image: "",
        videoUrl: signed.signedUrl, storagePath, createdAt: new Date().toISOString(), likes: row.like_count ?? 0,
        comments: row.comment_count ?? 0, sound: "Original sound",
      }, ...current]);
      setUploadOpen(false); setCaption(""); setPreview(""); setSelectedFile(null);
      toast("Копия видео загружена в HAPPY. Оригинал остался на телефоне ☀️");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Неизвестная ошибка";
      toast("Ошибка публикации: " + message);
    } finally { setPublishing(false); setUploadStatus(""); }
  };

  return (
    <div className="min-h-screen bg-[#101114] text-white">
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-white/8 px-5 py-7 lg:flex">
          <div className="mb-10 flex items-center gap-2 px-2">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#FFD83D] text-[#171717]"><Sun size={24} fill="currentColor" /></span>
            <span className="font-display text-3xl font-black tracking-tight">HAPPY<span className="text-[#FFD83D]">.</span></span>
          </div>
          <nav className="space-y-2">
            {navItems.map(item => {
              const Icon = item.icon;
              return <button key={item.id} onClick={() => setPage(item.id)} className={`flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left text-[15px] font-semibold transition ${page === item.id ? "bg-[#FFD83D] text-[#171717]" : "text-white/65 hover:bg-white/7 hover:text-white"}`}>
                <Icon size={21} />{item.label}
              </button>;
            })}
            <button onClick={() => setUploadOpen(true)} className="mt-4 flex w-full items-center gap-4 rounded-2xl border border-[#FFD83D]/50 px-4 py-3.5 font-bold text-[#FFD83D] hover:bg-[#FFD83D]/10"><PlusSquare size={21}/>Создать</button>
          </nav>
          <div className="mt-auto rounded-3xl border border-white/8 bg-white/[0.035] p-4">
            <div className="mb-2 flex items-center gap-2 text-[#FFD83D]"><Sun size={16}/><span className="text-xs font-bold uppercase tracking-[.18em]">Stay sunny</span></div>
            <p className="text-sm leading-6 text-white/55">Место, где каждый момент может стать ярче.</p>
          </div>
          <button onClick={() => isAdmin ? setPage("admin") : toast("Настройки появятся позже")} className="mt-5 flex items-center gap-3 px-3 py-2 text-sm text-white/45"><Settings size={18}/>{isAdmin ? "Управление HAPPY" : "Настройки"}</button>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-white/8 bg-[#101114]/90 px-4 backdrop-blur-xl sm:px-7">
            <div className="flex items-center gap-2 lg:hidden"><Sun className="text-[#FFD83D]" fill="currentColor"/><span className="font-display text-2xl font-black">HAPPY<span className="text-[#FFD83D]">.</span></span></div>
            <div className="hidden items-center gap-2 text-sm text-white/45 lg:flex"><span className="h-2 w-2 rounded-full bg-[#FFD83D]"/>Твоя лента сегодня</div>
            <label className="flex h-10 w-full max-w-[360px] items-center gap-2 rounded-full border border-white/10 bg-white/[0.045] px-4 text-white/45 focus-within:border-[#FFD83D]/60">
              <Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter") setPage("explore"); }} placeholder="Поиск видео, людей и тегов" className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/35"/>
            </label>
            {!sessionUser && <button onClick={signInWithGoogle} className="ml-2 rounded-full bg-[#FFD83D] px-3 py-2 text-xs font-extrabold text-[#171717]">Войти</button>}
            <button onClick={() => void openNotifications()} className="relative ml-3 rounded-full p-2.5 text-white/65 hover:bg-white/8"><Bell size={20}/>{notificationUnreadCount > 0 && <span className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-[#FFD83D] px-1 text-[9px] font-black text-[#171717]">{notificationUnreadCount > 9 ? "9+" : notificationUnreadCount}</span>}</button>
          </header>

          {page === "home" && <div className="mx-auto max-w-[760px] px-3 pb-24 pt-5 sm:px-7">
            <div className="mb-5 flex items-center justify-center gap-8 border-b border-white/8">
              <button onClick={() => setTab("for-you")} className={`relative pb-4 text-sm font-bold ${tab === "for-you" ? "text-white" : "text-white/40"}`}>Для тебя{tab === "for-you" && <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-[#FFD83D]"/>}</button>
              <button onClick={() => setTab("following")} className={`relative pb-4 text-sm font-bold ${tab === "following" ? "text-white" : "text-white/40"}`}>Подписки{tab === "following" && <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-[#FFD83D]"/>}</button>
            </div>
            <div className="mb-5 flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
              {["Тренды", "Юмор", "Музыка", "Игры", "Путешествия", "Животные"].map((tag, i) => <button key={tag} onClick={() => setQuery(tag === "Тренды" ? "" : tag)} className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white/65 hover:border-[#FFD83D]/50 hover:text-[#FFD83D]">{i === 0 ? "✦ " : "# "}{tag}</button>)}
            </div>
            {visibleVideos.length === 0 && <div className="rounded-3xl border border-white/10 p-10 text-center text-white/50">{tab === "following" && !sessionUser ? "Войди через Google, чтобы видеть видео авторов, на которых подписан." : videos.length === 0 && !query ? "В HAPPY пока нет видео. Опубликуй первое!" : "Ничего не найдено. Попробуй другой запрос."}</div>}
            <div className="space-y-6">
              {visibleVideos.map((video, index) => <article key={video.id} className="overflow-hidden rounded-[28px] border border-white/8 bg-[#191a1f]">
                <div className="flex items-center justify-between px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="grid h-10 w-10 overflow-hidden place-items-center rounded-full bg-gradient-to-br from-[#FFE77A] to-[#E9A900] text-sm font-black text-[#29200a]">{video.avatarUrl ? <img src={video.avatarUrl} alt="" className="h-full w-full object-cover"/> : video.creator.slice(0,1)}</div>
                    <div><p className="text-sm font-bold">{video.creator}</p><p className="text-xs text-white/40">{video.handle} · {video.createdAt ? new Date(video.createdAt).toLocaleDateString("ru-RU") : "только что"}</p></div>
                  </div>
                  <div className="relative">
                    <button onClick={() => setActionVideo(current => current === String(video.id) ? null : String(video.id))} className="rounded-full p-2 text-white/45 hover:bg-white/8" aria-label="Действия с видео"><MoreHorizontal/></button>
                    {actionVideo === String(video.id) && <div className="absolute right-0 top-10 z-20 min-w-48 rounded-xl border border-white/10 bg-[#25262c] p-2 shadow-xl"><button onClick={() => { setReportVideo(video); setActionVideo(null); }} disabled={!video.userId} className="w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/10 disabled:opacity-40">Пожаловаться на видео</button><button onClick={() => void blockCreator(video)} disabled={!video.userId || video.userId === sessionUser?.id} className="w-full rounded-lg px-3 py-2 text-left text-xs text-rose-300 hover:bg-white/10 disabled:opacity-40">Заблокировать автора</button></div>}
                  </div>
                </div>
                <div className="relative aspect-[4/4.5] max-h-[620px] overflow-hidden bg-[#26272d]">
                  {video.videoUrl ? <video src={video.videoUrl} controls playsInline muted={muted} className="h-full w-full object-cover"/> : video.image ? <img src={video.image} alt="" className="h-full w-full object-cover"/> : <div className="grid h-full place-items-center bg-gradient-to-br from-[#5a4811] to-[#171717]"><Play size={56} className="text-[#FFD83D]"/></div>}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/5"/>
                  <button onClick={() => setMuted(!muted)} className="absolute right-4 top-4 rounded-full bg-black/35 p-2.5 text-white backdrop-blur"><span className="sr-only">Звук</span>{muted ? <VolumeX size={18}/> : <Volume2 size={18}/>}</button>
                  <div className="absolute bottom-4 left-4 right-20 text-shadow-soft">
                    <p className="mb-2 text-sm font-semibold">{video.caption}</p>
                    <div className="flex flex-wrap gap-2">{video.tags.map(tag => <button key={tag} onClick={() => setQuery(tag)} className="text-xs font-bold text-[#FFE36A]">#{tag}</button>)}</div>
                    <p className="mt-3 flex items-center gap-2 text-xs text-white/75"><Music2 size={14}/>{video.sound}</p>
                  </div>
                  <div className="absolute bottom-5 right-4 flex flex-col items-center gap-5">
                    <button onClick={() => toggleLike(video.id)} className="flex flex-col items-center gap-1"><span className={`grid h-11 w-11 place-items-center rounded-full bg-black/35 backdrop-blur transition ${liked.includes(video.id) ? "text-[#FFD83D]" : "text-white"}`}><Heart size={25} fill={liked.includes(video.id) ? "currentColor" : "none"}/></span><span className="text-xs font-bold text-white">{video.likes.toLocaleString("ru-RU")}</span></button>
                    <button onClick={() => void openComments(video)} className="flex flex-col items-center gap-1 text-white"><span className="grid h-11 w-11 place-items-center rounded-full bg-black/35 backdrop-blur"><MessageSquare size={23}/></span><span className="text-xs font-bold">{video.comments}</span></button>
                    <button onClick={() => { navigator.clipboard?.writeText(window.location.href); toast("Ссылка скопирована"); }} className="grid h-11 w-11 place-items-center rounded-full bg-black/35 text-white backdrop-blur"><Share2 size={22}/></button>
                    <button onClick={() => void toggleBookmark(video.id)} className={`grid h-11 w-11 place-items-center rounded-full bg-black/35 backdrop-blur ${saved.some(value => String(value) === String(video.id)) ? "text-[#FFD83D]" : "text-white"}`}><Bookmark size={21} fill={saved.includes(video.id) ? "currentColor" : "none"}/></button>
                  </div>
                </div>
              </article>)}
            </div>
            <button onClick={() => setUploadOpen(true)} className="fixed bottom-24 right-5 z-20 grid h-14 w-14 place-items-center rounded-2xl bg-[#FFD83D] text-[#171717] shadow-[0_8px_35px_#ffd83d44] lg:hidden"><PlusSquare size={25}/></button>
          </div>}

          {page === "explore" && <section className="mx-auto max-w-3xl px-4 py-7 sm:px-7">
            <div className="mb-7"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#FFD83D]">Открой новое</p><h1 className="mt-2 font-display text-3xl font-black sm:text-4xl">Интересное</h1><p className="mt-2 text-sm text-white/45">Видео и темы, которые сейчас обсуждают</p></div>
            <div className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ["#happyday","Открой тему","from-amber-300/30 to-orange-500/10"],
                ["#юмор","Открой тему","from-fuchsia-400/25 to-violet-500/10"],
                ["#музыка","Открой тему","from-cyan-300/20 to-blue-500/10"],
                ["#игры","Открой тему","from-emerald-300/20 to-green-600/10"],
                ["#путешествия","Открой тему","from-sky-300/20 to-indigo-500/10"],
                ["#животные","Открой тему","from-rose-300/20 to-pink-500/10"]
              ].map(([tag,count,gradient])=><button key={tag} onClick={()=>{setQuery(tag.slice(1));setPage("home");}} className={`rounded-2xl border border-white/10 bg-gradient-to-br ${gradient} p-4 text-left transition hover:-translate-y-0.5`}><Hash className="mb-5 text-[#FFD83D]" size={20}/><p className="font-display text-xl font-black">{tag}</p><p className="mt-1 text-xs text-white/45">{count}</p></button>)}
            </div>
            <h2 className="mb-4 text-lg font-extrabold">Авторы, которых стоит открыть</h2>
            <div className="space-y-3">{chatProfiles.filter(person => !query || (person.username + " " + person.display_name).toLowerCase().includes(query.toLowerCase().replace(/^@/, ""))).length === 0 ? <p className="rounded-2xl border border-white/10 p-5 text-sm text-white/45">Подходящих авторов пока нет.</p> : chatProfiles.filter(person => !query || (person.username + " " + person.display_name).toLowerCase().includes(query.toLowerCase().replace(/^@/, ""))).map(person=><div key={person.id} className="flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[.035] p-3"><div className="grid h-12 w-12 overflow-hidden place-items-center rounded-full bg-gradient-to-br from-[#FFE77A] to-[#E9A900] font-black text-[#29200a]">{person.avatarUrl ? <img src={person.avatarUrl} alt="" className="h-full w-full object-cover"/> : (person.display_name || person.username)[0]?.toUpperCase()}</div><div className="min-w-0 flex-1"><p className="font-bold">{person.display_name || person.username}</p><p className="text-xs text-white/40">@{person.username}</p></div><button onClick={()=>void toggleFollow(person.id)} className={`rounded-full px-4 py-2 text-xs font-extrabold ${followingIds.includes(person.id)?"border border-white/15 text-white/65":"bg-[#FFD83D] text-[#171717]"}`}>{followingIds.includes(person.id)?"Вы подписаны":"Подписаться"}</button></div>)}</div>
          </section>}

          {page === "inbox" && <section className="mx-auto grid max-w-5xl gap-4 px-3 py-5 sm:grid-cols-[280px_1fr] sm:px-6">
            <div className="overflow-hidden rounded-3xl border border-white/10 bg-white/[.025]">
              <div className="border-b border-white/8 p-5"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#FFD83D]">HAPPY chat</p><h1 className="mt-1 font-display text-2xl font-black">Сообщения</h1></div>
              {!sessionUser ? <div className="p-5 text-sm text-white/50">Войди через Google, чтобы переписываться.</div> : chatProfiles.map(person=><button key={person.id} onClick={()=>setActiveChat(person.id)} className={`flex w-full items-center gap-3 border-b border-white/5 p-4 text-left ${activeChat===person.id?"bg-[#FFD83D]/10":"hover:bg-white/[.04]"}`}><div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#FFE77A] to-[#E9A900] font-black text-[#29200a]">{(person.display_name || person.username)[0]?.toUpperCase()}</div><div className="min-w-0 flex-1"><p className="font-bold">{person.display_name || person.username}</p><p className="truncate text-xs text-white/40">@{person.username}</p></div></button>)}
            </div>
            <div className="flex min-h-[520px] flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[.025]">
              {activeChat ? <><div className="flex items-center gap-3 border-b border-white/8 p-4"><div className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-[#FFE77A] to-[#E9A900] font-black text-[#29200a]">{(chatProfiles.find(p=>p.id===activeChat)?.display_name || chatProfiles.find(p=>p.id===activeChat)?.username || "?")[0]?.toUpperCase()}</div><div><p className="font-bold">{chatProfiles.find(p=>p.id===activeChat)?.display_name || chatProfiles.find(p=>p.id===activeChat)?.username}</p><p className="text-xs text-[#FFD83D]">@{chatProfiles.find(p=>p.id===activeChat)?.username}</p></div></div>
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">{dmMessages.map(message=><div key={message.id} className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm ${message.sender_id===sessionUser?.id?"ml-auto bg-[#FFD83D] text-[#171717]":"bg-white/[.08] text-white"}`}>{message.body}<p className="mt-1 text-[10px] opacity-50">{new Date(message.created_at).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})}</p></div>)}</div>
              <form onSubmit={e=>{e.preventDefault();void sendDirectMessage();}} className="flex gap-2 border-t border-white/8 p-3"><input value={messageDraft} onChange={e=>setMessageDraft(e.target.value)} placeholder="Напиши сообщение..." className="min-w-0 flex-1 rounded-full bg-white/[.06] px-4 py-3 text-sm outline-none focus:ring-1 focus:ring-[#FFD83D]/50"/><button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#FFD83D] text-[#171717]"><MessageCircle size={19}/></button></form></> : <div className="grid flex-1 place-items-center p-8 text-center text-sm text-white/40">Выбери пользователя слева, чтобы начать переписку.</div>}
            </div>
          </section>}

          {page === "admin" && isAdmin && <section className="mx-auto max-w-4xl px-4 py-8 sm:px-7">
            <div className="mb-6"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#FFD83D]">HAPPY Storage Manager</p><h1 className="mt-2 font-display text-3xl font-black">Заявки на публикацию</h1><p className="mt-2 text-sm text-white/45">Заявки не содержат сами видео. После одобрения автору нужно повторно выбрать исходный файл, когда появится место.</p>{storageUsedBytes !== null && <div className="mt-4 rounded-2xl border border-white/10 bg-white/[.03] p-4"><div className="mb-2 flex justify-between text-xs text-white/60"><span>Использовано Supabase</span><span>{(storageUsedBytes / (1024 * 1024)).toFixed(1)} МБ / 1024 МБ</span></div><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#FFD83D]" style={{ width: Math.min(100, storageUsedBytes / (1024 * 1024 * 1024) * 100) + "%" }}/></div></div>}</div>
            <div className="mb-8 space-y-3">{uploadRequests.length === 0 ? <div className="rounded-2xl border border-white/10 p-8 text-center text-white/45">Заявок пока нет</div> : uploadRequests.map(request => <article key={request.id} className="rounded-2xl border border-white/10 bg-white/[.03] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="font-bold">{request.file_name}</p><p className="mt-1 text-xs text-white/45">{(request.file_size_bytes / (1024 * 1024)).toFixed(1)} МБ · {new Date(request.created_at).toLocaleString("ru-RU")}</p><p className="mt-2 text-sm text-white/70">{request.caption}</p></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${request.status === "pending" ? "bg-amber-400/15 text-amber-300" : request.status === "approved" ? "bg-emerald-400/15 text-emerald-300" : "bg-rose-400/15 text-rose-300"}`}>{request.status === "pending" ? "Ожидает" : request.status === "approved" ? "Одобрено" : "Отклонено"}</span></div>
              {request.status === "pending" && <div className="mt-4 flex gap-2"><button onClick={() => reviewUploadRequest(request.id, "approved")} className="rounded-xl bg-[#FFD83D] px-4 py-2 text-xs font-extrabold text-[#171717]">Разрешить повторную загрузку</button><button onClick={() => reviewUploadRequest(request.id, "rejected")} className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-white/70">Отклонить</button></div>}
            </article>)}</div>
            <div className="mt-10"><h2 className="mb-3 font-display text-2xl font-black">Жалобы пользователей · {moderationReports.filter(report => report.status === "open").length} открыто</h2><div className="space-y-3">{moderationReports.length === 0 ? <div className="rounded-2xl border border-white/10 p-6 text-center text-sm text-white/45">Жалоб пока нет</div> : moderationReports.map(report=><article key={report.id} className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold">{report.target_type === "video" ? "Жалоба на видео" : report.target_type === "user" ? "Жалоба на пользователя" : "Жалоба на комментарий"}</p><span className={`rounded-full px-3 py-1 text-[10px] font-bold ${report.status === "open" ? "bg-amber-400/15 text-amber-300" : "bg-white/10 text-white/50"}`}>{report.status === "open" ? "Открыта" : report.status === "reviewed" ? "Проверена" : "Отклонена"}</span></div><p className="mt-2 text-sm text-white/75">Причина: {report.reason}</p>{report.details && <p className="mt-1 text-xs text-white/45">{report.details}</p>}<p className="mt-1 break-all text-[10px] text-white/25">ID: {report.target_id} · {new Date(report.created_at).toLocaleString("ru-RU")}</p>{report.status === "open" && <div className="mt-3 flex gap-2"><button onClick={()=>void reviewReport(report.id,"reviewed")} className="rounded-lg bg-[#FFD83D] px-3 py-2 text-xs font-extrabold text-[#171717]">Проверено</button><button onClick={()=>void reviewReport(report.id,"dismissed")} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-white/60">Отклонить</button></div>}</article>)}</div></div>
          </section>}

          {page === "profile" && <section className="mx-auto max-w-3xl px-4 py-8 sm:px-7">
            {isAdmin && <button onClick={() => setPage("admin")} className="mb-4 flex w-full items-center justify-between rounded-2xl border border-[#FFD83D]/30 bg-[#FFD83D]/[.07] p-4 text-left text-sm font-bold text-[#FFD83D]">Управление HAPPY Storage Manager <span>→</span></button>}
            <div className="rounded-[28px] border border-white/10 bg-gradient-to-br from-[#FFD83D]/10 to-transparent p-6 sm:p-8">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center"><div className="grid h-24 w-24 overflow-hidden place-items-center rounded-full border-4 border-[#FFD83D]/60 bg-gradient-to-br from-[#FFE77A] to-[#E9A900] font-display text-4xl font-black text-[#29200a]">{avatarUrl ? <img src={avatarUrl} alt="Аватар профиля" className="h-full w-full object-cover"/> : (profileName[0] || "H").toUpperCase()}</div><div className="min-w-0 flex-1"><h1 className="font-display text-3xl font-black">{profileName}</h1><p className="mt-1 text-sm text-white/45">@{profileUsername}</p><p className="mt-3 text-sm text-white/75">{profileBio}</p></div><button onClick={()=>setEditingProfile(v=>!v)} className="rounded-full border border-[#FFD83D]/50 px-5 py-2.5 text-sm font-bold text-[#FFD83D]">Редактировать</button></div>
              <div className="mt-7 flex gap-8 border-t border-white/10 pt-5"><div><p className="text-xl font-black">{profileStats.following}</p><p className="text-xs text-white/40">Подписки</p></div><div><p className="text-xl font-black">{profileStats.followers}</p><p className="text-xs text-white/40">Подписчики</p></div><div><p className="text-xl font-black">{profileStats.posts}</p><p className="text-xs text-white/40">Видео</p></div></div>
            </div>
            {sessionUser && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[.03] p-4"><div><p className="text-sm font-bold">Аккаунт HAPPY</p><p className="text-xs text-white/45">{sessionUser.email || profileUsername}</p></div><button onClick={async()=>{await supabase.auth.signOut();setPage("home");toast("Ты вышел из аккаунта");}} className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold text-white/70">Выйти</button></div>}
            {editingProfile && <div className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-white/[.03] p-5"><input ref={avatarFileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e=>void uploadAvatar(e.target.files?.[0])}/><button onClick={()=>avatarFileRef.current?.click()} className="rounded-xl border border-[#FFD83D]/40 px-4 py-2 text-xs font-bold text-[#FFD83D]">Загрузить аватар · до 2 МБ</button><label className="block text-xs font-bold text-white/45">USERNAME<input value={profileUsername} onChange={e=>setProfileUsername(e.target.value)} maxLength={24} className="mt-2 w-full rounded-xl bg-white/[.06] p-3 text-sm text-white outline-none"/></label><label className="block text-xs font-bold text-white/45">ИМЯ<input value={profileName} onChange={e=>setProfileName(e.target.value)} maxLength={40} className="mt-2 w-full rounded-xl bg-white/[.06] p-3 text-sm text-white outline-none"/></label><label className="block text-xs font-bold text-white/45">О СЕБЕ<textarea value={profileBio} onChange={e=>setProfileBio(e.target.value)} maxLength={160} className="mt-2 w-full rounded-xl bg-white/[.06] p-3 text-sm text-white outline-none"/></label><label className="flex items-center gap-3 rounded-xl bg-white/[.04] p-3 text-sm text-white/75"><input type="checkbox" checked={isPrivateProfile} onChange={e=>setIsPrivateProfile(e.target.checked)} className="accent-[#FFD83D]"/>Закрытый аккаунт</label><p className="text-[11px] text-white/35">У закрытого аккаунта видео и профиль видны только одобренным подписчикам.</p><button onClick={()=>void saveProfile()} className="rounded-xl bg-[#FFD83D] px-5 py-2.5 text-sm font-extrabold text-[#171717]">Сохранить</button></div>}
            {followRequests.length > 0 && <div className="mt-5 rounded-2xl border border-[#FFD83D]/20 bg-[#FFD83D]/[.04] p-4"><h2 className="mb-3 text-sm font-extrabold">Запросы на подписку · {followRequests.length}</h2><div className="space-y-3">{followRequests.map(request=><div key={request.follower_id} className="flex items-center gap-3"><div className="grid h-10 w-10 overflow-hidden place-items-center rounded-full bg-gradient-to-br from-[#FFE77A] to-[#E9A900] text-sm font-black text-[#29200a]">{request.profiles?.avatar_path ? <img src={supabase.storage.from("avatars").getPublicUrl(request.profiles.avatar_path).data.publicUrl} alt="" className="h-full w-full object-cover"/> : (request.profiles?.display_name || request.profiles?.username || "?")[0]?.toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{request.profiles?.display_name || request.profiles?.username}</p><p className="text-xs text-white/40">@{request.profiles?.username}</p></div><button onClick={()=>void reviewFollowRequest(request.follower_id,true)} className="rounded-lg bg-[#FFD83D] px-3 py-2 text-xs font-extrabold text-[#171717]">Принять</button><button onClick={()=>void reviewFollowRequest(request.follower_id,false)} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-white/60">Отклонить</button></div>)}</div></div>}
            <div className="mt-7 flex items-center justify-between"><h2 className="text-lg font-extrabold">Твои публикации</h2><button onClick={()=>setUploadOpen(true)} className="flex items-center gap-2 rounded-full bg-[#FFD83D] px-4 py-2 text-xs font-extrabold text-[#171717]"><PlusSquare size={15}/> Добавить</button></div>
            {videos.filter(v=>v.userId===sessionUser?.id).length===0?<div className="mt-4 rounded-2xl border border-dashed border-white/15 p-10 text-center"><Play className="mx-auto mb-3 text-[#FFD83D]" size={28}/><p className="font-bold">Пока нет публикаций</p><p className="mt-1 text-xs text-white/40">Твои видео появятся здесь после загрузки</p></div>:<div className="mt-4 grid grid-cols-3 gap-2">{videos.filter(v=>v.userId===sessionUser?.id).map(v=><div key={v.id} className="relative aspect-[3/4] overflow-hidden rounded-xl bg-gradient-to-br from-[#6b5514] to-[#191a1f]">{v.videoUrl ? <video src={v.videoUrl} muted playsInline className="h-full w-full object-cover"/> : v.image ? <img src={v.image} alt="" className="h-full w-full object-cover"/> : null}<div className="absolute inset-x-0 bottom-0 bg-black/55 p-2 text-[10px]">{v.caption}</div></div>)}</div>}
          </section>}
        </main>

        <aside className="sticky top-0 hidden h-screen w-[280px] shrink-0 border-l border-white/8 px-6 py-8 xl:block">
          <div className="rounded-3xl border border-[#FFD83D]/20 bg-gradient-to-br from-[#FFD83D]/12 to-transparent p-5">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#FFD83D]">HAPPY community</p>
            <h2 className="mt-3 font-display text-2xl font-black leading-tight">Делись тем,<br/>что радует.</h2>
            <p className="mt-2 text-sm leading-6 text-white/50">Снимай, вдохновляй и находи своих людей.</p>
            <button onClick={() => setUploadOpen(true)} className="mt-5 w-full rounded-xl bg-[#FFD83D] py-3 text-sm font-extrabold text-[#171717]">Опубликовать видео</button>
          </div>
          <div className="mt-8"><h3 className="mb-4 text-xs font-bold uppercase tracking-[.18em] text-white/35">Популярные теги</h3><div className="space-y-3">{["happyday","юмор","fyp","музыка","лето"].map((tag,i)=><button onClick={()=>setQuery(tag)} key={tag} className="flex w-full items-center justify-between text-left"><span className="flex items-center gap-2 text-sm font-semibold text-white/75"><Hash size={15} className="text-[#FFD83D]"/>{tag}</span><span className="text-xs text-white/30">{["24.8k","18.2k","12.1k","8.4k","6.9k"][i]}</span></button>)}</div></div>
          <div className="mt-10 text-xs leading-6 text-white/25">О HAPPY · Правила · Конфиденциальность<br/>© 2026 HAPPY</div>
        </aside>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-white/10 bg-[#111216]/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur-xl lg:hidden">
        {navItems.map(item => { const Icon = item.icon; return <button key={item.id} onClick={()=>setPage(item.id)} className={`flex min-w-[62px] flex-col items-center gap-1 px-2 py-1 text-[10px] font-semibold ${page===item.id ? "text-[#FFD83D]" : "text-white/40"}`}><Icon size={21}/>{item.label}</button>; })}
      </nav>

      {uploadOpen && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-5">
        <div className="w-full max-w-lg rounded-t-[28px] border border-white/10 bg-[#1a1b20] p-5 sm:rounded-[28px]">
          <div className="mb-5 flex items-center justify-between"><h2 className="font-display text-2xl font-black">Новое видео</h2><button onClick={()=>{setUploadOpen(false);setPreview("");}} className="rounded-full bg-white/8 p-2"><X size={18}/></button></div>
          {!sessionUser && <div className="mb-4 rounded-2xl border border-[#FFD83D]/25 bg-[#FFD83D]/[.06] p-4 text-center"><p className="mb-3 text-sm text-white/70">Чтобы публиковать видео в общей ленте, войди через Google.</p><button onClick={signInWithGoogle} className="rounded-xl bg-[#FFD83D] px-5 py-2.5 text-sm font-extrabold text-[#171717]">Войти через Google</button></div>}
          <button onClick={()=>fileRef.current?.click()} className="flex min-h-44 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#FFD83D]/40 bg-[#FFD83D]/[.06] text-[#FFD83D]">
            {preview ? <video src={preview} controls className="max-h-64 max-w-full rounded-xl"/> : <><Upload size={30}/><span className="font-bold">Выбрать видео</span><span className="text-xs text-white/40">Оригинал останется на телефоне · MP4, MOV и другие</span></>}
          </button>
          <input ref={fileRef} type="file" accept="video/*" className="hidden" onChange={e=>chooseFile(e.target.files?.[0])}/>
          <textarea value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Добавь подпись к видео..." className="mt-4 min-h-24 w-full resize-none rounded-2xl border border-white/10 bg-white/[.04] p-4 text-sm outline-none placeholder:text-white/30 focus:border-[#FFD83D]/50"/>
          <button onClick={publishDemo} disabled={publishing || !sessionUser} className="mt-4 w-full rounded-2xl bg-[#FFD83D] py-3.5 font-extrabold text-[#171717] disabled:cursor-not-allowed disabled:opacity-50">{publishing ? (uploadStatus || "Готовлю видео...") : "Опубликовать"}</button>
          <div className="mt-3 text-center text-[11px] text-white/35">Оригинал остаётся на телефоне. После сжатия лимит одного файла — 100 МБ. Если свободное место HAPPY закончится, можно отправить заявку администратору; файл потребуется выбрать повторно после одобрения.</div>
          {uploadRequests.length > 0 && <div className="mt-3 rounded-xl border border-white/10 bg-white/[.03] p-3"><p className="mb-2 text-xs font-bold text-white/70">Твои заявки</p>{uploadRequests.slice(0,3).map(request => <div key={request.id} className="flex justify-between gap-2 py-1 text-[11px]"><span className="truncate text-white/55">{request.file_name}</span><span className={request.status === "approved" ? "text-emerald-300" : request.status === "rejected" ? "text-rose-300" : "text-amber-300"}>{request.status === "pending" ? "Ожидает" : request.status === "approved" ? "Одобрено, выбери видео заново" : "Отклонено"}</span></div>)}</div>}
        </div>
      </div>}

      {reportVideo && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"><div className="w-full max-w-md rounded-[28px] border border-white/10 bg-[#1a1b20] p-5"><div className="mb-4 flex items-center justify-between"><h2 className="font-display text-xl font-black">Пожаловаться</h2><button onClick={() => setReportVideo(null)} className="rounded-full bg-white/8 p-2"><X size={18}/></button></div><p className="mb-3 text-sm text-white/50">Почему это видео нарушает правила HAPPY?</p><select value={reportReason} onChange={e => setReportReason(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#25262c] p-3 text-sm text-white"><option value="spam">Спам</option><option value="harassment">Травля или оскорбления</option><option value="nudity">Нагота</option><option value="violence">Насилие</option><option value="self_harm">Самоповреждение</option><option value="minor_safety">Безопасность несовершеннолетних</option><option value="private_info">Личные данные</option><option value="other">Другое</option></select><textarea value={reportDetails} onChange={e => setReportDetails(e.target.value)} maxLength={500} placeholder="Дополнительные подробности (необязательно)" className="mt-3 min-h-24 w-full rounded-xl border border-white/10 bg-white/[.04] p-3 text-sm text-white outline-none"/><button onClick={() => void submitReport()} className="mt-4 w-full rounded-xl bg-[#FFD83D] py-3 text-sm font-extrabold text-[#171717]">Отправить жалобу</button></div></div>}

      {notificationsOpen && <div className="fixed inset-0 z-[75] flex items-start justify-center bg-black/75 p-4 pt-20 backdrop-blur-sm">
        <div className="w-full max-w-lg rounded-[28px] border border-white/10 bg-[#1a1b20] p-5">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-display text-xl font-black">Уведомления</h2><button onClick={()=>setNotificationsOpen(false)} className="rounded-full bg-white/8 p-2"><X size={18}/></button></div>
          <div className="max-h-[65vh] space-y-2 overflow-y-auto">{notifications.length ? notifications.map(item=><div key={item.id} className="rounded-xl bg-white/[.04] p-3"><p className="text-sm"><span className="font-bold text-[#FFD83D]">{item.profiles?.display_name || item.profiles?.username || "Пользователь"}</span> {item.type==="like"?"поставил лайк твоему видео":item.type==="comment"?"оставил комментарий":item.type==="follow_request"?"запросил подписку":"подписался на тебя"}</p><p className="mt-1 text-[11px] text-white/35">{new Date(item.created_at).toLocaleString("ru-RU")}</p></div>) : <p className="py-10 text-center text-sm text-white/40">Пока уведомлений нет.</p>}</div>
        </div>
      </div>}
      {commentVideo && <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-5">
        <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-[28px] border border-white/10 bg-[#1a1b20] p-5 sm:rounded-[28px]">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-display text-xl font-black">Комментарии</h2><button onClick={()=>setCommentVideo(null)} className="rounded-full bg-white/8 p-2"><X size={18}/></button></div>
          <div className="min-h-40 flex-1 space-y-3 overflow-y-auto">{commentRows.length ? commentRows.map(row=><div key={row.id} className="rounded-xl bg-white/[.04] p-3"><p className="text-xs font-bold text-[#FFD83D]">{row.profiles?.display_name || row.profiles?.username || "Пользователь"}</p><p className="mt-1 text-sm text-white/85">{row.body}</p></div>) : <p className="py-10 text-center text-sm text-white/40">Пока нет комментариев. Начни первым.</p>}</div>
          <form onSubmit={e=>{e.preventDefault();void submitComment();}} className="mt-4 flex gap-2"><input value={commentDraft} onChange={e=>setCommentDraft(e.target.value)} maxLength={500} placeholder="Напиши комментарий..." className="min-w-0 flex-1 rounded-full bg-white/[.06] px-4 py-3 text-sm outline-none"/><button className="rounded-full bg-[#FFD83D] px-4 text-sm font-bold text-[#171717]">Отправить</button></form>
        </div>
      </div>}
      {notice && <div className="fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-white/10 bg-[#292a30] px-5 py-3 text-sm font-semibold shadow-xl">{notice}</div>}
    </div>
  );
}

export const Route = createFileRoute("/")({ component: Index });
