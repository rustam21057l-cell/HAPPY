-- ============ PROFILES ============
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_.]{3,24}$'),
  display_name text NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 40),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 160),
  avatar_hue smallint NOT NULL DEFAULT 90 CHECK (avatar_hue BETWEEN 0 AND 360),
  is_private boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO anon, authenticated;
GRANT UPDATE (username, display_name, bio, avatar_hue, is_private) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profiles are viewable by everyone" ON public.profiles FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- ============ BLOCKS ============
CREATE TABLE public.blocks (
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX blocks_blocked_id_idx ON public.blocks (blocked_id);
GRANT SELECT, INSERT, DELETE ON public.blocks TO authenticated;
GRANT ALL ON public.blocks TO service_role;
ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users see own blocks" ON public.blocks FOR SELECT TO authenticated USING (blocker_id = auth.uid());
CREATE POLICY "Users create own blocks" ON public.blocks FOR INSERT TO authenticated WITH CHECK (blocker_id = auth.uid());
CREATE POLICY "Users remove own blocks" ON public.blocks FOR DELETE TO authenticated USING (blocker_id = auth.uid());

-- ============ FOLLOWS ============
CREATE TABLE public.follows (
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'accepted' CHECK (status IN ('pending', 'accepted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);
CREATE INDEX follows_following_id_idx ON public.follows (following_id);
GRANT SELECT ON public.follows TO anon, authenticated;
GRANT INSERT (follower_id, following_id), UPDATE (status), DELETE ON public.follows TO authenticated;
GRANT ALL ON public.follows TO service_role;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;

-- Visibility helper: can the current viewer see this creator's content?
CREATE OR REPLACE FUNCTION public.can_view_profile(_owner uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(
    _owner = auth.uid()
    OR (
      NOT EXISTS (SELECT 1 FROM public.blocks b WHERE b.blocker_id = _owner AND b.blocked_id = auth.uid())
      AND (
        NOT COALESCE((SELECT p.is_private FROM public.profiles p WHERE p.id = _owner), true)
        OR EXISTS (
          SELECT 1 FROM public.follows f
          WHERE f.follower_id = auth.uid() AND f.following_id = _owner AND f.status = 'accepted'
        )
      )
    ), false)
$$;

CREATE OR REPLACE FUNCTION public.is_blocked_by(_owner uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.blocks b WHERE b.blocker_id = _owner AND b.blocked_id = auth.uid())
$$;

CREATE POLICY "Follows visible when accepted or involved" ON public.follows FOR SELECT TO anon, authenticated
  USING (status = 'accepted' OR follower_id = auth.uid() OR following_id = auth.uid());
CREATE POLICY "Users follow as themselves" ON public.follows FOR INSERT TO authenticated
  WITH CHECK (follower_id = auth.uid() AND NOT public.is_blocked_by(following_id));
CREATE POLICY "Owners approve follow requests" ON public.follows FOR UPDATE TO authenticated
  USING (following_id = auth.uid()) WITH CHECK (following_id = auth.uid() AND status = 'accepted');
CREATE POLICY "Either side can remove a follow" ON public.follows FOR DELETE TO authenticated
  USING (follower_id = auth.uid() OR following_id = auth.uid());

-- ============ VIDEOS ============
CREATE TABLE public.videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  caption text NOT NULL CHECK (char_length(caption) BETWEEN 1 AND 300),
  hashtags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(hashtags) <= 8),
  audio_label text NOT NULL DEFAULT 'Original sound' CHECK (char_length(audio_label) <= 80),
  like_count integer NOT NULL DEFAULT 0,
  comment_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX videos_user_id_idx ON public.videos (user_id);
CREATE INDEX videos_created_at_idx ON public.videos (created_at DESC);
CREATE INDEX videos_hashtags_idx ON public.videos USING gin (hashtags);
GRANT SELECT ON public.videos TO anon, authenticated;
GRANT INSERT (user_id, storage_path, caption, hashtags, audio_label), UPDATE (caption, hashtags), DELETE ON public.videos TO authenticated;
GRANT ALL ON public.videos TO service_role;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Videos visible to allowed viewers" ON public.videos FOR SELECT TO anon, authenticated
  USING (public.can_view_profile(user_id));
CREATE POLICY "Users post own videos" ON public.videos FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND storage_path LIKE auth.uid()::text || '/%');
CREATE POLICY "Users edit own videos" ON public.videos FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users delete own videos" ON public.videos FOR DELETE TO authenticated USING (user_id = auth.uid());

-- ============ LIKES ============
CREATE TABLE public.likes (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, video_id)
);
CREATE INDEX likes_video_id_idx ON public.likes (video_id);
GRANT SELECT ON public.likes TO anon, authenticated;
GRANT INSERT (user_id, video_id), DELETE ON public.likes TO authenticated;
GRANT ALL ON public.likes TO service_role;
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Likes visible with the video" ON public.likes FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.videos v WHERE v.id = video_id));
CREATE POLICY "Users like as themselves" ON public.likes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.videos v WHERE v.id = video_id));
CREATE POLICY "Users remove own likes" ON public.likes FOR DELETE TO authenticated USING (user_id = auth.uid());

