import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Workout, WorkoutInput } from "./lib/types";
import { ex, gpxFile, workout } from "./test/fixtures";

const h = vi.hoisted(() => ({
  session: null as unknown,
  auth: {
    getSession: vi.fn(),
    onAuthStateChange: vi.fn(),
    signInWithOAuth: vi.fn(),
    signInWithIdToken: vi.fn(),
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  },
  api: {
    listWorkouts: vi.fn(),
    saveWorkout: vi.fn(),
    deleteWorkout: vi.fn(),
  },
}));

vi.mock("./lib/supabase", () => ({ supabase: { auth: h.auth } }));
vi.mock("./lib/api", () => h.api);

import App from "./App";

let db: Workout[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 18, 10, 0) });
  location.hash = "";
  h.session = { user: { id: "u1" } };
  h.auth.getSession.mockImplementation(async () => ({ data: { session: h.session } }));
  h.auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  h.auth.signInWithOAuth.mockResolvedValue({ error: null });
  h.auth.signOut.mockResolvedValue({ error: null });
  h.auth.signInWithIdToken.mockImplementation(async () => { h.session = { user: { id: "u1" } }; return { error: null }; });
  sessionStorage.clear();
  db = [];
  h.api.listWorkouts.mockImplementation(async () => db.map((w) => ({ ...w })));
  h.api.saveWorkout.mockImplementation(async (w: WorkoutInput) => {
    const id = w.id ?? `new${db.length}`;
    db = [...db.filter((x) => x.id !== id), { ...w, id, createdAt: "2026-12-18T10:00:00Z" }];
    return id;
  });
  h.api.deleteWorkout.mockImplementation(async (id: string) => { db = db.filter((x) => x.id !== id); });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

const setup = async () => {
  const user = userEvent.setup();
  const r = render(<App />);
  return { user, ...r };
};
const ready = () => waitFor(() => expect(screen.queryByText("Loading")).not.toBeInTheDocument());
const lastSaved = (): WorkoutInput => h.api.saveWorkout.mock.calls.at(-1)![0];

describe("sign in", () => {
  it("shows the login screen and starts Google sign-in back to this site", async () => {
    h.session = null;
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));
    expect(h.auth.signInWithOAuth).toHaveBeenCalledWith({ provider: "google", options: { redirectTo: `${location.origin}/` } });
  });

  it("finishes a direct Google sign-in on return, cleans the URL and opens the diary", async () => {
    h.session = null;
    sessionStorage.setItem("wd-google", JSON.stringify({ nonce: "raw-nonce", state: "st8" }));
    location.hash = "#state=st8&id_token=hdr.body.sig&authuser=0";
    await setup();
    expect(await screen.findByText("Your diary is empty")).toBeInTheDocument();
    expect(h.auth.signInWithIdToken).toHaveBeenCalledWith({ provider: "google", token: "hdr.body.sig", nonce: "raw-nonce" });
    expect(location.hash).toBe("");
    expect(screen.getByRole("button", { name: "Diary" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows why a direct Google sign-in failed on the login screen", async () => {
    h.session = null;
    sessionStorage.setItem("wd-google", JSON.stringify({ nonce: "raw-nonce", state: "st8" }));
    location.hash = "#state=forged&id_token=hdr.body.sig";
    await setup();
    expect(await screen.findByText(/please try again from the same tab/)).toBeInTheDocument();
    expect(h.auth.signInWithIdToken).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
  });

  it("shows sign-in errors", async () => {
    h.session = null;
    h.auth.signInWithOAuth.mockResolvedValue({ error: { message: "Provider is not enabled" } });
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByText("Provider is not enabled")).toBeInTheDocument();
  });

  it("dev sign-in signs in as the local dev user, creating it on first use", async () => {
    h.session = null;
    h.auth.signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    h.auth.signUp.mockResolvedValue({ error: null });
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Dev sign-in (local)" }));
    const creds = { email: "dev@workout-diaries.test", password: "local-dev-only" };
    expect(h.auth.signInWithPassword).toHaveBeenCalledWith(creds);
    expect(h.auth.signUp).toHaveBeenCalledWith(creds);
  });

  it("dev sign-in is hidden when Supabase is not local", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://abcdefghijklmnopqrst.supabase.co");
    h.session = null;
    await setup();
    expect(await screen.findByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dev sign-in (local)" })).not.toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it("signs out", async () => {
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(h.auth.signOut).toHaveBeenCalled();
  });
});

