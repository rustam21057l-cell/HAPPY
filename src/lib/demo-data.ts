// DEMO-ONLY sample content. Nothing in this file is stored in or read from the database.
// It keeps the feed lively before real creators have uploaded anything.
import type { Creator, FeedVideo, VideoComment } from "./types";

const creator = (
  id: string,
  username: string,
  displayName: string,
  bio: string,
  hue: number,
  demoFollowers: number,
  demoFollowing: number,
): Creator => ({
  id: `demo-${id}`,
  username,
  displayName,
  bio,
  hue,
  isPrivate: false,
  isDemo: true,
  demoFollowers,
  demoFollowing,
});

export const DEMO_CREATORS: Creator[] = [
  creator("mila", "mila.sunrise", "Mila Sunrise", "Morning runs, golden light, good moods.", 80, 48200, 312),
  creator("jo", "jo.brews", "Jo Brews", "Tiny coffee cart. Big latte art dreams.", 45, 12900, 540),
  creator("kai", "kai.rides", "Kai Rides", "City loops on two wheels.", 200, 87400, 128),
  creator("noor", "noor.plants", "Noor Plants", "Balcony jungle keeper. Plant tips weekly.", 150, 23100, 410),
  creator("theo", "theo.beats", "Theo Beats", "Bedroom producer. One loop a day.", 30, 156000, 96),
  creator("ines", "ines.coast", "Ines Coast", "Cold swims and warm tea.", 215, 9400, 705),
];

const c = (i: number): Creator => DEMO_CREATORS[i] as Creator;
const hoursAgo = (h: number) => new Date(Date.UTC(2026, 11, 5, 12) - h * 3600_000).toISOString();

export const DEMO_VIDEOS: FeedVideo[] = [
  {
    id: "demo-v1",
    isDemo: true,
    creator: c(0),
    caption: "Caught the first light on the ridge this morning. Worth every early alarm.",
    hashtags: ["sunrise", "morningrun", "goldenhour"],
    audio: "Warm Up — Mila Sunrise",
    likeCount: 18400,
    commentCount: 312,
    createdAt: hoursAgo(3),
    scene: {
      colors: ["oklch(0.82 0.16 80)", "oklch(0.62 0.17 45)", "oklch(0.3 0.08 265)"],
      icon: "sun",
      title: "Ridge at sunrise",
    },
  },
  {
    id: "demo-v2",
    isDemo: true,
    creator: c(1),
    caption: "Trying a sun pour for the first time. Rate my latte art honestly.",
    hashtags: ["latteart", "coffee", "smallbusiness"],
    audio: "Slow Pour — Jo Brews",
    likeCount: 6210,
    commentCount: 148,
    createdAt: hoursAgo(7),
    scene: {
      colors: ["oklch(0.7 0.1 60)", "oklch(0.45 0.08 50)", "oklch(0.22 0.04 40)"],
      icon: "coffee",
      title: "Sun pour latte",
    },
  },
  {
    id: "demo-v3",
    isDemo: true,
    creator: c(2),
    caption: "Empty bike lanes at dusk hit different.",
    hashtags: ["cycling", "citylife", "dusk"],
    audio: "Night Loop — Theo Beats",
    likeCount: 42900,
    commentCount: 890,
    createdAt: hoursAgo(12),
    scene: {
      colors: ["oklch(0.6 0.13 215)", "oklch(0.42 0.1 240)", "oklch(0.2 0.05 265)"],
      icon: "bike",
      title: "Dusk city loop",
    },
  },
  {
    id: "demo-v4",
    isDemo: true,
    creator: c(3),
    caption: "Three plants that forgive you for forgetting to water them.",
    hashtags: ["planttok", "balconygarden", "tips"],
    audio: "Original sound — Noor Plants",
    likeCount: 9730,
    commentCount: 204,
    createdAt: hoursAgo(20),
    scene: {
      colors: ["oklch(0.72 0.15 150)", "oklch(0.5 0.12 160)", "oklch(0.24 0.05 190)"],
      icon: "leaf",
      title: "Forgiving plants",
    },
  },
  {
    id: "demo-v5",
    isDemo: true,
    creator: c(4),
    caption: "Made this loop in ten minutes. Use it for your next video.",
    hashtags: ["beats", "producer", "loop"],
    audio: "Ten Minute Loop — Theo Beats",
    likeCount: 73100,
    commentCount: 1420,
    createdAt: hoursAgo(28),
    scene: {
      colors: ["oklch(0.8 0.15 70)", "oklch(0.55 0.16 35)", "oklch(0.22 0.05 265)"],
      icon: "music",
      title: "Ten minute loop",
    },
  },
  {
    id: "demo-v6",
    isDemo: true,
    creator: c(5),
    caption: "8°C water, 100% awake. Would you jump in?",
    hashtags: ["coldswim", "coast", "wellness"],
    audio: "Waves — Ines Coast",
    likeCount: 3180,
    commentCount: 97,
    createdAt: hoursAgo(40),
    scene: {
      colors: ["oklch(0.75 0.1 200)", "oklch(0.5 0.1 225)", "oklch(0.25 0.06 250)"],
      icon: "waves",
      title: "Cold water swim",
    },
  },
  {
    id: "demo-v7",
    isDemo: true,
    creator: c(0),
    caption: "A tiny routine that makes Mondays lighter.",
    hashtags: ["routine", "goodvibes", "sunrise"],
    audio: "Warm Up — Mila Sunrise",
    likeCount: 11200,
    commentCount: 231,
    createdAt: hoursAgo(52),
    scene: {
      colors: ["oklch(0.88 0.15 95)", "oklch(0.68 0.15 70)", "oklch(0.28 0.06 262)"],
      icon: "sparkles",
      title: "Monday routine",
    },
  },
  {
    id: "demo-v8",
    isDemo: true,
    creator: c(2),
    caption: "Behind the shot: how I film while riding (safely).",
    hashtags: ["behindthescenes", "cycling", "filming"],
    audio: "Original sound — Kai Rides",
    likeCount: 5400,
    commentCount: 76,
    createdAt: hoursAgo(70),
    scene: {
      colors: ["oklch(0.66 0.12 190)", "oklch(0.44 0.09 215)", "oklch(0.2 0.04 262)"],
      icon: "camera",
      title: "Behind the shot",
    },
  },
];

