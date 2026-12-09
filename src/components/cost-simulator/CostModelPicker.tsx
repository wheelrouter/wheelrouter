import { ChevronsUpDown } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { ModelPickerModal } from "#/components/chat/ModelPickerModal";
import type { ChatGatewayModel } from "#/lib/chat/use-chat-completion";
import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";
import { listCostComparisonModels } from "#/lib/cost-simulator";
const catalog = new Map(
  openRouterDiscoverySnapshot.models.map((model) => [model.id, model]),
);
const prices = new Map(
  listCostComparisonModels(openRouterDiscoverySnapshot.models).map((model) => [
    model.id,
    model,
  ]),
);
// This adapter is only for the shared picker display, never for runtime eligibility.
function pickerModel(id: string): ChatGatewayModel {
  const model = catalog.get(id),
    price = prices.get(id);
  return {
    id,
    name: model?.name ?? id,
    ownedBy: id.split("/")[0],
    provider: "openrouter",
    upstreamModel: id,
    categories: [],
    supportedParameters: [],
    capabilities: {
      contextWindow: model?.contextLength ?? 0,
      input:
        model?.architecture.inputModalities.filter(
          (value): value is "text" | "image" | "file" =>
            value === "text" || value === "image" || value === "file",
        ) ?? [],
      output:
        model?.architecture.outputModalities.filter(
          (value): value is "text" | "image" | "audio" | "embeddings" =>
            value === "text" ||
            value === "image" ||
            value === "audio" ||
            value === "embeddings",
        ) ?? [],
    },
    pricing: {
      inputPerMillionUsd: price ? price.input * 1e6 : Number.NaN,
      outputPerMillionUsd: price ? price.output * 1e6 : Number.NaN,
    },
  };
}
export function CostModelPicker({
  id,
  label,
  placeholder,
  modelIds,
  selected,
  onPick,
  disabled = false,
}: {
  id: string;
  label: string;
  placeholder: string;
  modelIds: string[];
  selected: string[];
  onPick: (id: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const models = useMemo(() => modelIds.map(pickerModel), [modelIds]);
  const metadata = useMemo(
    () =>
      Object.fromEntries(
        modelIds.map((id) => [id, { createdAt: catalog.get(id)?.created }]),
      ),
    [modelIds],
  );
  const visible = models.filter((model) =>
    `${model.id} ${model.name}`
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div className="cost-picker">
      <button
        id={id}
        ref={trigger}
        type="button"
        className="cost-picker-trigger"
        aria-label={label}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-popup`}
        disabled={disabled}
        data-chat-add-model-tab
        onClick={() => {
          setQuery("");
          setOpen((value) => !value);
        }}
      >
        <span>{placeholder}</span>
        <ChevronsUpDown size={13} />
      </button>
      <div id={`${id}-popup`}>
        <ModelPickerModal
          key={modelIds.join("|")}
          open={open && !disabled}
          query={query}
          onQuery={setQuery}
          results={visible}
          allModels={models}
          metadata={metadata}
          selectedModelIds={new Set(selected)}
          onPick={(id) => {
            onPick(id);
            close();
          }}
          onClose={close}
        />
      </div>
    </div>
  );
}
