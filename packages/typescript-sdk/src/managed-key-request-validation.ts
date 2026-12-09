import type {
  ManagedKeyCreateRequest,
  ManagedKeyUpdateRequest,
} from "./types.js";

type DataProperties = ReadonlyMap<string, unknown>;

type CheckedManagedKeyCreateRequest = ManagedKeyCreateRequest & {
  allowedModels?: string | string[];
  canManageKeys?: boolean;
  include_byok_usage_in_limits?: boolean;
  monthlyBudgetUsd?: number;
  requestsPerMinute?: number;
  tokensPerMinute?: number;
};

type CheckedManagedKeyUpdateRequest = ManagedKeyUpdateRequest & {
  include_byok_usage_in_limits?: boolean;
};

const CREATE_FIELDS = new Set([
  "allowedModels",
  "canManageKeys",
  "creator_user_id",
  "expires_at",
  "include_byok_in_limit",
  "include_byok_usage_in_limits",
  "limit",
  "limit_reset",
  "monthlyBudgetUsd",
  "name",
  "requestsPerMinute",
  "tokensPerMinute",
  "workspace_id",
]);

const UPDATE_FIELDS = new Set([
  "allowedModels",
  "canManageKeys",
  "disabled",
  "expiresAt",
  "expires_at",
  "includeByokUsageInLimits",
  "include_byok_in_limit",
  "limit",
  "limit_reset",
  "monthlyBudgetUsd",
  "name",
  "requestsPerMinute",
  "tokensPerMinute",
  "workspace_id",
]);

const DATE_TIME_PATTERN =
  /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readDataProperties(
  value: unknown,
  allowedFields: ReadonlySet<string>,
): DataProperties | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  try {
    if (Array.isArray(value)) {
      return null;
    }

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      return null;
    }

    const descriptors: Record<string, PropertyDescriptor | undefined> =
      Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(descriptors);
    const properties = new Map<string, unknown>();

    for (const key of keys) {
      if (typeof key !== "string" || !allowedFields.has(key)) {
        return null;
      }

      const descriptor = descriptors[key];
      if (
        descriptor === undefined ||
        !("value" in descriptor) ||
        !descriptor.enumerable
      ) {
        return null;
      }
      properties.set(key, descriptor.value);
    }

    return properties;
  } catch {
    return null;
  }
}

function readStringArray(value: unknown): string[] | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  try {
    if (!Array.isArray(value)) {
      return null;
    }

    if (Object.getPrototypeOf(value) !== Array.prototype) {
      return null;
    }

    const descriptors: Record<string, PropertyDescriptor | undefined> =
      Object.getOwnPropertyDescriptors(value);
    const lengthDescriptor = descriptors.length;
    const lengthValue = lengthDescriptor?.value;
    if (
      lengthDescriptor === undefined ||
      !("value" in lengthDescriptor) ||
      typeof lengthValue !== "number" ||
      !Number.isSafeInteger(lengthValue) ||
      lengthValue < 0
    ) {
      return null;
    }

    const result: string[] = [];
    for (let index = 0; index < lengthValue; index += 1) {
      const descriptor = descriptors[String(index)];
      if (
        descriptor === undefined ||
        !("value" in descriptor) ||
        !descriptor.enumerable ||
        typeof descriptor.value !== "string"
      ) {
        return null;
      }
      result.push(descriptor.value);
    }

    for (const key of Reflect.ownKeys(descriptors)) {
      if (key === "length") {
        continue;
      }
      if (
        typeof key !== "string" ||
        !/^(?:0|[1-9]\d*)$/.test(key) ||
        Number(key) >= lengthValue
      ) {
        return null;
      }
    }

    return result;
  } catch {
    return null;
  }
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isFiniteNonnegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1;
}

function isLimitReset(value: unknown): boolean {
  return value === "daily" || value === "weekly" || value === "monthly";
}

function isDateTimeOrNull(value: unknown): boolean {
  return (
    value === null ||
    (typeof value === "string" &&
      DATE_TIME_PATTERN.test(value) &&
      Number.isFinite(Date.parse(value)))
  );
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isOptional(
  properties: DataProperties,
  key: string,
  predicate: (value: unknown) => boolean,
): boolean {
  return !properties.has(key) || predicate(properties.get(key));
}

function isCreateRequest(
  value: unknown,
): value is CheckedManagedKeyCreateRequest {
  const properties = readDataProperties(value, CREATE_FIELDS);
  if (properties === null || !properties.has("name")) {
    return false;
  }

  return (
    typeof properties.get("name") === "string" &&
    isOptional(
      properties,
      "creator_user_id",
      (item) => item === null || (typeof item === "string" && item.length >= 1),
    ) &&
    isOptional(properties, "expires_at", isDateTimeOrNull) &&
    isOptional(properties, "requestsPerMinute", isPositiveInteger) &&
    isOptional(properties, "tokensPerMinute", isPositiveInteger) &&
    isOptional(properties, "monthlyBudgetUsd", isFiniteNonnegativeNumber) &&
    isOptional(properties, "limit", isFiniteNonnegativeNumber) &&
    isOptional(properties, "limit_reset", isLimitReset) &&
    isOptional(
      properties,
      "allowedModels",
      (item) => typeof item === "string" || readStringArray(item) !== null,
    ) &&
    isOptional(properties, "canManageKeys", isBoolean) &&
    isOptional(properties, "include_byok_in_limit", isBoolean) &&
    isOptional(properties, "include_byok_usage_in_limits", isBoolean) &&
    isOptional(properties, "workspace_id", isUuid)
  );
}

function isUpdateRequest(
  value: unknown,
): value is CheckedManagedKeyUpdateRequest {
  const properties = readDataProperties(value, UPDATE_FIELDS);
  if (properties === null) {
    return false;
  }

  return (
    isOptional(
      properties,
      "allowedModels",
      (item) => readStringArray(item) !== null,
    ) &&
    isOptional(properties, "canManageKeys", isBoolean) &&
    isOptional(properties, "disabled", isBoolean) &&
    isOptional(properties, "expires_at", isDateTimeOrNull) &&
    isOptional(properties, "expiresAt", isDateTimeOrNull) &&
    isOptional(properties, "includeByokUsageInLimits", isBoolean) &&
    isOptional(properties, "include_byok_in_limit", isBoolean) &&
    isOptional(properties, "limit", isFiniteNonnegativeNumber) &&
    isOptional(properties, "limit_reset", isLimitReset) &&
    isOptional(properties, "monthlyBudgetUsd", isFiniteNonnegativeNumber) &&
    isOptional(
      properties,
      "name",
      (item) => typeof item === "string" && Array.from(item).length <= 80,
    ) &&
    isOptional(properties, "requestsPerMinute", isPositiveInteger) &&
    isOptional(properties, "tokensPerMinute", isPositiveInteger) &&
    isOptional(
      properties,
      "workspace_id",
      (item) => item === null || isUuid(item),
    )
  );
}

export function validateManagedKeyCreateRequest(
  value: unknown,
): asserts value is CheckedManagedKeyCreateRequest {
  if (!isCreateRequest(value)) {
    throw new TypeError("Invalid managed key create request.");
  }
}

export function validateManagedKeyUpdateRequest(
  value: unknown,
): asserts value is CheckedManagedKeyUpdateRequest {
  if (!isUpdateRequest(value)) {
    throw new TypeError("Invalid managed key update request.");
  }
}
