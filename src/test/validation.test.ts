import { describe, expect, it } from "vitest";

import {
  containsContactDetails,
  parseHashtags,
  profileSchema,
  publishSchema,
  signUpSchema,
  validateVideoFile,
} from "@/lib/validation";

describe("publishing rules", () => {
  it("cleans hashtags into unique lowercase tags", () => {
    expect(parseHashtags("#Sunny, good_vibes  #sunny")).toEqual(["sunny", "good_vibes"]);
  });

  it("requires a caption", () => {
    expect(publishSchema.safeParse({ caption: "   ", hashtags: [] }).success).toBe(false);
    expect(publishSchema.safeParse({ caption: "Hello", hashtags: ["sun"] }).success).toBe(true);
  });

  it("rejects more than 8 hashtags and malformed ones", () => {
    const nine = Array.from({ length: 9 }, (_, i) => `tag${i}`);
    expect(publishSchema.safeParse({ caption: "Hi", hashtags: nine }).success).toBe(false);
    expect(publishSchema.safeParse({ caption: "Hi", hashtags: ["no-dash"] }).success).toBe(false);
  });

  it("only accepts MP4, WebM or MOV up to 100 MB", () => {
    expect(validateVideoFile({ type: "video/mp4", size: 1024 })).toBeNull();
    expect(validateVideoFile({ type: "image/png", size: 1024 })).not.toBeNull();
    expect(validateVideoFile({ type: "video/mp4", size: 99 * 1024 * 1024 })).toBeNull();
    expect(validateVideoFile({ type: "video/mp4", size: 101 * 1024 * 1024 })).not.toBeNull();
  });
});

describe("safety rules", () => {
  it("keeps private contact details out of bios", () => {
    expect(containsContactDetails("mail me at sam@example.com")).toBe(true);
    expect(containsContactDetails("call +1 (555) 123-4567")).toBe(true);
    expect(containsContactDetails("sunsets and skate parks since 2019")).toBe(false);
    expect(
      profileSchema.safeParse({ username: "sam", displayName: "Sam", bio: "sam@example.com" })
        .success,
    ).toBe(false);
  });

  it("requires confirming age 13+ to sign up", () => {
    const base = { email: "a@b.co", password: "longenough", username: "sunny_sam" };
    expect(signUpSchema.safeParse({ ...base, ageConfirmed: false }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...base, ageConfirmed: true }).success).toBe(true);
  });
});