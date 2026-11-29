/**
 * TR-01c (Z12-49): the code boxes submit on the sixth digit, once. This is what is
 * left of the QT9 double-submit check: v3 has no Verify button to tap twice (it shows
 * only after a refused code), so the nightly Maestro flow (auth/sign-in-code.yaml)
 * cannot drive a double submit, and this test pins the single submit instead.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "../../test/render";
import { CodeSignInScreen } from "./CodeSignInScreen";

function renderCodeEntry() {
  const onVerify = vi.fn(async () => undefined);
  render(
    <CodeSignInScreen
      identifier="qa+ontrack@thefitbud.com"
      loading={false}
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

  it("shows no Verify button before a code is refused", () => {
    renderCodeEntry();
    expect(screen.queryByRole("button", { name: "Verify and sign in" })).toBeNull();
  });
});