-- ============ COMMENTS ============
CREATE TABLE public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_video_id_idx ON public.comments (video_id, created_at);
CREATE INDEX comments_user_id_idx ON public.comments (user_id);
GRANT SELECT ON public.comments TO anon, authenticated;
GRANT INSERT (video_id, user_id, body), DELETE ON public.comments TO authenticated;
GRANT ALL ON public.comments TO service_role;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Comments visible with the video" ON public.comments FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.videos v WHERE v.id = video_id));
CREATE POLICY "Users comment as themselves" ON public.comments FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.videos v WHERE v.id = video_id));
CREATE POLICY "Authors and video owners delete comments" ON public.comments FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.videos v WHERE v.id = video_id AND v.user_id = auth.uid()));

-- ============ BOOKMARKS ============
CREATE TABLE public.bookmarks (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, video_id)
);
CREATE INDEX bookmarks_video_id_idx ON public.bookmarks (video_id);
GRANT SELECT, INSERT, DELETE ON public.bookmarks TO authenticated;
GRANT ALL ON public.bookmarks TO service_role;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users see own bookmarks" ON public.bookmarks FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users add own bookmarks" ON public.bookmarks FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.videos v WHERE v.id = video_id));
CREATE POLICY "Users remove own bookmarks" ON public.bookmarks FOR DELETE TO authenticated USING (user_id = auth.uid());

-- ============ REPORTS ============
CREATE TABLE public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('video', 'comment', 'user')),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (reason IN ('spam', 'harassment', 'nudity', 'violence', 'self_harm', 'minor_safety', 'private_info', 'other')),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reports_reporter_id_idx ON public.reports (reporter_id);
CREATE INDEX reports_target_idx ON public.reports (target_type, target_id);
GRANT SELECT, INSERT (reporter_id, target_type, target_id, reason, details) ON public.reports TO authenticated;
GRANT ALL ON public.reports TO service_role;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users see own reports" ON public.reports FOR SELECT TO authenticated USING (reporter_id = auth.uid());
CREATE POLICY "Users file own reports" ON public.reports FOR INSERT TO authenticated WITH CHECK (reporter_id = auth.uid());

-- ============ NOTIFICATIONS ============
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('like', 'comment', 'follow', 'follow_request')),
  video_id uuid REFERENCES public.videos(id) ON DELETE CASCADE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_id_idx ON public.notifications (user_id, created_at DESC);
CREATE INDEX notifications_actor_id_idx ON public.notifications (actor_id);
CREATE INDEX notifications_video_id_idx ON public.notifications (video_id);
GRANT SELECT, UPDATE (read_at), DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users see own notifications" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users mark own notifications" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users clear own notifications" ON public.notifications FOR DELETE TO authenticated USING (user_id = auth.uid());

