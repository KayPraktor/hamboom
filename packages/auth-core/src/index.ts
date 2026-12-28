/**
 * `@hamboom/auth-core` — منطقِ احراز هویت و نقش (M3 فاز ۴).
 *
 * ★ **منطقِ خالص + پورت است، نه اپ.** JWT (`jose`)، `effectiveBoardRole` (ADR-012)، و
 * `AuthCoreBoardAuthority` اینجا؛ **پیاده‌سازیِ DBِ پورت‌ها (`BoardAccessReader`، …) در `apps/api`
 * فاز ۵** است. `@aws-sdk`/`pg`/`ioredis` را نمی‌بیند (گیتِ `authCoreBoundaries`).
 */
export {
  TokenError,
  signRtToken,
  verifyRtToken,
  signAccessToken,
  verifyAccessToken,
} from "./tokens.ts";
export type { TokenErrorCode } from "./tokens.ts";

export { effectiveBoardRole } from "./roles.ts";
export type { BoardAccessInput } from "./roles.ts";

export { createAuthCoreBoardAuthority, createMemoryBoardAccessReader } from "./board-authority.ts";
export type {
  BoardAccessReader,
  AuthCoreBoardAuthorityConfig,
  MemoryBoardAccessReader,
} from "./board-authority.ts";

export {
  RefreshError,
  REUSE_GRACE_SECONDS,
  startSession,
  rotateSession,
  endSession,
  createMemorySessionStore,
} from "./refresh.ts";
export type {
  SessionStore,
  SessionRecord,
  RefreshConfig,
  RotateConfig,
  RotateResult,
} from "./refresh.ts";

export {
  maskPhone,
  requestOtp,
  verifyOtp,
  assertSmsProviderAllowed,
  createMockSmsProvider,
  SmsProviderNotAllowedError,
  createMemoryOtpStore,
} from "./otp.ts";
export type { OtpStore, OtpRecord, SmsProvider, OtpConfig, OtpResult } from "./otp.ts";

// ★★ فرستنده‌ی واقعی (M5 فازِ ۴٫۵) — جفتِ `ZarinpalGateway`ِ billing-core.
export {
  createSmsIrProvider,
  describeFailure,
  normalizeIranianMobile,
  sendVerifyCode,
  SmsIrConfigError,
  SmsIrError,
} from "./sms-ir.ts";
export type { SmsIrConfig, SmsIrSendResult } from "./sms-ir.ts";
