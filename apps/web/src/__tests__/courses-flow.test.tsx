import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CoursesPage from "@/app/courses/page";
import { coursesApi } from "@/lib/api-client";
import type { ApiCourse } from "@/types/api";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    coursesApi: {
      list: vi.fn(),
      get: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      enroll: vi.fn(),
      listEnrollments: vi.fn(),
      unenroll: vi.fn(),
    },
  };
});

const SAMPLE_COURSES: ApiCourse[] = [
  {
    id: "course-1",
    title: "Distributed Systems",
    code: "CS 401",
    description: "Consensus protocols, replication, and fault tolerance.",
    owner_id: "user-1",
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    is_owner: true,
    is_enrolled: true,
    document_count: 3,
    enrollment_count: 1,
  },
  {
    id: "course-2",
    title: "Linear Algebra",
    code: "MATH 302",
    description: "Eigenvalues, vector spaces, and SVD.",
    owner_id: "user-99",
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    is_owner: false,
    is_enrolled: true,
    document_count: 2,
    enrollment_count: 12,
  },
];

describe("CoursesPage CRUD and filtering", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads courses from the API and supports search and ownership filtering", async () => {
    const user = userEvent.setup();
    vi.mocked(coursesApi.list).mockResolvedValueOnce(SAMPLE_COURSES);

    render(<CoursesPage />);

    await waitFor(() => {
      expect(screen.getByText("Distributed Systems")).toBeInTheDocument();
      expect(screen.getByText("Linear Algebra")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Created by Me" }));
    expect(screen.getByText("Distributed Systems")).toBeInTheDocument();
    expect(screen.queryByText("Linear Algebra")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All Courses" }));
    await user.type(
      screen.getByPlaceholderText(
        "Filter courses by code, title, or description..."
      ),
      "MATH"
    );
    expect(screen.getByText("Linear Algebra")).toBeInTheDocument();
    expect(screen.queryByText("Distributed Systems")).not.toBeInTheDocument();
  });

  it("creates, updates, and deletes a course through the real API client", async () => {
    const user = userEvent.setup();
    vi.mocked(coursesApi.list).mockResolvedValueOnce([]);

    const createdCourse: ApiCourse = {
      id: "course-new",
      title: "Operating Systems",
      code: "CS 350",
      description: "Virtual memory and scheduling.",
      owner_id: "user-1",
      created_at: "2026-11-02T00:00:00Z",
      updated_at: "2026-11-02T00:00:00Z",
      is_owner: true,
      is_enrolled: true,
      document_count: 0,
      enrollment_count: 1,
    };

    const updatedCourse: ApiCourse = {
      ...createdCourse,
      title: "Advanced Operating Systems",
    };

    vi.mocked(coursesApi.create).mockResolvedValueOnce(createdCourse);
    vi.mocked(coursesApi.update).mockResolvedValueOnce(updatedCourse);
    vi.mocked(coursesApi.delete).mockResolvedValueOnce(undefined);

    render(<CoursesPage />);

    await waitFor(() => {
      expect(screen.getByText("No courses yet")).toBeInTheDocument();
    });

    // Create course
    await user.click(
      screen.getByRole("button", { name: "Create Your First Course" })
    );
    await user.type(screen.getByLabelText("Course Code"), "cs 350");
    await user.type(screen.getByLabelText("Course Title"), "Operating Systems");
    await user.type(
      screen.getByLabelText(/Description/i),
      "Virtual memory and scheduling."
    );
    await user.click(screen.getByRole("button", { name: "Create Course" }));

    await waitFor(() => {
      expect(coursesApi.create).toHaveBeenCalledWith({
        code: "cs 350",
        title: "Operating Systems",
        description: "Virtual memory and scheduling.",
      });
      expect(screen.getByText("Operating Systems")).toBeInTheDocument();
    });

    // Edit course
    await user.click(screen.getByRole("button", { name: "Edit CS 350" }));
    const titleInput = screen.getByLabelText("Course Title");
    await user.clear(titleInput);
    await user.type(titleInput, "Advanced Operating Systems");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(coursesApi.update).toHaveBeenCalledWith("course-new", {
        code: "CS 350",
        title: "Advanced Operating Systems",
        description: "Virtual memory and scheduling.",
      });
      expect(
        screen.getByText("Advanced Operating Systems")
      ).toBeInTheDocument();
    });

    // Delete course
    await user.click(screen.getByRole("button", { name: "Delete CS 350" }));
    await user.click(screen.getByRole("button", { name: "Delete Course" }));

    await waitFor(() => {
      expect(coursesApi.delete).toHaveBeenCalledWith("course-new");
      expect(screen.getByText("No courses yet")).toBeInTheDocument();
    });
  });
});
