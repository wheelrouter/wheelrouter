import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  Copy,
  Eye,
  EyeOff,
  Lightbulb,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useI18n } from "#/lib/i18n";
import modelTabsStyles from "./model-tabs.css?url";

export type ModelTab = {
  id: string;
  name: string;
  unavailable?: boolean;
  iconUrl?: string;
  color?: string;
  reasoningEnabled?: boolean;
  reasoningSupported?: boolean;
  hidden?: boolean;
};
export type ModelTabsProps = {
  models: ModelTab[];
  modelPickerOpen?: boolean;
  onAdd: () => void;
  onRemove: (modelId: string) => void;
  onDuplicate?: (instanceId: string) => void;
  onOpenParameters?: (modelId: string) => void;
  onColorChange?: (modelId: string, color: string | undefined) => void;
  onToggleReasoning?: (modelId: string) => void;
  onToggleVisibility?: (modelId: string) => void;
  allowRemoveLast?: boolean;
  disabled?: boolean;
};
const copy = {
  en: {
    add: "Add Model",
    remove: "Remove",
    actions: "Model actions",
    color: "Model color",
    reasoningOn: "Enable reasoning",
    reasoningOff: "Disable reasoning",
    reasoningDefault: "Reasoning: provider default (click to enable)",
    hide: "Hide model responses",
    show: "Show model responses",
    duplicate: "Duplicate model",
    duplicateLimit: "Maximum of four models",
    params: "Parameters",
    unavailable: "Unavailable",
    noColor: "No color",
    removeLast: "Select another model before removing the last model",
    colors: ["Purple", "Blue", "Green", "Amber", "Pink", "Red"],
  },
  "zh-CN": {
    add: "添加模型",
    remove: "移除",
    actions: "模型操作",
    color: "模型颜色",
    reasoningOn: "启用推理",
    reasoningOff: "关闭推理",
    reasoningDefault: "推理：服务商默认设置（点击启用）",
    hide: "隐藏模型回复",
    show: "显示模型回复",
    duplicate: "复制模型",
    duplicateLimit: "最多选择四个模型",
    params: "参数",
    unavailable: "暂不可用",
    noColor: "无颜色",
    removeLast: "请先选择其他模型，再移除最后一个模型",
    colors: ["紫色", "蓝色", "绿色", "琥珀色", "粉色", "红色"],
  },
} as const;
const colors = [
  "#8b5cf6",
  "#3b82f6",
  "#10b981",
  "#eab308",
  "#ec4899",
  "#ef4444",
];

