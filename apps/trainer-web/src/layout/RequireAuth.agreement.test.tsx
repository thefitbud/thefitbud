/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import type { LegalAgreementDue } from "@fitbud/contracts";
import { LEGAL_AGREEMENT_COPY, legalAgreementsDue } from "@fitbud/core";
import { LEGAL_DOC_LIST } from "../../../../docs/legal/published/registry";
import { RequireAuth } from "./RequireAuth";

const api = vi.hoisted(() => ({ agreeToLegal: vi.fn() }));
vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../lib/config", () => ({ useConfig: () => ({ config: null }) }));
vi.mock("./AppShell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));

let auth: Record<string, unknown>;
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth }));

const dueFor = (agreed: Array<{ document: string; version: string }> = []): LegalAgreementDue[] =>
  legalAgreementsDue("trainer", agreed).map((item) => ({ role: "trainer" as const, ...item }));

function open(agreementsDue: LegalAgreementDue[] | undefined, path = "/", displayName = "Rahul Verma") {
  auth = {
    me: {
      permittedRoles: ["trainer"],
      trainerProfile: { displayName, whatsappE164: "+919000000001" },
      agreementsDue,
    },
    loading: false,
    sessionError: null,
    refreshMe: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
  };
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<RequireAuth />}>
          <Route path="*" element={<p>The workspace</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}
const { terms, privacy } = LEGAL_AGREEMENT_COPY.boxes.trainer;
const box = (name: string) => screen.getByRole("checkbox", { name });
const agreeButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Agree and continue" });

describe("agreeing before the workspace opens (AGREE)", () => {
  beforeEach(() => {
    api.agreeToLegal.mockResolvedValue({ agreementsDue: [] });
  });
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("opens the workspace when nothing is due, or when an older API does not say", () => {
    open([]);
    expect(screen.getByText("The workspace")).toBeTruthy();
    cleanup();
    open(undefined);
    expect(screen.getByText("The workspace")).toBeTruthy();
  });

  it("does not stop a coach for what they still owe as a client", () => {
    open(legalAgreementsDue("trainee", []).map((item) => ({ role: "trainee" as const, ...item })));
    expect(screen.getByText("The workspace")).toBeTruthy();
  });

  it.each(["/", "/welcome", "/clients/add"])("asks before %s opens", (path) => {
    open(dueFor(), path, path === "/welcome" ? "" : undefined);
    expect(screen.getByRole("heading", { name: "Before you start" })).toBeTruthy();
    expect(screen.queryByText("The workspace")).toBeNull();
  });

  it("links every document to its own public page, in a new tab", () => {
    open(dueFor());
    for (const item of dueFor()) {
      const published = LEGAL_DOC_LIST.find((doc) => doc.slug === item.document)!;
      const link = screen.getByRole("link", { name: `${published.title} (opens in a new tab)` });
      expect(link.getAttribute("href")).toBe(published.path);
      expect(link.getAttribute("target")).toBe("_blank");
    }
  });

  it("needs both boxes, and neither starts ticked", async () => {
    open(dueFor());
    expect(box(terms).getAttribute("aria-checked")).toBe("false");
    expect(box(privacy).getAttribute("aria-checked")).toBe("false");
    expect(agreeButton().disabled).toBe(true);
    fireEvent.click(box(terms));
    expect(agreeButton().disabled).toBe(true);
    fireEvent.click(box(privacy));
    expect(agreeButton().disabled).toBe(false);
    fireEvent.click(box(terms));
    expect(agreeButton().disabled).toBe(true);
    fireEvent.click(box(terms));

    fireEvent.click(agreeButton());
    await waitFor(() => expect(auth.refreshMe).toHaveBeenCalledTimes(1));
    expect(api.agreeToLegal).toHaveBeenCalledWith({
      role: "trainer",
      agreements: dueFor().map(({ document, version }) => ({ document, version })),
    });
  });

  it("asks only about what changed, and says so", () => {
    const agreed = dueFor().map(({ document, version }) => ({
      document,
      version: document === "privacy" ? "2020-01-01" : version,
    }));
    open(dueFor(agreed));
    expect(screen.getByRole("heading", { name: "Our terms have changed" })).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(box(privacy)).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Terms of Service/ })).toBeNull();
  });

  it("keeps the ticks when the save fails, and says nothing technical", async () => {
    api.agreeToLegal.mockRejectedValue(
      new ApiClientError({ status: 503, code: "D1_ERROR", message: "D1_ERROR", requestId: "r1" }),
    );
    open(dueFor());
    fireEvent.click(box(terms));
    fireEvent.click(box(privacy));
    fireEvent.click(agreeButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch(/D1|503/);
    expect(agreeButton().disabled).toBe(false);
    expect(auth.refreshMe).not.toHaveBeenCalled();
  });

  it("does not promise a retry when offline", async () => {
    api.agreeToLegal.mockRejectedValue(new TypeError("Failed to fetch"));
    open(dueFor());
    fireEvent.click(box(terms));
    fireEvent.click(box(privacy));
    fireEvent.click(agreeButton());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "You're offline. Connect to the internet, then try again.",
    );
  });

  it("loads the newer documents and clears the ticks when these are out of date", async () => {
    api.agreeToLegal.mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: "AGREEMENT_OUT_OF_DATE",
        message: "These documents have changed. Read the new version, then agree again.",
        requestId: "r1",
      }),
    );
    open(dueFor());
    fireEvent.click(box(terms));
    fireEvent.click(box(privacy));
    fireEvent.click(agreeButton());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "These documents have changed. Read the new version, then agree again.",
    );
    await waitFor(() => expect(auth.refreshMe).toHaveBeenCalledTimes(1));
    expect(box(terms).getAttribute("aria-checked")).toBe("false");
  });

  it("lets a person who does not agree sign out", () => {
    open(dueFor());
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(api.agreeToLegal).not.toHaveBeenCalled();
  });
});