describe("diary", () => {
  it("shows an empty diary, then stats and grouped cards", async () => {
    await setup();
    expect(await screen.findByText("Your diary is empty")).toBeInTheDocument();
  });

  it("groups by day and filters by type", async () => {
    db = [
      workout({ id: "r1", type: "running", date: "2026-12-18", distanceKm: 5, timeSec: 1500, title: "River loop", difficulty: 9 }),
      workout({ id: "s1", date: "2026-12-16", exercises: [ex("Squat", { sets: 3, reps: 12, weightKg: 6 })] }),
    ];
    const { user } = await setup();
    expect(await screen.findByText("River loop")).toBeInTheDocument();
    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.getByText("5:00")).toBeInTheDocument(); // pace
    expect(screen.getByText("9/10 · Near max")).toBeInTheDocument();
    expect(document.querySelectorAll(".diff i")).toHaveLength(10);
    expect(document.querySelectorAll(".diff i.on")).toHaveLength(9);
    expect(screen.getByText("3 × 12 · 6 kg")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Running" }));
    expect(screen.queryByText("Squat")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pilates" }));
    expect(screen.getByText("Nothing here yet")).toBeInTheDocument();
  });

  it("shows a load error and retries", async () => {
    h.api.listWorkouts.mockRejectedValueOnce(new Error("Failed to fetch"));
    const { user } = await setup();
    expect(await screen.findByText(/Couldn't load your diary: Failed to fetch/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument());
  });

  it("deletes from the card menu after a second tap", async () => {
    db = [workout({ id: "x", title: "Leg day", exercises: [ex("Squat")] })];
    const { user } = await setup();
    await screen.findByText("Leg day");
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(h.api.deleteWorkout).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Tap again to delete" }));
    expect(h.api.deleteWorkout).toHaveBeenCalledWith("x");
    await waitFor(() => expect(screen.queryByText("Leg day")).not.toBeInTheDocument());
    expect(screen.getByText("Deleted")).toBeInTheDocument();
  });

  it("restores the card when delete fails", async () => {
    db = [workout({ id: "x", title: "Leg day", exercises: [ex("Squat")] })];
    h.api.deleteWorkout.mockRejectedValueOnce(new Error("network down"));
    const { user } = await setup();
    await screen.findByText("Leg day");
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Tap again to delete" }));
    expect(await screen.findByText("network down")).toBeInTheDocument();
    expect(await screen.findByText("Leg day")).toBeInTheDocument();
  });

  it("logs a workout again today as a new manual entry", async () => {
    db = [workout({ id: "x", date: "2026-12-10", title: "Leg day", exercises: [ex("Squat", { sets: 3 })] })];
    const { user } = await setup();
    await screen.findByText("Leg day");
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Log again today" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Log workout" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Date")).toHaveValue("2026-12-18");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(lastSaved()).toMatchObject({ date: "2026-12-18", title: "Leg day", source: "manual", sourceRef: null });
    expect(lastSaved().id).toBeUndefined();
  });
});

describe("composer", () => {
  it("needs at least one exercise, then saves a pasted list", async () => {
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Log a workout" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByText("Add at least one exercise.")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Paste a list" }));
    await user.click(within(dialog).getByPlaceholderText(/3 shoulder press/));
    await user.paste("3 shoulder press 3kg x 18\n2 plank 60s");
    await user.click(within(dialog).getByRole("button", { name: "Add these" }));
    expect(within(dialog).getAllByPlaceholderText(/Exercise, e.g./)).toHaveLength(2);

    await user.click(within(dialog).getByRole("button", { name: "7 · Hard" }));
    expect(within(dialog).getByText("7/10 · Hard")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Duration"), "40");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(lastSaved()).toMatchObject({
      type: "resistance", date: "2026-12-18", timeOfDay: "morning", difficulty: 7, durationMin: 40,
      exercises: [ex("Shoulder press", { sets: 3, reps: 18, weightKg: 3 }), ex("Plank", { sets: 2, durationSec: 60 })],
    });
    expect(screen.getByText("Logged")).toBeInTheDocument();
    expect(await screen.findByText("Shoulder press")).toBeInTheDocument();
  });

  it("adds, edits and removes exercise rows by hand", async () => {
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Log a workout" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "+ Add exercise" }));
    await user.click(within(dialog).getByRole("button", { name: "+ Add exercise" }));
    const [first, second] = within(dialog).getAllByPlaceholderText(/Exercise, e.g./);
    await user.type(first, "Row");
    await user.type(second, "Curl");
    await user.type(within(dialog).getAllByLabelText("reps")[1], "12");
    await user.type(within(dialog).getAllByLabelText("kg")[1], "2.5");
    await user.click(within(dialog).getAllByRole("button", { name: "Remove exercise" })[0]);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved().exercises).toEqual([ex("Curl", { reps: 12, weightKg: 2.5 })]);
  });

  it("logs a run with distance, time and live pace", async () => {
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Log a workout" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Running" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByText("Add distance or time.")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("Distance"), "5");
    await user.type(within(dialog).getByLabelText("m"), "27");
    await user.type(within(dialog).getByLabelText("s"), "30");
    expect(within(dialog).getByText("Pace 5:30 /km")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Evening" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved()).toMatchObject({ type: "running", distanceKm: 5, timeSec: 1650, durationMin: 28, timeOfDay: "evening" });
  });

  it("logs pilates with target areas", async () => {
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Log a workout" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Pilates" }));
    await user.click(within(dialog).getByRole("button", { name: "Core" }));
    await user.click(within(dialog).getByRole("button", { name: "Glutes" }));
    await user.click(within(dialog).getByRole("button", { name: "Core" }));
    await user.type(within(dialog).getByLabelText("Notes"), "  felt strong  ");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved()).toMatchObject({ type: "pilates", pilatesAreas: ["Glutes"], notes: "felt strong" });
  });

  it("edits an existing workout and shows save errors without closing", async () => {
    db = [workout({ id: "x", type: "running", date: "2026-12-17", distanceKm: 5, timeSec: 3725, title: "Long" })];
    h.api.saveWorkout.mockRejectedValueOnce(new Error("new row violates check constraint"));
    const { user } = await setup();
    await screen.findByText("Long");
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Edit workout" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("h")).toHaveValue(1);
    expect(within(dialog).getByLabelText("m")).toHaveValue(2);
    expect(within(dialog).getByLabelText("s")).toHaveValue(5);
    const title = within(dialog).getByLabelText("Title (optional)");
    await user.clear(title);
    await user.type(title, "Longer");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("new row violates check constraint")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeEnabled();

    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(lastSaved()).toMatchObject({ id: "x", title: "Longer", timeSec: 3725 });
    expect(screen.getByText("Updated")).toBeInTheDocument();
  });

  it("deletes from the editor, and reports a failed delete", async () => {
    db = [workout({ id: "x", title: "Leg day", exercises: [ex("Squat")] })];
    h.api.deleteWorkout.mockRejectedValueOnce(new Error("offline"));
    const { user } = await setup();
    await screen.findByText("Leg day");
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete workout" }));
    await user.click(within(dialog).getByRole("button", { name: "Tap again to delete" }));
    expect(await within(dialog).findByText("offline")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Delete workout" }));
    await user.click(within(dialog).getByRole("button", { name: "Tap again to delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText("Leg day")).not.toBeInTheDocument();
  });

  it("closes on Escape, Cancel and a click outside", async () => {
    const { user } = await setup();
    await ready();
    for (const close of [
      () => user.keyboard("{Escape}"),
      () => user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" })),
      () => user.click(document.querySelector(".scrim")!),
    ]) {
      await user.click(screen.getByRole("button", { name: "Log a workout" }));
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(document.body.style.overflow).toBe("hidden");
      await close();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe("");
    }
  });
});

describe("run import", () => {
  const run = (name: string, day: number) => gpxFile(name, [
    [51.5, -0.1, `2026-12-${day}T07:00:00Z`], [51.5, -0.08, `2026-12-${day}T07:10:00Z`],
  ]);

  it("fills the form from one file", async () => {
    const { user, container } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Log a workout" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Running" }));
    await user.upload(container.ownerDocument.querySelector('input[type="file"]') as HTMLInputElement, run("Tempo", 15));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText("Filled from a GPX file.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Distance")).toHaveValue(1.38);
    expect(within(dialog).getByLabelText("Date")).toHaveValue("2026-12-15");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved()).toMatchObject({ title: "Tempo", timeSec: 600, durationMin: 10, source: "gpx", sourceRef: "gpx:2026-12-15T07:00:00.000Z" });
  });

  it("adds several files at once, skipping runs already logged, duplicates and bad files", async () => {
    db = [workout({ id: "old", type: "running", date: "2026-12-14", distanceKm: 1, source: "gpx", sourceRef: "gpx:2026-12-14T07:00:00.000Z" })];
    const { user, container } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Log a workout" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Running" }));
    const bad = new File(["<gpx"], "broken.gpx");
    await user.upload(container.ownerDocument.querySelector('input[type="file"]') as HTMLInputElement,
      [run("A", 14), run("B", 15), run("B again", 15), run("C", 16), bad]);
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText(/broken.gpx: Not a valid/)).toBeInTheDocument();
    expect(within(dialog).getByText(/already logged/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Add 2 new runs" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(h.api.saveWorkout.mock.calls.map(([w]) => w.sourceRef)).toEqual(["gpx:2026-12-16T07:00:00.000Z", "gpx:2026-12-15T07:00:00.000Z"]);
    expect(screen.getByText("Added 2 runs")).toBeInTheDocument();
  });

  it("reloads after a partial failure so saved runs are not imported twice", async () => {
    let n = 0;
    h.api.saveWorkout.mockImplementation(async (w: WorkoutInput) => {
      if (++n === 2) throw new Error("timeout");
      db = [...db, { ...w, id: `n${n}`, createdAt: "" }];
      return `n${n}`;
    });
    const { user, container } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Log a workout" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Running" }));
    await user.upload(container.ownerDocument.querySelector('input[type="file"]') as HTMLInputElement, [run("A", 14), run("B", 15)]);
    const dialog = screen.getByRole("dialog");
    await user.click(await within(dialog).findByRole("button", { name: "Add 2 new runs" }));
    expect(await within(dialog).findByText("timeout")).toBeInTheDocument();
    expect(await within(dialog).findByRole("button", { name: "Add 1 new run" })).toBeInTheDocument();
  });
});