const comment = (id: string, who: number, body: string, h: number): VideoComment => ({
  id: `demo-c-${id}`,
  author: c(who),
  body,
  createdAt: hoursAgo(h),
});

export const DEMO_COMMENTS: Record<string, VideoComment[]> = {
  "demo-v1": [
    comment("1", 2, "That light is unreal. Which trail is this?", 2),
    comment("2", 5, "Setting my alarm for tomorrow because of this.", 1),
  ],
  "demo-v2": [comment("3", 3, "10/10, would sip.", 5), comment("4", 0, "The sun pour is perfect!", 4)],
  "demo-v3": [comment("5", 4, "Glad the loop fits the ride so well.", 9)],
  "demo-v4": [comment("6", 1, "My pothos says thank you.", 15)],
  "demo-v5": [
    comment("7", 2, "Used it on my last ride video!", 20),
    comment("8", 0, "On repeat all morning.", 18),
  ],
  "demo-v6": [comment("9", 3, "Brave. I will watch from the shore.", 30)],
};

export type DemoMessage = { id: string; fromMe: boolean; body: string; createdAt: string };
export type DemoConversation = { id: string; with: Creator; messages: DemoMessage[]; unread: number };

export const DEMO_CONVERSATIONS: DemoConversation[] = [
  {
    id: "demo-chat-1",
    with: c(4),
    unread: 2,
    messages: [
      { id: "m1", fromMe: false, body: "Hey! Feel free to use my loop in your next video.", createdAt: hoursAgo(5) },
      { id: "m2", fromMe: false, body: "Tag me so I can see it.", createdAt: hoursAgo(5) },
    ],
  },
  {
    id: "demo-chat-2",
    with: c(0),
    unread: 0,
    messages: [
      { id: "m3", fromMe: true, body: "Loved the ridge video. Where was it filmed?", createdAt: hoursAgo(26) },
      { id: "m4", fromMe: false, body: "Thank you! It's a local trail, about 20 minutes out of town.", createdAt: hoursAgo(25) },
    ],
  },
  {
    id: "demo-chat-3",
    with: c(3),
    unread: 0,
    messages: [
      { id: "m5", fromMe: false, body: "Your plant question made it into this week's tips!", createdAt: hoursAgo(60) },
    ],
  },
];

export type DemoNotification = {
  id: string;
  actor: Creator;
  type: "like" | "comment" | "follow";
  text: string;
  createdAt: string;
};

export const DEMO_NOTIFICATIONS: DemoNotification[] = [
  { id: "demo-n1", actor: c(2), type: "like", text: "liked your video", createdAt: hoursAgo(1) },
  { id: "demo-n2", actor: c(5), type: "follow", text: "started following you", createdAt: hoursAgo(6) },
  { id: "demo-n3", actor: c(1), type: "comment", text: "commented: “This made my day.”", createdAt: hoursAgo(22) },
];

export const DEMO_TRENDING_TAGS = ["sunrise", "goodvibes", "latteart", "cycling", "planttok", "beats"];

export const findDemoCreator = (username: string) =>
  DEMO_CREATORS.find((d) => d.username === username.toLowerCase());
export const findDemoVideo = (id: string) => DEMO_VIDEOS.find((v) => v.id === id);