import { useEffect, useRef, useState } from "react";
import { ArrowRight, ExternalLink, ImageOff, Pause, Play } from "lucide-react";
import { ChatModelIcon } from "#/components/chat/ChatModelIcon";
import { useI18n } from "#/lib/i18n";
import { modelDetailsHref } from "#/lib/model-discovery-views";
import {
  imageExamples,
  videoExamples,
  speechExamples,
  type DiscoveryMedia,
} from "#/lib/discovery-media";

function MediaIdentity({
  item,
  external = false,
}: {
  item: DiscoveryMedia;
  external?: boolean;
}) {
  const { locale } = useI18n();
  return (
    <a
      className="discovery-media-identity"
      href={
        external
          ? `https://openrouter.ai/${item.id}`
          : modelDetailsHref(item.id, locale)
      }
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
    >
      <ChatModelIcon model={{ id: item.id }} size={28} />
      <span>
        <strong title={item.name}>{item.name}</strong>
        <span>
          {item.id.split("/")[0]}
          {external ? " · OpenRouter" : ""}
        </span>
      </span>
      {external ? (
        <ExternalLink
          size={16}
          aria-label={
            locale.startsWith("zh")
              ? "在 OpenRouter 打开"
              : "Open on OpenRouter"
          }
        />
      ) : (
        <ArrowRight size={17} />
      )}
    </a>
  );
}

function PosterCard({ item }: { item: DiscoveryMedia }) {
  const { locale } = useI18n();
  const [failed, setFailed] = useState(false);
  return (
    <article className="discovery-media-card">
      <a
        className="discovery-media-poster"
        href={modelDetailsHref(item.id, locale)}
        aria-label={item.name}
      >
        {failed ? (
          <span className="discovery-media-fallback">
            <ImageOff size={24} />
            {locale.startsWith("zh")
              ? "示例图片暂不可用"
              : "Preview unavailable"}
          </span>
        ) : (
          <img
            src={item.src}
            alt={`${item.name} — OpenRouter ${locale.startsWith("zh") ? "公开示例" : "public example"}`}
            width={560}
            height={315}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
          />
        )}
      </a>
      <MediaIdentity item={item} />
    </article>
  );
}

