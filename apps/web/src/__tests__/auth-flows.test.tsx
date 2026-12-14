import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthProvider } from "@/contexts/auth-context";
import { AppShell } from "@/components/shell/app-shell";
import LoginPage from "@/app/login/page";
import RegisterPage from "@/app/register/page";
import { ApiClientError, authApi } from "@/lib/api-client";

const mockReplace = vi.fn();
let mockPathname = "/";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: vi.fn(),
  }),
  usePathname: () => mockPathname,
}));

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    authApi: {
      register: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
      me: vi.fn(),
    },
  };
});

describe("Authentication flows and route protection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = "/courses";
    window.history.replaceState({}, "", "/");
  });

  it("redirects unauthenticated users from private routes to /login with next parameter", async () => {
    vi.mocked(authApi.me).mockRejectedValueOnce(
      new ApiClientError(401, "Authentication required.")
    );

    render(
      <AuthProvider>
        <AppShell>
          <div>Protected Courses Content</div>
        </AppShell>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/login?next=%2Fcourses");
    });
    expect(
      screen.queryByText("Protected Courses Content")
    ).not.toBeInTheDocument();
  });

  it("renders protected routes when user session is authenticated", async () => {
    mockPathname = "/courses";
    vi.mocked(authApi.me).mockResolvedValueOnce({
      id: "user-1",
      email: "student@university.edu",
      full_name: "Alex Morgan",
      is_active: true,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    });

    render(
      <AuthProvider>
        <AppShell>
          <div>Protected Courses Content</div>
        </AppShell>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText("Protected Courses Content")
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Alex Morgan")).toBeInTheDocument();
  });

  it("validates login form, shows backend errors, and redirects on success", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.me).mockRejectedValueOnce(
      new ApiClientError(401, "Not authenticated")
    );
    vi.mocked(authApi.login).mockRejectedValueOnce(
      new ApiClientError(401, "Invalid email or password.")
    );

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Academic Email Address")).toBeInTheDocument();
    });

    await user.type(
      screen.getByLabelText("Academic Email Address"),
      "student@university.edu"
    );
    await user.type(screen.getByLabelText("Password"), "wrongpassword");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Invalid email or password."
      );
    });

    vi.mocked(authApi.login).mockResolvedValueOnce({
      user: {
        id: "user-1",
        email: "student@university.edu",
        full_name: "Alex Morgan",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
      token_type: "cookie",
      csrf_token: "csrf-123",
    });

    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "CorrectPass123!");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(authApi.login).toHaveBeenLastCalledWith({
        email: "student@university.edu",
        password: "CorrectPass123!",
      });
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
  });

  it("validates registration password mismatch and submits valid registration", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.me).mockRejectedValueOnce(
      new ApiClientError(401, "Not authenticated")
    );
    vi.mocked(authApi.register).mockResolvedValueOnce({
      user: {
        id: "user-2",
        email: "new.student@university.edu",
        full_name: "Jordan Lee",
        is_active: true,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
      token_type: "cookie",
      csrf_token: "csrf-456",
    });

    render(
      <AuthProvider>
        <RegisterPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Full Name")).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText("Full Name"), "Jordan Lee");
    await user.type(
      screen.getByLabelText("Academic Email Address"),
      "new.student@university.edu"
    );
    await user.type(screen.getByLabelText("Password"), "SecurePass123");
    await user.type(
      screen.getByLabelText("Confirm Password"),
      "DifferentPass123"
    );
    await user.click(
      screen.getByRole("button", { name: "Create Student Account" })
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Passwords do not match."
    );
    expect(authApi.register).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Confirm Password"));
    await user.type(screen.getByLabelText("Confirm Password"), "SecurePass123");
    await user.click(
      screen.getByRole("button", { name: "Create Student Account" })
    );

    await waitFor(() => {
      expect(authApi.register).toHaveBeenCalledWith({
        full_name: "Jordan Lee",
        email: "new.student@university.edu",
        password: "SecurePass123",
      });
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
  });
});
