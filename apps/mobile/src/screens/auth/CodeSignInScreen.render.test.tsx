/**
 * TR-01c (Z12-49): the code boxes submit on the sixth digit, once. This is what is
 * left of the QT9 double-submit check: v3 has no Verify button to tap twice (it shows
 * only after a refused code), so the nightly Maestro flow (auth/sign-in-code.yaml)
 * cannot drive a double submit, and this test pins the single submit instead.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "../../test/render";
import { CodeSignInScreen } from "./CodeSignInScreen";

function renderCodeEntry(loading = false) {
  const onVerify = vi.fn(async () => undefined);
  render(
    <CodeSignInScreen
      identifier="qa+ontrack@thefitbud.com"
      loading={loading}
      error={null}
      onChangeIdentifier={vi.fn()}
      onSendCode={vi.fn(async () => undefined)}
      onVerify={onVerify}
      onUsePassword={vi.fn()}
      onChangeAddress={vi.fn()}
      codeSent
      resendSeconds={30}
    />,
  );
  return { onVerify };
}

describe("CodeSignInScreen code entry (TR-01c)", () => {
  it("submits once, with the six digits, when the sixth digit is typed", () => {
    const { onVerify } = renderCodeEntry();
    const field = screen.getByLabelText("6-digit code");

    fireEvent.change(field, { target: { value: "12345" } });
    expect(onVerify).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "123456" } });
    expect(onVerify).toHaveBeenCalledTimes(1);
    expect(onVerify).toHaveBeenCalledWith("123456");
    // (A seventh key press never reaches onChangeText on a device: the field has
    // maxLength 6, which this web harness does not enforce, so it is not tested here.)
  });

  it("gives each digit a line as high as it is, and hides the input over the boxes", () => {
    renderCodeEntry();
    const field = screen.getByLabelText("6-digit code");
    fireEvent.change(field, { target: { value: "947399" } });
    const boxes = [1, 2, 3, 4, 5, 6].map((n) => screen.getByTestId(`code-box-${n}`));
    expect(boxes.map((box) => box.textContent)).toEqual(["9", "4", "7", "3", "9", "9"]);
    const { fontSize, lineHeight } = screen.getByText("7").style;
    // Inter needs 1.21 of its size.
    expect(parseFloat(lineHeight)).toBeGreaterThanOrEqual(parseFloat(fontSize) * 1.21);
    // The real input lies over the boxes; its own text must not show through.
    expect(getComputedStyle(field).color).toMatch(/^(transparent|rgba\(0, ?0, ?0, ?0(\.0+)?\))$/);
  });

  it("says that the code is being checked, not while one is being sent", () => {
    renderCodeEntry(true);
    expect(screen.queryByText("Checking your code…")).toBeNull();
    fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "947399" } });
    expect(screen.getByText("Checking your code…")).toBeTruthy();
  });

  it("starts with empty boxes when a new code is sent after going back", () => {
    const props = {
      identifier: "qa+ontrack@thefitbud.com",
      loading: false,
      error: null,
      onChangeIdentifier: vi.fn(),
      onSendCode: vi.fn(async () => undefined),
      onVerify: vi.fn(async () => undefined),
      onUsePassword: vi.fn(),
      onChangeAddress: vi.fn(),
      resendSeconds: 30,
    };
    const { rerender } = render(<CodeSignInScreen {...props} codeSent />);
    fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "947399" } });
    rerender(<CodeSignInScreen {...props} codeSent={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    rerender(<CodeSignInScreen {...props} codeSent />);
    expect((screen.getByLabelText("6-digit code") as HTMLInputElement).value).toBe("");
  });

  it("shows no Verify button before a code is refused", () => {
    renderCodeEntry();
    expect(screen.queryByRole("button", { name: "Verify and sign in" })).toBeNull();
  });
});
