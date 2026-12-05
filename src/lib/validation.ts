import { z } from "zod";

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const;
export const MAX_HASHTAGS = 8;

/** Turns free text ("#Sunny, good vibes") into clean, unique, lowercase tags. */
export function parseHashtags(input: string): string[] {
  const seen = new Set<string>();
  for (const raw of input.split(/[\s,]+/)) {
    const tag = raw.replace(/^#+/, "").toLowerCase();
    if (tag) seen.add(tag);
  }
  return [...seen];
}

const hashtag = z
  .string()
  .regex(/^[a-z0-9_]{2,30}$/, "Hashtags use 2–30 letters, numbers or underscores");

export const publishSchema = z.object({
  caption: z
    .string()
    .trim()
    .min(1, "Add a caption")
    .max(300, "Captions can be up to 300 characters"),
  hashtags: z.array(hashtag).max(MAX_HASHTAGS, `Use up to ${MAX_HASHTAGS} hashtags`),
});

export function validateVideoFile(file: { type: string; size: number }): string | null {
  if (!(ALLOWED_VIDEO_TYPES as readonly string[]).includes(file.type)) {
    return "Choose an MP4, WebM or MOV video";
  }
  if (file.size > MAX_VIDEO_BYTES) return "Videos can be up to 50 MB";
  if (file.size === 0) return "That file is empty";
  return null;
}

export const profileSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.]{3,24}$/, "3–24 lowercase letters, numbers, dots or underscores"),
  displayName: z.string().trim().min(1, "Add a name").max(40, "Up to 40 characters"),
  bio: z
    .string()
    .trim()
    .max(160, "Up to 160 characters")
    .refine((v) => !containsContactDetails(v), {
      message: "For your safety, don't put emails or phone numbers in your bio",
    }),
});

/** Private contact details must never be shown publicly. */
export function containsContactDetails(text: string): boolean {
  const email = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
  const phone = /(?:\+?\d[\s().-]*){7,}\d/;
  return email.test(text) || phone.test(text);
}

export const commentSchema = z
  .string()
  .trim()
  .min(1, "Write something first")
  .max(500, "Comments can be up to 500 characters");

export const signUpSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters"),
  username: profileSchema.shape.username,
  ageConfirmed: z.literal(true, { message: "You must be 13 or older to use HAPPY" }),
});

export const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});

export function formatCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / 604800)}w`;
}