export function ModelTabs({
  models,
  modelPickerOpen = false,
  onAdd,
  onRemove,
  onDuplicate,
  onOpenParameters,
  onColorChange,
  onToggleReasoning,
  onToggleVisibility,
  allowRemoveLast = false,
  disabled = false,
}: ModelTabsProps) {
  const { locale } = useI18n();
  const c = copy[locale];
  const [openId, setOpenId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const popover = useRef<HTMLDivElement>(null);
  const pinnedOpen = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openModel = models.find((model) => model.id === openId);
  const reasoningAvailable =
    Boolean(onToggleReasoning) && openModel?.reasoningSupported !== false;
  const reasoningLabel =
    openModel?.reasoningEnabled === undefined
      ? c.reasoningDefault
      : openModel.reasoningEnabled
        ? c.reasoningOff
        : c.reasoningOn;
  function cancelClose() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }
  function close(restoreFocus = false) {
    cancelClose();
    pinnedOpen.current = false;
    if (restoreFocus && openId) triggers.current.get(openId)?.focus();
    setOpenId(null);
    setPaletteOpen(false);
  }
  function open(id: string, pin = false) {
    cancelClose();
    if (id !== openId) pinnedOpen.current = pin;
    else if (pin) pinnedOpen.current = true;
    if (id === openId) return;
    setOpenId(id);
    setPaletteOpen(false);
  }
  function scheduleClose() {
    cancelClose();
    if (pinnedOpen.current) return;
    closeTimer.current = setTimeout(() => {
      if (!popover.current?.contains(document.activeElement)) close();
    }, 180);
  }
  useEffect(() => () => cancelClose(), []);
  useEffect(() => {
    if (openId && !models.some((model) => model.id === openId)) close();
  }, [models, openId]);
  useLayoutEffect(() => {
    if (!openId) return;
    const update = () => {
      const rect = triggers.current
        .get(openId)
        ?.closest(".chat-model-chip")
        ?.getBoundingClientRect();
      if (rect)
        setPosition({
          left: Math.max(
            8,
            Math.min(rect.right - 172, window.innerWidth - 180),
          ),
          top: Math.min(rect.bottom + 6, window.innerHeight - 98),
        });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [openId]);
  useEffect(() => {
    if (!openId) return;
    const onOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (
        !popover.current?.contains(event.target) &&
        !triggers.current
          .get(openId)
          ?.closest(".chat-model-chip")
          ?.contains(event.target)
      )
        close();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [openId]);
  const unavailableTitle = (label: string, available: boolean) =>
    available ? label : `${label} — ${c.unavailable}`;
  return (
    <>
      <link
        rel="stylesheet"
        href={modelTabsStyles}
        precedence="chat-model-tabs"
      />
      <button
        aria-controls="chat-model-picker"
        aria-expanded={modelPickerOpen}
        aria-haspopup="dialog"
        aria-label={c.add}
        className="chat-add-model chat-model-add-button"
        data-slot="chat-model-action"
        data-chat-add-model-tab="true"
        onClick={onAdd}
        type="button"
        disabled={disabled}
      >
        {models.length ? <Plus size={17} /> : c.add}
        <kbd>⌘</kbd>
        <kbd>J</kbd>
      </button>
      <div className="chat-selected-models" data-chat-selected-models="true">
        {models.map((model) => (
          <span
            key={model.id}
            className="chat-model-tab chat-model-chip"
            data-hidden={model.hidden || undefined}
            data-has-color={Boolean(model.color)}
            style={
              model.color
                ? ({ "--chat-model-color": model.color } as CSSProperties)
                : undefined
            }
            onMouseEnter={() => open(model.id)}
            onMouseLeave={scheduleClose}
          >
            <button
              type="button"
              className="chat-model-chip-trigger"
              data-slot="chat-model-action"
              ref={(element) => {
                if (element) triggers.current.set(model.id, element);
                else triggers.current.delete(model.id);
              }}
              aria-label={`${c.actions}: ${model.name}`}
              aria-expanded={openId === model.id}
              aria-controls={
                openId === model.id ? "chat-model-quick-actions" : undefined
              }
              title={model.id}
              onClick={() =>
                openId === model.id && pinnedOpen.current
                  ? close()
                  : open(model.id, true)
              }
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  open(model.id, true);
                  requestAnimationFrame(() =>
                    popover.current
                      ?.querySelector<HTMLButtonElement>(
                        "button:not(:disabled)",
                      )
                      ?.focus(),
                  );
                }
              }}
            >
              <span className="chat-model-chip-logo">
                <span>{model.name.slice(0, 1).toUpperCase()}</span>
                {model.iconUrl && (
                  <img
                    src={model.iconUrl}
                    alt=""
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                )}
              </span>
              <span className="chat-model-chip-name">{model.name}</span>
              {model.unavailable && (
                <span
                  className="chat-model-chip-unavailable"
                  title={c.unavailable}
                />
              )}
            </button>
            <button
              type="button"
              className="chat-model-chip-remove"
              data-slot="chat-model-action"
              aria-label={`${c.remove} ${model.name}`}
              title={
                !allowRemoveLast && models.length === 1
                  ? c.removeLast
                  : `${c.remove} ${model.name}`
              }
              disabled={disabled || (!allowRemoveLast && models.length === 1)}
              onClick={() => {
                close();
                onRemove(model.id);
              }}
            >
              <X size={15} />
            </button>
          </span>
        ))}
      </div>
      {openModel &&
        createPortal(
          <div
            ref={popover}
            id="chat-model-quick-actions"
            className="chat-model-quick-popover"
            style={position}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
          >
            <div
              className="chat-model-quick-toolbar"
              role="toolbar"
              aria-label={`${c.actions}: ${openModel.name}`}
            >
              <button
                type="button"
                data-slot="chat-model-action"
                aria-label={unavailableTitle(c.color, Boolean(onColorChange))}
                title={unavailableTitle(c.color, Boolean(onColorChange))}
                aria-expanded={paletteOpen}
                disabled={!onColorChange || disabled}
                onClick={() => setPaletteOpen((current) => !current)}
              >
                <span
                  className="chat-model-color-dot"
                  data-empty={!openModel.color}
                  style={{ background: openModel.color }}
                />
              </button>
              <button
                type="button"
                data-slot="chat-model-action"
                className="chat-model-reasoning"
                data-enabled={Boolean(openModel.reasoningEnabled)}
                aria-pressed={openModel.reasoningEnabled}
                aria-label={unavailableTitle(
                  reasoningLabel,
                  reasoningAvailable,
                )}
                title={unavailableTitle(reasoningLabel, reasoningAvailable)}
                disabled={!reasoningAvailable || disabled}
                onClick={() => onToggleReasoning?.(openModel.id)}
              >
                <Lightbulb size={17} />
              </button>
              <button
                type="button"
                data-slot="chat-model-action"
                aria-pressed={Boolean(openModel.hidden)}
                aria-label={unavailableTitle(
                  openModel.hidden ? c.show : c.hide,
                  Boolean(onToggleVisibility),
                )}
                title={unavailableTitle(
                  openModel.hidden ? c.show : c.hide,
                  Boolean(onToggleVisibility),
                )}
                disabled={!onToggleVisibility || disabled}
                onClick={() => onToggleVisibility?.(openModel.id)}
              >
                {openModel.hidden ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
              <button
                type="button"
                data-slot="chat-model-action"
                aria-label={c.duplicate}
                title={models.length >= 4 ? c.duplicateLimit : unavailableTitle(c.duplicate, Boolean(onDuplicate))}
                disabled={!onDuplicate || disabled || models.length >= 4}
                onClick={() => { onDuplicate?.(openModel.id); close(); }}
              >
                <Copy size={17} />
              </button>
              <button
                type="button"
                data-slot="chat-model-action"
                aria-label={unavailableTitle(
                  c.params,
                  Boolean(onOpenParameters),
                )}
                title={unavailableTitle(c.params, Boolean(onOpenParameters))}
                disabled={!onOpenParameters || disabled}
                onClick={() => {
                  onOpenParameters?.(openModel.id);
                  close();
                }}
              >
                <SlidersHorizontal size={17} />
              </button>
            </div>
            {paletteOpen && onColorChange && (
              <div
                className="chat-model-colors"
                role="group"
                aria-label={c.color}
              >
                <button
                  type="button"
                  data-slot="chat-model-action"
                  aria-label={c.noColor}
                  title={c.noColor}
                  onClick={() => {
                    onColorChange(openModel.id, undefined);
                    setPaletteOpen(false);
                  }}
                >
                  <span className="chat-model-color-dot" data-empty="true" />
                </button>
                {colors.map((color, index) => (
                  <button
                    key={color}
                    type="button"
                    data-slot="chat-model-action"
                    aria-label={c.colors[index]}
                    title={c.colors[index]}
                    onClick={() => {
                      onColorChange(openModel.id, color);
                      setPaletteOpen(false);
                    }}
                  >
                    <span
                      className="chat-model-color-dot"
                      style={{ background: color }}
                    />
                  </button>
                ))}
              </div>
            )}

          </div>,
          document.body,
        )}
    </>
  );
}