describe("calendar", () => {
  it("shows the month, the selected day and logs on a rest day", async () => {
    db = [workout({ id: "a", date: "2026-12-18", title: "Today lift", exercises: [ex("Squat")] }),
          workout({ id: "b", type: "pilates", date: "2026-11-20", title: "Nov pilates" })];
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Calendar" }));
    expect(location.hash).toBe("#calendar");
    expect(screen.getByRole("heading", { name: "Dec 2026" })).toBeInTheDocument();
    expect(screen.getByText("Today lift")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fri, 18 Dec, 1 workouts" })).toHaveClass("today", "sel");

    await user.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByRole("heading", { name: "Nov 2026" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fri, 20 Nov, 1 workouts" }));
    expect(screen.getByText("Nov pilates")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sat, 21 Nov, 0 workouts" }));
    await user.click(within(screen.getByText(/Rest day/)).getByRole("button", { name: "Log a workout" }));
    expect(within(screen.getByRole("dialog")).getByLabelText("Date")).toHaveValue("2026-11-21");
  });

  it("opens on the hash view", async () => {
    location.hash = "#trends";
    await setup();
    expect(await screen.findByRole("group", { name: "Group by" })).toBeInTheDocument();
  });
});

describe("trends", () => {
  it("charts exercises with numbers and lists the rest", async () => {
    db = [
      workout({ date: "2026-12-10", exercises: [ex("Bicep curl", { sets: 3, reps: 12, weightKg: 3 }), ex("Superman")] }),
      workout({ date: "2026-12-14", exercises: [ex("Bicep curls", { sets: 3, reps: 16, weightKg: 3 })] }),
      workout({ type: "running", date: "2026-12-12", distanceKm: 5, timeSec: 1800 }),
      workout({ type: "running", date: "2026-12-16", distanceKm: 6, timeSec: 1800 }),
    ];
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Trends" }));
    expect(screen.getByRole("heading", { name: "Bicep curls" })).toBeInTheDocument();
    expect(screen.getByText("Up from 12 reps to 16 reps (+33%) since Thu, 10 Dec.")).toBeInTheDocument();
    expect(screen.getByText("Superman")).toBeInTheDocument();

    const panel = screen.getByRole("heading", { name: "Bicep curls" }).closest(".panel") as HTMLElement;
    await user.click(within(panel).getByRole("button", { name: "Volume" }));
    expect(within(panel).getByText(/Up from 108 kg to 144 kg/)).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Show as table" }));
    expect(within(panel).getByRole("table")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "By week" }));
    await user.click(within(screen.getByRole("group", { name: "Workout type" })).getByRole("button", { name: "Running" }));
    expect(screen.getByRole("heading", { name: "Average pace" })).toBeInTheDocument();
    expect(screen.getByText("Up from 6:00 /km to 5:00 /km since Week of 7 Dec.")).toBeInTheDocument();

    await user.click(within(screen.getByRole("group", { name: "Workout type" })).getByRole("button", { name: "Pilates" }));
    expect(screen.getByText("No pilates sessions yet.")).toBeInTheDocument();
  });
});