function timeLabel(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export function SpeechCard({
  item,
  claimPlayback,
}: {
  item: DiscoveryMedia;
  claimPlayback: (audio: HTMLAudioElement) => void;
}) {
  const { locale } = useI18n();
  const zh = locale.startsWith("zh");
  const audioRef = useRef<HTMLAudioElement>(null);
  const mounted = useRef(true);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  useEffect(() => {
    mounted.current = true;
    const audio = audioRef.current;
    if (audio && Number.isFinite(audio.duration)) setDuration(audio.duration);
    return () => {
      mounted.current = false;
      audio?.pause();
    };
  }, []);
  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    claimPlayback(audio);
    setLoading(true);
    setError(false);
    try {
      if (audio.error) audio.load();
      await audio.play();
    } catch (reason) {
      if (
        mounted.current &&
        !(reason instanceof DOMException && reason.name === "AbortError")
      )
        setError(true);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }
  return (
    <article className="discovery-media-card discovery-speech-card">
      <audio
        ref={audioRef}
        src={item.src}
        preload="metadata"
        aria-label={`${item.name} ${zh ? "语音示例" : "voice sample"}`}
        onLoadedMetadata={(e) => {
          const value = e.currentTarget.duration;
          if (Number.isFinite(value)) setDuration(value);
        }}
        onTimeUpdate={(e) => {
          setPosition(e.currentTarget.currentTime);
          if (Number.isFinite(e.currentTarget.duration))
            setDuration(e.currentTarget.duration);
        }}
        onDurationChange={(e) => {
          if (Number.isFinite(e.currentTarget.duration))
            setDuration(e.currentTarget.duration);
        }}
        onPlay={(e) => {
          setPlaying(true);
          if (Number.isFinite(e.currentTarget.duration))
            setDuration(e.currentTarget.duration);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setError(true);
          setLoading(false);
          setPlaying(false);
        }}
      />
      <div className="discovery-audio-player">
        <button
          type="button"
          data-slot="discovery-audio-toggle"
          className="discovery-audio-toggle"
          onClick={togglePlayback}
          disabled={loading}
          aria-label={`${playing ? (zh ? "暂停" : "Pause") : zh ? "播放" : "Play"} ${item.name}`}
          aria-busy={loading}
        >
          {playing ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
        </button>
        <div className="discovery-audio-track">
          <div className="discovery-audio-bars" aria-hidden="true">
            {Array.from({ length: 28 }, (_, i) => (
              <i
                key={i}
                className={
                  duration > 0 && i / 28 < position / duration ? "played" : ""
                }
              />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(position, duration || 1)}
            disabled={!duration || error}
            aria-label={`${zh ? "播放进度" : "Seek"} ${item.name}`}
            aria-valuetext={`${timeLabel(position)} / ${timeLabel(duration)}`}
            onChange={(e) => {
              if (audioRef.current) {
                audioRef.current.currentTime = Number(e.target.value);
                setPosition(Number(e.target.value));
              }
            }}
          />
        </div>
        <span className="discovery-audio-time">
          {duration
            ? timeLabel(playing || position > 0 ? position : duration)
            : "—"}
        </span>
      </div>
      {error && (
        <p className="discovery-audio-error" role="status">
          {zh
            ? "示例加载失败，点击播放重试。"
            : "Sample unavailable. Press play to retry."}
        </p>
      )}
      <MediaIdentity item={item} external />
      <p className="discovery-voice" title={item.voice}>
        {zh ? "音色" : "Voice"}: {item.voice}
      </p>
    </article>
  );
}

export function DiscoverMediaSections() {
  const { locale } = useI18n();
  const zh = locale.startsWith("zh");
  const activeAudio = useRef<HTMLAudioElement | null>(null);
  function claimPlayback(audio: HTMLAudioElement) {
    if (activeAudio.current !== audio) activeAudio.current?.pause();
    activeAudio.current = audio;
  }
  return (
    <>
      {[
        {
          id: "image",
          title: zh ? "图片模型" : "Image models",
          description: zh
            ? "探索主流模型的图片生成与编辑示例。"
            : "Generate and edit images across the leading model providers.",
          link: `/collections/image-models?locale=${locale}`,
          action: zh ? "查看所有图片模型" : "View all image models",
          items: imageExamples,
        },
        {
          id: "video",
          title: zh ? "视频模型" : "Video models",
          description: zh
            ? "探索从文本和图片生成视频的模型，以下展示示例静帧。"
            : "Generate videos from text and image prompts. Example stills shown below.",
          link: `/collections/video-models?locale=${locale}`,
          action: zh ? "查看所有视频模型" : "View all video models",
          items: videoExamples,
        },
        {
          id: "speech",
          title: zh ? "语音模型" : "Speech models",
          description: zh
            ? "试听主流语音模型的公开样本。"
            : "Hear voice samples from the leading speech models.",
          link: "https://openrouter.ai/models?fmt=cards&output_modalities=speech&order=most-popular",
          action: zh
            ? "在 OpenRouter 查看所有语音模型"
            : "View all speech models on OpenRouter",
          items: speechExamples,
        },
      ].map((section) => (
        <section
          key={section.id}
          className="discover-section discovery-media-section"
          aria-labelledby={`discover-${section.id}`}
        >
          <div className="discovery-media-heading">
            <div>
              <h2 id={`discover-${section.id}`}>{section.title}</h2>
              <p>{section.description}</p>
            </div>
            <a
              href={section.link}
              target={section.id === "speech" ? "_blank" : undefined}
              rel={section.id === "speech" ? "noreferrer" : undefined}
            >
              {section.action}
            </a>
          </div>
          <div className="discovery-media-viewport">
            <div
              className="discovery-media-row"
              role="group"
              aria-label={section.title}
              tabIndex={0}
            >
              {section.items.map((item) =>
                section.id === "speech" ? (
                  <SpeechCard
                    key={item.id}
                    item={item}
                    claimPlayback={claimPlayback}
                  />
                ) : (
                  <PosterCard key={item.id} item={item} />
                ),
              )}
            </div>
          </div>
        </section>
      ))}
      <p className="discovery-media-source">
        {zh
          ? "示例素材来自 OpenRouter，并非 WheelRouter 生成结果，也不代表当前账户可调用这些模型。"
          : "Public examples from OpenRouter, not generated by WheelRouter. Samples do not imply model availability for your account."}
      </p>
    </>
  );
}
