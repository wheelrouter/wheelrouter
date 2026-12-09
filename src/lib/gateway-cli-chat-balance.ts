import { types as nodeUtilTypes } from "node:util";

const MICRO_USD_PER_USD = 1_000_000;

export type GatewayCliChatBalanceResponse = Readonly<{
  balance_micro_usd: number;
  balance: number;
}>;

export function buildGatewayCliChatBalancePath(): "/api/chat/balance" {
  return "/api/chat/balance";
}

export function parseGatewayCliChatBalanceResponse(
  input: unknown,
): GatewayCliChatBalanceResponse {
  const response = readPlainObject(input);
  const balanceMicroUsd = readNonnegativeSafeInteger(
    readValue(response, "balance_micro_usd"),
  );
  const balance = readNonnegativeFiniteNumber(readValue(response, "balance"));

  if (balance !== balanceMicroUsd / MICRO_USD_PER_USD) invalidResponse();

  return Object.freeze({
    balance_micro_usd: balanceMicroUsd,
    balance,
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

    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || "get" in descriptor || "set" in descriptor) {
        invalidResponse();
      }
    }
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

function readNonnegativeSafeInteger(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    invalidResponse();
  }
  return value;
}

function readNonnegativeFiniteNumber(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    invalidResponse();
  }
  return value;
}

function invalidResponse(): never {
  throw new TypeError("Invalid chat balance response");
}
