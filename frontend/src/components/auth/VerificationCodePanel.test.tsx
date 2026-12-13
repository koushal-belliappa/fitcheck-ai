import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VerificationCodePanel } from "./VerificationCodePanel";

describe("VerificationCodePanel", () => {
  it("supports pasting a full verification code, verifies on submit, and handles expired recovery", async () => {
    let expired = true;
    const onResend = vi.fn(async () => {
      expired = false;
    });
    const onVerify = vi.fn(async (code: string) => {
      if (expired) {
        return { ok: false as const, reason: "expired" as const, message: "Code expired." };
      }
      return code === "482910"
        ? { ok: true as const, message: "Verified!" }
        : { ok: false as const, reason: "invalid" as const, message: "Wrong code." };
    });

    render(
      <VerificationCodePanel
        codeLength={6}
        maskedDestination="k***@example.com"
        initialResendSeconds={15}
        onVerify={onVerify}
        onResend={onResend}
      />
    );

    const otpInput = screen.getByLabelText("Verification code, 6 digits") as HTMLInputElement;
    fireEvent.paste(otpInput, {
      clipboardData: { getData: () => "48-2910" },
    });
    expect(otpInput.value).toBe("482910");

    fireEvent.submit(otpInput.closest("form")!);
    expect(await screen.findByText("Code expired.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Send fresh code" }));
    await waitFor(() => {
      expect(onResend).toHaveBeenCalledTimes(1);
    });
    expect(otpInput.value).toBe("");

    fireEvent.paste(otpInput, {
      clipboardData: { getData: () => "482910" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByText("Verified!")).toBeInTheDocument();
  });
});
