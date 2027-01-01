/**
 * @vitest-environment happy-dom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RequireAuth } from "./RequireAuth";

vi.mock("../lib/api", () => ({ apiClient: { agreeToLegal: vi.fn() } }));
vi.mock("../lib/config", () => ({ useConfig: () => ({ config: null }) }));
vi.mock("./AppShell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));
vi.mock("../pages/WhatsAppRequiredPage", () => ({
  WhatsAppRequiredPage: () => <div data-testid="whatsapp-required">Add your WhatsApp number</div>,
}));

let auth: Record<string, unknown>;
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth }));

function open(whatsappE164: string | null, displayName = "Rahul Verma") {
  auth = {
    me: {
      permittedRoles: ["trainer"],
      trainerProfile: { displayName, whatsappE164 },
      agreementsDue: [],
    },
    loading: false,
    sessionError: null,
    refreshMe: vi.fn(),
    signOut: vi.fn(),
  };
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route element={<RequireAuth />}>
          <Route path="*" element={<p>The workspace</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("RequireAuth WhatsApp gate", () => {
  afterEach(() => {
    cleanup();
  });

  it("opens the workspace when the trainer already has a number", () => {
    open("+919000000001");
    expect(screen.getByText("The workspace")).toBeTruthy();
    expect(screen.queryByTestId("whatsapp-required")).toBeNull();
  });

  it("asks an existing trainer with no number before the workspace opens", () => {
    open(null);
    expect(screen.getByTestId("whatsapp-required")).toBeTruthy();
    expect(screen.queryByText("The workspace")).toBeNull();
  });
});
