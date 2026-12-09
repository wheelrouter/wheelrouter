import { types as nodeUtilTypes } from "node:util";

const MAX_REQUIREMENTS = 8;
const MAX_REQUIREMENT_LENGTH = 64;

const IMAGE_REQUIREMENTS = new Set([
  "production_image_adapter",
  "image_pricing",
  "image_usage_ledger",
]);
const ARTIFACT_REQUIREMENTS = new Set([
  "artifact_runtime",
  "artifact_persistence",
  "trusted_artifact_download",
]);

export type GatewayCliChatCapability = Readonly<{
  available: false;
  endpoint: "/images" | null;
  reasonCode:
    | "artifact_runtime_unconfigured"
    | "image_adapter_unconfigured";
  requirements: ReadonlyArray<string>;
  status: "planned" | "unavailable";
}>;

export type GatewayCliChatCapabilitiesResponse = Readonly<{
  artifactCreation: GatewayCliChatCapability;
  imageGeneration: GatewayCliChatCapability;
  object: "chat_creation_capabilities";
}>;

export function buildGatewayCliChatCapabilitiesPath(): "/api/chat/capabilities" {
  return "/api/chat/capabilities";
}

export function parseGatewayCliChatCapabilitiesResponse(
  input: unknown,
): GatewayCliChatCapabilitiesResponse {
  const envelope = readPlainObject(input);
  if (readValue(envelope, "object") !== "chat_creation_capabilities") {
    invalidResponse();
  }

  return Object.freeze({
    artifactCreation: parseCapability(
      readValue(envelope, "artifactCreation"),
      null,
      "artifact_runtime_unconfigured",
      "unavailable",
      ARTIFACT_REQUIREMENTS,
    ),
    imageGeneration: parseCapability(
      readValue(envelope, "imageGeneration"),
      "/images",
      "image_adapter_unconfigured",
      "planned",
      IMAGE_REQUIREMENTS,
    ),
    object: "chat_creation_capabilities" as const,
  });
}

function parseCapability<
  Endpoint extends "/images" | null,
  ReasonCode extends GatewayCliChatCapability["reasonCode"],
  Status extends GatewayCliChatCapability["status"],
>(
  value: unknown,
  endpoint: Endpoint,
  reasonCode: ReasonCode,
  status: Status,
  allowedRequirements: ReadonlySet<string>,
): GatewayCliChatCapability {
  const capability = readPlainObject(value);
  if (readValue(capability, "available") !== false) invalidResponse();
  if (readValue(capability, "endpoint") !== endpoint) invalidResponse();
  if (readValue(capability, "reasonCode") !== reasonCode) invalidResponse();
  if (readValue(capability, "status") !== status) invalidResponse();

  return Object.freeze({
    available: false as const,
    endpoint,
    reasonCode,
    requirements: readRequirements(
      readValue(capability, "requirements"),
      allowedRequirements,
    ),
    status,
  });
}

function readPlainObject(value: unknown): PropertyDescriptorMap {
  if (
    typeof value !== "object" ||
    value === null ||
    nodeUtilTypes.isProxy(value)
  ) {
    invalidResponse();
  }

  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) invalidResponse();
    rejectAccessors(value);
    return Object.getOwnPropertyDescriptors(value);
  } catch {
    return invalidResponse();
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readRequirements(
  value: unknown,
  allowedRequirements: ReadonlySet<string>,
): ReadonlyArray<string> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();

  let descriptors: Record<string, PropertyDescriptor>;
  try {
    rejectAccessors(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return invalidResponse();
  }

  const length = descriptors.length?.value;
  if (
    typeof length !== "number" ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > MAX_REQUIREMENTS
  ) {
    invalidResponse();
  }

  const output: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors[index];
    if (!descriptor || !("value" in descriptor)) invalidResponse();
    const requirement = descriptor.value;
    if (
      typeof requirement !== "string" ||
      requirement.length === 0 ||
      requirement.length > MAX_REQUIREMENT_LENGTH ||
      !allowedRequirements.has(requirement) ||
      seen.has(requirement)
    ) {
      invalidResponse();
    }
    seen.add(requirement);
    output.push(requirement);
  }
  return Object.freeze(output);
}

function rejectAccessors(value: object): void {
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) {
      invalidResponse();
    }
  }
}

function invalidResponse(): never {
  throw new TypeError("Invalid chat capabilities response");
}
