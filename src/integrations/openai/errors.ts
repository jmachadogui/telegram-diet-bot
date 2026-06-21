export type OpenAIMealParseErrorCode =
  | "openai_auth_error"
  | "openai_rate_limited"
  | "openai_provider_error"
  | "openai_response_validation_error";

export class OpenAIMealParseError extends Error {
  constructor(
    message: string,
    public readonly code: OpenAIMealParseErrorCode,
    public readonly retryable: boolean,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "OpenAIMealParseError";
  }
}
