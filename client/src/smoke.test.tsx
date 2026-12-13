/**
 * UI smoke test against a real server (needs API_BASE, e.g. http://localhost:8080,
 * with the server pointed at an LLM stub or a real key). Skipped otherwise.
 */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import App from "./App";

const API = process.env.API_BASE;
const JD = "We need a data analyst skilled in SQL, Power BI and dashboards for operations reporting and KPI tracking.";

describe.skipIf(!API)("ApplyAI UI smoke test", () => {
  beforeAll(async () => {
    await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName: "Jane Doe", city: "Delhi", phone: "99999", email: "jane@example.com", linkedin: "", portfolio: "",
        masterResume: "JANE DOE\nSUMMARY\nBCA graduate who built KPI dashboards in Power BI and wrote SQL for compliance reporting across 3 teams." }),
    });
  });
  afterEach(cleanup);

  it("tailors a resume, saves it to the library and tracker, then reopens it", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/");
    render(<App />);

    await screen.findByText("Tailor for a job");
    await user.type(screen.getByPlaceholderText("Data Analyst"), "Data Analyst");
    await user.click(screen.getByPlaceholderText("Paste the full job description"));
    await user.paste(JD);

    await user.click(screen.getByRole("button", { name: /Tailor my resume/ }));
    await screen.findByText("Overall match", {}, { timeout: 15000 });
    expect(screen.getByText("Tableau")).toBeTruthy(); // keyword ledger shows the gap
    expect(screen.queryByText(/ATS_JSON/)).toBeNull(); // machine-readable block is hidden

    // Save the tailored resume to the library
    await user.click(screen.getByRole("button", { name: /Save to resume library/ }));
    await user.click(screen.getByRole("button", { name: /Save resume/ }));
    expect((await screen.findAllByText(/Saved to your library/)).length).toBeGreaterThan(0);

    // ...and the whole application to the tracker
    await user.click(screen.getByRole("button", { name: /Save to tracker/ }));

    // Library shows it grouped under the job title
    await user.click(screen.getByRole("link", { name: "Resume library" }));
    const heading = await screen.findByRole("heading", { name: /Data Analyst/ });
    expect(heading).toBeTruthy();
    await user.click(within(heading.parentElement!).getByRole("button", { name: /Acme|No company/ }));
    await screen.findByRole("button", { name: /Use as base for a new job/ });
    expect(screen.queryByLabelText("Resume text")).toBeNull(); // preview mode by default
    await user.click(screen.getByRole("tab", { name: "Edit text" }));
    expect((screen.getByLabelText("Resume text") as HTMLTextAreaElement).value).toContain("JANE DOE");

    // Tracker has the application
    await user.click(screen.getAllByRole("link", { name: "Tracker" })[0]); // desktop and mobile navs both render
    await screen.findByText("Data Analyst");
    await waitFor(() => expect(screen.getByText("Applications").nextSibling?.textContent).toBe("1"));

    // Profile loads the master resume
    await user.click(screen.getAllByRole("link", { name: "Profile" })[0]);
    const box = (await screen.findByLabelText("Master resume")) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toContain("JANE DOE"));
  });
});
