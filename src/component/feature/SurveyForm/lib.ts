import { AxiosError } from "axios";
import type { TSurveyTransaction } from "@/api/endpoint/survey";

export const SURVEY_LIST_PATH = "/survey";

/**
 * How the customer reached the survey, which decides the answer's `entry`.
 * A branch QR carries ?b=<branchCode> (its branch sorts first), the generic
 * QR carries ?qr=1, a link without either is "manual".
 */
export type TSurveyOrigin =
  | { entry: "qr"; branch: string | null }
  | { entry: "manual" };

const MANUAL_ORIGIN: TSurveyOrigin = { entry: "manual" };

/**
 * Only a whole-number ?b counts (GoldenApi ignores anything else), so a stray
 * value neither sorts the list nor makes the answer "qr".
 */
export const parseSurveyOrigin = (params: URLSearchParams): TSurveyOrigin => {
  const b = params.get("b")?.trim();
  if (b && /^\d+$/.test(b)) return { entry: "qr", branch: b };
  if (params.get("qr") === "1") return { entry: "qr", branch: null };
  return MANUAL_ORIGIN;
};

export const originBranch = (origin: TSurveyOrigin) =>
  origin.entry === "qr" ? origin.branch : null;

/** Keeps the origin in every survey link, so `entry` survives a refresh. */
const withOrigin = (path: string, origin: TSurveyOrigin) => {
  if (origin.entry === "manual") return path;
  return origin.branch
    ? `${path}?b=${encodeURIComponent(origin.branch)}`
    : `${path}?qr=1`;
};

export const surveyListPath = (origin: TSurveyOrigin) =>
  withOrigin(SURVEY_LIST_PATH, origin);

export const surveyFormPath = (
  txn: Pick<TSurveyTransaction, "txnType" | "docNumb">,
  origin: TSurveyOrigin,
) =>
  withOrigin(
    `${SURVEY_LIST_PATH}/t/${encodeURIComponent(txn.txnType)}/${encodeURIComponent(txn.docNumb)}`,
    origin,
  );

/** Non-members register, then the register flow comes back to the list. */
export const surveyRegisterPath = (origin: TSurveyOrigin) =>
  `/register?redirect=${encodeURIComponent(surveyListPath(origin))}`;

export const getHttpStatus = (error: unknown) =>
  error instanceof AxiosError ? error.response?.status : undefined;

/** GoldenApi's 5-digit resultCode from an error envelope, if any. */
export const getResultCode = (error: unknown) => {
  if (!(error instanceof AxiosError)) return undefined;
  const code = (error.response?.data as { resultCode?: unknown } | undefined)
    ?.resultCode;
  return typeof code === "string" ? code : undefined;
};

/** 503 50003: Simatic (member lookup) failed; the user retries by hand. */
export const isMemberServiceDown = (error: unknown) =>
  getHttpStatus(error) === 503 && getResultCode(error) === "50003";

// 503 50002 = GoldenApi could not reach LINE to verify the ID token: worth a
// quiet retry. 50003 (Simatic) gets the retry screen at once, since its own
// timeout already made the user wait. 401 is answered by logging in again,
// anything else will not fix itself.
export const retryOnServiceUnavailable = (failureCount: number, error: unknown) =>
  getHttpStatus(error) === 503 && !isMemberServiceDown(error) && failureCount < 2;

// 403 40101 on a survey route = GoldenApi refused X-Survey-Test-Key
// ("test mode disabled" / "invalid test key"). Never answered by liff.login().
export const isTestKeyRefused = (error: unknown) =>
  getHttpStatus(error) === 403 && getResultCode(error) === "40101";

/** "8 พ.ย. 2569 14:05": txnAt is Bangkok wall-clock time without an offset. */
export const formatTxnAt = (txnAt: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(txnAt);
  if (!match) return txnAt;
  const [, y, mo, d, h, mi] = match;
  // built and printed in UTC, so the device's own zone never shifts it
  const date = new Date(Date.UTC(+y, +mo - 1, +d));
  const day = date.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${day} ${h}:${mi}`;
};

export const formatAmount = (amount: number) =>
  `${amount.toLocaleString("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} บาท`;
