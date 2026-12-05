import { useMemo, useRef, useState } from "react";
import {
  Home, Compass, PlusSquare, MessageCircle, UserRound, Search, Bell,
  Heart, MessageSquare, Share2, Bookmark, Volume2, VolumeX, MoreHorizontal,
  Play, X, Upload, Sun, ChevronDown, Hash, Music2, Settings, Check
} from "lucide-react";

type Video = {
  id: number; creator: string; handle: string; caption: string; tags: string[];
  image: string; likes: number; comments: number; sound: string; following?: boolean;
};

const starterVideos: Video[] = [
  { id: 1, creator: "Mila", handle: "@mila.sun", caption: "маленькие моменты делают день ☀️", tags: ["день", "вайб"], image: "https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=1000&q=85", likes: 24800, comments: 318, sound: "original sound · mila" },
  { id: 2, creator: "Artem", handle: "@artem.jpg", caption: "POV: наконец-то выходные", tags: ["weekend", "life"], image: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1000&q=85", likes: 12600, comments: 204, sound: "sunset lover · slowed" },
  { id: 3, creator: "Sofi", handle: "@sofi.vibes", caption: "лови немного солнечного настроения", tags: ["happy", "sunshine"], image: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1000&q=85", likes: 8700, comments: 96, sound: "golden hour · edit" },
];

const navItems = [
  { id: "home", label: "Главная", icon: Home },
  { id: "explore", label: "Интересное", icon: Compass },
  { id: "inbox", label: "Сообщения", icon: MessageCircle },
  { id: "profile", label: "Профиль", icon: UserRound },
];

export default function Index() {
  const [videos, setVideos] = useState(starterVideos);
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
  const fileRef = useRef<HTMLInputElement>(null);

  const visibleVideos = useMemo(() => videos.filter(v =>
    !query || [v.creator, v.handle, v.caption, ...v.tags].join(" ").toLowerCase().includes(query.toLowerCase())
  ), [videos, query]);

  const toast = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2200);
  };

  const toggleLike = (id: number) => {
    const wasLiked = liked.includes(id);
    setLiked(current => wasLiked ? current.filter(x => x !== id) : [...current, id]);
    setVideos(current => current.map(v => v.id === id ? { ...v, likes: v.likes + (wasLiked ? -1 : 1) } : v));
  };

  const chooseFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("video/")) { toast("Выбери видеофайл"); return; }
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file));
  };

  const publishDemo = () => {
    if (!preview) { toast("Сначала выбери видео"); return; }
    setVideos(current => [{ id: Date.now(), creator: "Ты", handle: "@you", caption: caption || "Моё новое видео ☀️", tags: ["new"], image: "", likes: 0, comments: 0, sound: "original sound · you" }, ...current]);
    setUploadOpen(false); setCaption(""); setPreview("");
    toast("Видео добавлено в локальную ленту");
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
          <button onClick={() => toast("Настройки появятся после подключения аккаунта")} className="mt-5 flex items-center gap-3 px-3 py-2 text-sm text-white/45"><Settings size={18}/>Настройки</button>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-white/8 bg-[#101114]/90 px-4 backdrop-blur-xl sm:px-7">
            <div className="flex items-center gap-2 lg:hidden"><Sun className="text-[#FFD83D]" fill="currentColor"/><span className="font-display text-2xl font-black">HAPPY<span className="text-[#FFD83D]">.</span></span></div>
            <div className="hidden items-center gap-2 text-sm text-white/45 lg:flex"><span className="h-2 w-2 rounded-full bg-[#FFD83D]"/>Твоя лента сегодня</div>
            <label className="flex h-10 w-full max-w-[360px] items-center gap-2 rounded-full border border-white/10 bg-white/[0.045] px-4 text-white/45 focus-within:border-[#FFD83D]/60">
              <Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск видео, людей и тегов" className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/35"/>
            </label>
            <button onClick={() => toast("Уведомлений пока нет")} className="ml-3 rounded-full p-2.5 text-white/65 hover:bg-white/8"><Bell size={20}/></button>
          </header>

          {page === "home" && <div className="mx-auto max-w-[760px] px-3 pb-24 pt-5 sm:px-7">
            <div className="mb-5 flex items-center justify-center gap-8 border-b border-white/8">
              <button onClick={() => setTab("for-you")} className={`relative pb-4 text-sm font-bold ${tab === "for-you" ? "text-white" : "text-white/40"}`}>Для тебя{tab === "for-you" && <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-[#FFD83D]"/>}</button>
              <button onClick={() => setTab("following")} className={`relative pb-4 text-sm font-bold ${tab === "following" ? "text-white" : "text-white/40"}`}>Подписки{tab === "following" && <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-[#FFD83D]"/>}</button>
            </div>
            <div className="mb-5 flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
              {["Тренды", "Юмор", "Музыка", "Игры", "Путешествия", "Животные"].map((tag, i) => <button key={tag} onClick={() => setQuery(tag === "Тренды" ? "" : tag)} className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white/65 hover:border-[#FFD83D]/50 hover:text-[#FFD83D]">{i === 0 ? "✦ " : "# "}{tag}</button>)}
            </div>
            {visibleVideos.length === 0 && <div className="rounded-3xl border border-white/10 p-10 text-center text-white/50">Ничего не найдено. Попробуй другой запрос.</div>}
            <div className="space-y-6">
              {visibleVideos.map((video, index) => <article key={video.id} className="overflow-hidden rounded-[28px] border border-white/8 bg-[#191a1f]">
                <div className="flex items-center justify-between px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-[#FFE77A] to-[#E9A900] text-sm font-black text-[#29200a]">{video.creator.slice(0,1)}</div>
                    <div><p className="text-sm font-bold">{video.creator}</p><p className="text-xs text-white/40">{video.handle} · {index + 1} ч. назад</p></div>
                  </div>
                  <button onClick={() => toast("Дополнительные действия скоро появятся")} className="rounded-full p-2 text-white/45 hover:bg-white/8"><MoreHorizontal/></button>
                </div>
                <div className="relative aspect-[4/4.5] max-h-[620px] overflow-hidden bg-[#26272d]">
                  {video.image ? <img src={video.image} alt="" className="h-full w-full object-cover"/> : <div className="grid h-full place-items-center bg-gradient-to-br from-[#5a4811] to-[#171717]"><Play size={56} className="text-[#FFD83D]"/></div>}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/5"/>
                  <button onClick={() => setMuted(!muted)} className="absolute right-4 top-4 rounded-full bg-black/35 p-2.5 text-white backdrop-blur"><span className="sr-only">Звук</span>{muted ? <VolumeX size={18}/> : <Volume2 size={18}/>}</button>
                  <div className="absolute bottom-4 left-4 right-20 text-shadow-soft">
                    <p className="mb-2 text-sm font-semibold">{video.caption}</p>
                    <div className="flex flex-wrap gap-2">{video.tags.map(tag => <button key={tag} onClick={() => setQuery(tag)} className="text-xs font-bold text-[#FFE36A]">#{tag}</button>)}</div>
                    <p className="mt-3 flex items-center gap-2 text-xs text-white/75"><Music2 size={14}/>{video.sound}</p>
                  </div>
                  <div className="absolute bottom-5 right-4 flex flex-col items-center gap-5">
                    <button onClick={() => toggleLike(video.id)} className="flex flex-col items-center gap-1"><span className={`grid h-11 w-11 place-items-center rounded-full bg-black/35 backdrop-blur transition ${liked.includes(video.id) ? "text-[#FFD83D]" : "text-white"}`}><Heart size={25} fill={liked.includes(video.id) ? "currentColor" : "none"}/></span><span className="text-xs font-bold text-white">{video.likes.toLocaleString("ru-RU")}</span></button>
                    <button onClick={() => toast("Комментарии скоро появятся")} className="flex flex-col items-center gap-1 text-white"><span className="grid h-11 w-11 place-items-center rounded-full bg-black/35 backdrop-blur"><MessageSquare size={23}/></span><span className="text-xs font-bold">{video.comments}</span></button>
                    <button onClick={() => { navigator.clipboard?.writeText(window.location.href); toast("Ссылка скопирована"); }} className="grid h-11 w-11 place-items-center rounded-full bg-black/35 text-white backdrop-blur"><Share2 size={22}/></button>
                    <button onClick={() => setSaved(s => s.includes(video.id) ? s.filter(x => x !== video.id) : [...s, video.id])} className={`grid h-11 w-11 place-items-center rounded-full bg-black/35 backdrop-blur ${saved.includes(video.id) ? "text-[#FFD83D]" : "text-white"}`}><Bookmark size={21} fill={saved.includes(video.id) ? "currentColor" : "none"}/></button>
                  </div>
                </div>
              </article>)}
            </div>
            <button onClick={() => setUploadOpen(true)} className="fixed bottom-24 right-5 z-20 grid h-14 w-14 place-items-center rounded-2xl bg-[#FFD83D] text-[#171717] shadow-[0_8px_35px_#ffd83d44] lg:hidden"><PlusSquare size={25}/></button>
          </div>}

          {page !== "home" && <section className="mx-auto max-w-2xl px-6 py-16 text-center">
            <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-3xl bg-[#FFD83D]/12 text-[#FFD83D]"><Sun size={30}/></div>
            <h1 className="font-display text-3xl font-black">{page === "explore" ? "Интересное" : page === "inbox" ? "Сообщения" : "Твой профиль"}</h1>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-white/45">{page === "explore" ? "Здесь будут тренды, авторы и видео, которые стоит увидеть." : page === "inbox" ? "Личные сообщения появятся после подключения аккаунтов и базы данных." : "Твой профиль, публикации и подписчики будут здесь."}</p>
            <button onClick={() => setPage("home")} className="mt-7 rounded-full bg-[#FFD83D] px-6 py-3 text-sm font-extrabold text-[#171717]">Вернуться в ленту</button>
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
          <button onClick={()=>fileRef.current?.click()} className="flex min-h-44 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#FFD83D]/40 bg-[#FFD83D]/[.06] text-[#FFD83D]">
            {preview ? <video src={preview} controls className="max-h-64 max-w-full rounded-xl"/> : <><Upload size={30}/><span className="font-bold">Выбрать видео</span><span className="text-xs text-white/40">MP4, MOV и другие видеофайлы</span></>}
          </button>
          <input ref={fileRef} type="file" accept="video/*" className="hidden" onChange={e=>chooseFile(e.target.files?.[0])}/>
          <textarea value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Добавь подпись к видео..." className="mt-4 min-h-24 w-full resize-none rounded-2xl border border-white/10 bg-white/[.04] p-4 text-sm outline-none placeholder:text-white/30 focus:border-[#FFD83D]/50"/>
          <button onClick={publishDemo} className="mt-4 w-full rounded-2xl bg-[#FFD83D] py-3.5 font-extrabold text-[#171717]">Опубликовать</button>
          <p className="mt-3 text-center text-[11px] text-white/30">Пока публикация сохраняется только в этой сессии. Для общей ленты подключим хранилище.</p>
        </div>
      </div>}
      {notice && <div className="fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-white/10 bg-[#292a30] px-5 py-3 text-sm font-semibold shadow-xl">{notice}</div>}
    </div>
  );
}
