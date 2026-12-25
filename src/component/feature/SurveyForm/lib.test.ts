import { describe, expect, it } from "vitest";
import { createHttpError } from "@/test/setup/survey-api-mock";
import {
  formatAmount,
  formatTxnAt,
  getHttpStatus,
  getResultCode,
  isMemberServiceDown,
  isTestKeyRefused,
  parseSurveyOrigin,
  retryOnServiceUnavailable,
  surveyFormPath,
  surveyListPath,
  surveyRegisterPath,
} from "./lib";

const params = (search: string) => new URLSearchParams(search);

describe("survey lib", () => {
  const qr = (branch: string | null) => ({ entry: "qr", branch }) as const;
  const manual = { entry: "manual" } as const;

  it.each([
    ["?b=6", qr("6")],
    ["?b= 30 ", qr("30")],
    ["?b=0", qr("0")],
    ["?qr=1", qr(null)],
    ["?b=6&qr=1", qr("6")],
    ["?b=abc&qr=1", qr(null)],
    ["", manual],
    ["?b=", manual],
    ["?b=abc", manual],
    ["?b=-1", manual],
    ["?b=6.5", manual],
    ["?qr=0", manual],
    ["?qr=", manual],
  ])("parseSurveyOrigin(%s) = %o", (search, expected) => {
    expect(parseSurveyOrigin(params(search))).toEqual(expected);
  });

  it("builds list, form and register paths that keep the QR origin", () => {
    const pawn = { txnType: "PAWN", docNumb: "P06/1 2" } as const;
    expect(surveyListPath(qr("6"))).toBe("/survey?b=6");
    expect(surveyListPath(qr(null))).toBe("/survey?qr=1");
    expect(surveyListPath(manual)).toBe("/survey");
    expect(surveyFormPath(pawn, qr("6"))).toBe("/survey/t/PAWN/P06%2F1%202?b=6");
    expect(surveyFormPath(pawn, qr(null))).toBe("/survey/t/PAWN/P06%2F1%202?qr=1");
    expect(surveyFormPath({ txnType: "REDEEM", docNumb: "P060000789" }, manual)).toBe(
      "/survey/t/REDEEM/P060000789",
    );
    expect(surveyRegisterPath(qr("6"))).toBe("/register?redirect=%2Fsurvey%3Fb%3D6");
    expect(surveyRegisterPath(qr(null))).toBe("/register?redirect=%2Fsurvey%3Fqr%3D1");
    expect(surveyRegisterPath(manual)).toBe("/register?redirect=%2Fsurvey");
  });

  it("reads back every origin from its own list path", () => {
    for (const origin of [qr("6"), qr(null), manual]) {
      const search = surveyListPath(origin).split("?")[1] ?? "";
      expect(parseSurveyOrigin(params(search))).toEqual(origin);
    }
  });

  it("reads the HTTP status and resultCode of an axios error only", () => {
    expect(getHttpStatus(createHttpError(409, "40901"))).toBe(409);
    expect(getResultCode(createHttpError(409, "40901"))).toBe("40901");
    expect(getHttpStatus(new Error("x"))).toBeUndefined();
    expect(getResultCode(new Error("x"))).toBeUndefined();
  });

  it("ignores a body without a string resultCode", () => {
    const error = createHttpError(404);
    error.response!.data = "";
    expect(getResultCode(error)).toBeUndefined();
  });

  it("tells Simatic down (503 50003) from LINE down (503 50002)", () => {
    expect(isMemberServiceDown(createHttpError(503, "50003"))).toBe(true);
    expect(isMemberServiceDown(createHttpError(503, "50002"))).toBe(false);
  });

  it("retries 503 twice, except Simatic down, which gets the retry screen", () => {
    expect(retryOnServiceUnavailable(0, createHttpError(503, "50002"))).toBe(true);
    expect(retryOnServiceUnavailable(1, createHttpError(503, "50002"))).toBe(true);
    expect(retryOnServiceUnavailable(2, createHttpError(503, "50002"))).toBe(false);
    expect(retryOnServiceUnavailable(0, createHttpError(503, "50003"))).toBe(false);
    expect(retryOnServiceUnavailable(0, createHttpError(401))).toBe(false);
    expect(retryOnServiceUnavailable(0, createHttpError(500))).toBe(false);
  });

  it("detects a refused test key by 403 + 40101 only", () => {
    expect(isTestKeyRefused(createHttpError(403, "40101"))).toBe(true);
    expect(isTestKeyRefused(createHttpError(403, "40301"))).toBe(false);
    expect(isTestKeyRefused(createHttpError(400, "40101"))).toBe(false);
  });

  it("prints txnAt as the Bangkok wall clock, whatever the device zone", () => {
    const text = formatTxnAt("2026-11-08T14:05:00");
    expect(text).toMatch(/^8 .+ 2569 14:05$/);
    expect(formatTxnAt("not a date")).toBe("not a date");
  });

  it("prints amounts in baht with 2 decimals", () => {
    expect(formatAmount(1500)).toBe("1,500.00 บาท");
    expect(formatAmount(18900.5)).toBe("18,900.50 บาท");
  });
});
