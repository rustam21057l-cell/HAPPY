export type Creator = {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  hue: number;
  isPrivate: boolean;
  /** Demo creators live only in the app's sample data, never in the database. */
  isDemo: boolean;
  demoFollowers?: number;
  demoFollowing?: number;
};

export type DemoScene = {
  /** Three oklch colours for the animated placeholder backdrop. */
  colors: [string, string, string];
  icon: "sun" | "coffee" | "music" | "bike" | "leaf" | "waves" | "camera" | "sparkles";
  title: string;
};

export type FeedVideo = {
  id: string;
  isDemo: boolean;
  creator: Creator;
  caption: string;
  hashtags: string[];
  audio: string;
  likeCount: number;
  commentCount: number;
  createdAt: string;
  storagePath?: string;
  scene?: DemoScene;
};

export type VideoComment = {
  id: string;
  author: Creator;
  body: string;
  createdAt: string;
};

export type FollowState = "none" | "pending" | "following";