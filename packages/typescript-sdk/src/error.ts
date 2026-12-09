export interface WheelRouterErrorOptions {
  status: number;
  code: string;
  requestId?: string;
  cause?: unknown;
}

export class WheelRouterError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | undefined;

  constructor(message: string, options: WheelRouterErrorOptions) {
    super(message, { cause: options.cause });
    this.name = "WheelRouterError";
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
  }
}