-- ============ TRIGGERS ============
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  base text;
  candidate text;
  n int := 0;
BEGIN
  base := lower(regexp_replace(COALESCE(NEW.raw_user_meta_data->>'username', ''), '[^a-zA-Z0-9_.]', '', 'g'));
  base := left(base, 18);
  IF char_length(base) < 3 THEN
    base := 'sunny_' || substr(md5(NEW.id::text), 1, 6);
  END IF;
  candidate := base;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = candidate) AND n < 8 LOOP
    n := n + 1;
    candidate := base || '_' || substr(md5(random()::text), 1, 4);
  END LOOP;
  INSERT INTO public.profiles (id, username, display_name, avatar_hue)
  VALUES (NEW.id, candidate, candidate, 20 + floor(random() * 200)::int);
  RETURN NEW;
END;
$$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.set_follow_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  NEW.status := CASE WHEN (SELECT is_private FROM public.profiles WHERE id = NEW.following_id) THEN 'pending' ELSE 'accepted' END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER follows_set_status BEFORE INSERT ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.set_follow_status();

CREATE OR REPLACE FUNCTION public.on_follow_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, actor_id, type)
  VALUES (NEW.following_id, NEW.follower_id, CASE WHEN NEW.status = 'pending' THEN 'follow_request' ELSE 'follow' END);
  RETURN NEW;
END;
$$;
CREATE TRIGGER follows_notify AFTER INSERT ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.on_follow_created();

CREATE OR REPLACE FUNCTION public.on_like_changed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE owner uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.videos SET like_count = like_count + 1 WHERE id = NEW.video_id RETURNING user_id INTO owner;
    IF owner IS NOT NULL AND owner <> NEW.user_id THEN
      INSERT INTO public.notifications (user_id, actor_id, type, video_id) VALUES (owner, NEW.user_id, 'like', NEW.video_id);
    END IF;
    RETURN NEW;
  ELSE
    UPDATE public.videos SET like_count = GREATEST(like_count - 1, 0) WHERE id = OLD.video_id;
    RETURN OLD;
  END IF;
END;
$$;
CREATE TRIGGER likes_changed AFTER INSERT OR DELETE ON public.likes
  FOR EACH ROW EXECUTE FUNCTION public.on_like_changed();

CREATE OR REPLACE FUNCTION public.on_comment_changed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE owner uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.videos SET comment_count = comment_count + 1 WHERE id = NEW.video_id RETURNING user_id INTO owner;
    IF owner IS NOT NULL AND owner <> NEW.user_id THEN
      INSERT INTO public.notifications (user_id, actor_id, type, video_id) VALUES (owner, NEW.user_id, 'comment', NEW.video_id);
    END IF;
    RETURN NEW;
  ELSE
    UPDATE public.videos SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = OLD.video_id;
    RETURN OLD;
  END IF;
END;
$$;
CREATE TRIGGER comments_changed AFTER INSERT OR DELETE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.on_comment_changed();

CREATE OR REPLACE FUNCTION public.on_block_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  DELETE FROM public.follows
  WHERE (follower_id = NEW.blocker_id AND following_id = NEW.blocked_id)
     OR (follower_id = NEW.blocked_id AND following_id = NEW.blocker_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER blocks_created AFTER INSERT ON public.blocks
  FOR EACH ROW EXECUTE FUNCTION public.on_block_created();

REVOKE EXECUTE ON FUNCTION public.handle_new_user(), public.set_follow_status(), public.on_follow_created(),
  public.on_like_changed(), public.on_comment_changed(), public.on_block_created() FROM PUBLIC, anon, authenticated;

-- ============ STORAGE (private "videos" bucket) ============
CREATE POLICY "Upload videos into own folder" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'videos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Play videos the viewer may see" ON storage.objects FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'videos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR EXISTS (SELECT 1 FROM public.videos v WHERE v.storage_path = objects.name)
    )
  );
CREATE POLICY "Delete own video files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'videos' AND (storage.foldername(name))[1] = auth.uid()::text);