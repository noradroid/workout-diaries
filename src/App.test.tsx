import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act as reactAct, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Activity, PlanItem, Workout, WorkoutInput } from "./lib/types";
import { act, ex, runAct, workout } from "./test/fixtures";
import * as local from "./lib/localStore";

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
    listPlan: vi.fn(),
    updatePlanItem: vi.fn(),
    removeFromPlan: vi.fn(),
    savePlanItems: vi.fn(),
  },
}));

vi.mock("./lib/supabase", () => ({ supabase: { auth: h.auth } }));
vi.mock("./lib/api", () => h.api);

import App from "./App";

let db: Workout[] = [];
let plan: PlanItem[] = [];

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
  localStorage.clear();
  db = [];
  h.api.listWorkouts.mockImplementation(async () => db.map((w) => ({ ...w })));
  h.api.saveWorkout.mockImplementation(async (w: WorkoutInput) => {
    const id = w.id ?? `new${db.length}`;
    db = [...db.filter((x) => x.id !== id), { ...w, id, createdAt: "2026-12-18T10:00:00Z" }];
    return id;
  });
  h.api.deleteWorkout.mockImplementation(async (id: string) => { db = db.filter((x) => x.id !== id); });
  plan = [];
  h.api.listPlan.mockImplementation(async () => plan.map((p) => ({ ...p })));
  h.api.savePlanItems.mockImplementation(async (items: PlanItem[]) => { plan = [...plan.filter((p) => !items.some((i) => i.id === p.id)), ...items]; });
  h.api.updatePlanItem.mockImplementation(async (id: string, activity: Activity) => { plan = plan.map((p) => (p.id === id ? { ...p, activity } : p)); });
  h.api.removeFromPlan.mockImplementation(async (ids: string[]) => { plan = plan.filter((p) => !ids.includes(p.id)); });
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
    expect(screen.getByRole("button", { name: "Diary" })).toHaveAttribute("aria-current", "page");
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

describe("without an account", () => {
  const A = { id: "u1", email: "a@example.test" };
  const B = { id: "u2", email: "b@example.test" };
  /** Makes auth behave: sign-in and sign-out reach the app through onAuthStateChange. */
  const liveAuth = () => {
    let notify: (e: string, s: unknown) => void = () => {};
    h.auth.onAuthStateChange.mockImplementation((cb) => { notify = cb; return { data: { subscription: { unsubscribe: vi.fn() } } }; });
    h.auth.signOut.mockImplementation(async () => { h.session = null; notify("SIGNED_OUT", null); return { error: null }; });
    return (user: unknown) => reactAct(() => { h.session = { user }; notify("SIGNED_IN", h.session); });
  };
  const log = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    const dialog = await openComposer(user);
    await user.click(within(dialog).getByRole("button", { name: "Paste a list" }));
    await user.type(within(dialog).getByRole("textbox", { name: "Workout as text" }), `3 ${name} x 10`);
    await user.click(within(dialog).getByRole("button", { name: "Add these" }));
    await user.click(saveButton(dialog));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  };
  const stored = () => JSON.parse(localStorage.getItem("wd-local") ?? "null");
  const belongsTo = (owner: unknown, ...ws: Workout[]) =>
    localStorage.setItem("wd-local", JSON.stringify({ owner, workouts: ws, plan: [], changed: [], deletedWorkouts: [], deletedPlan: [] }));

  it("logs on this device, survives a reload, then saves to the account on sign-in", async () => {
    h.session = null;
    let signIn = liveAuth();
    const { user, unmount } = await setup();
    await user.click(await screen.findByRole("button", { name: "Use without signing in" }));
    expect(await screen.findByText(/Saved on this device only/)).toBeInTheDocument();
    await log(user, "squat");
    expect(h.api.saveWorkout).not.toHaveBeenCalled();
    expect(stored().workouts).toHaveLength(1);

    unmount();
    signIn = liveAuth();
    render(<App />);
    expect(await screen.findByText("1 session")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    signIn(A);
    expect(await screen.findByText("1 workout saved to your account")).toBeInTheDocument();
    expect(db).toHaveLength(1);
    await waitFor(() => expect(stored()).toMatchObject({ owner: A, changed: [], workouts: [{ id: db[0].id }] }));
  });

  it("keeps the latest diary after signing out and syncs changes on the next sign-in", async () => {
    h.session = { user: A };
    const signIn = liveAuth();
    db = [workout({ id: "x", title: "Leg day", activities: [ex("Squat")] })];
    const { user } = await setup();
    await screen.findByRole("button", { name: "Leg day" });
    db = [{ ...db[0], title: "Renamed on another device" }];
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText(/will sync when you sign in again as a@example.test/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Renamed on another device" })).toBeInTheDocument();

    await log(user, "bench press");
    expect(db).toHaveLength(1);
    signIn(A);
    expect(await screen.findByText("1 workout saved to your account")).toBeInTheDocument();
    expect(db).toHaveLength(2);
  });

  it("asks before removing another account's diary, and signing out keeps it", async () => {
    belongsTo(A, workout({ title: "Leg day", activities: [ex("Squat")] }));
    h.session = { user: B };
    liveAuth();
    const { user } = await setup();
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent(/\(1 workout\) belongs to a@example.test, not b@example.test/);
    expect(ask).toHaveFocus();
    expect(stored().owner).toEqual(A);
    expect(h.api.listWorkouts).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole("button", { name: "Sign out and keep it" }));
    expect(await screen.findByRole("button", { name: "Leg day" })).toBeInTheDocument();
    expect(stored().owner).toEqual(A);
  });

  it("shows each difference on its own page and saves only after the last", async () => {
    h.session = { user: A };
    const signIn = liveAuth();
    db = [
      workout({ id: "x", title: "Leg day", activities: [ex("Squat", { sets: 3, reps: 10, weightKg: 20 })] }),
      workout({ id: "y", title: "Old run", date: "2026-12-10", activities: [runAct(5, 1500)] }),
    ];
    const { user } = await setup();
    await screen.findByRole("button", { name: "Leg day" });
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await screen.findByText(/will sync when you sign in again/);
    // Both edited on this device while signed out...
    const edit = async (id: string, p: Partial<Workout>) => {
      const { createdAt: _c, ...w } = local.readLocal()!.workouts.find((x) => x.id === id)!;
      await local.saveWorkout({ ...w, ...p });
    };
    await edit("x", { activities: [ex("Squat", { sets: 3, reps: 12, weightKg: 20 })] });
    await edit("y", { title: "Old run, edited" });
    // ...and changed on another device: x heavier, y deleted.
    db = [{ ...db[0], activities: [ex("Squat", { sets: 3, reps: 10, weightKg: 25 })] }];
    signIn(A);

    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("1 of 2");
    expect(ask).toHaveTextContent("edited both on this device and in your account");
    expect(within(ask).getByRole("heading")).toHaveFocus();
    expect(within(ask).getByRole("row", { name: "Squat 3 × 12 · 20 kg 3 × 10 · 25 kg" })).toBeInTheDocument();
    expect(within(ask).getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(within(ask).getByRole("radio", { name: "Use this device's version" }));
    await user.click(within(ask).getByRole("button", { name: "Next" }));

    expect(ask).toHaveTextContent("2 of 2");
    expect(ask).toHaveTextContent("This workout was deleted from your account");
    await user.click(within(ask).getByRole("button", { name: "Back" }));
    expect(within(ask).getByRole("radio", { name: "Use this device's version" })).toBeChecked();
    await user.click(within(ask).getByRole("button", { name: "Next" }));
    await user.click(within(ask).getByRole("radio", { name: "Leave it deleted" }));
    expect(h.api.saveWorkout).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole("button", { name: "Save choices" }));

    expect(await screen.findByText("1 workout saved to your account")).toBeInTheDocument();
    expect(db).toMatchObject([{ id: "x", activities: [{ reps: 12, weightKg: 20 }] }]);
  });

  it("takes the account's diary as it is when nothing was changed on this device", async () => {
    h.session = { user: A };
    const signIn = liveAuth();
    db = [workout({ id: "x", title: "Leg day", activities: [ex("Squat")] }), workout({ id: "y", title: "Old run", activities: [runAct(5, 1500)] })];
    const { user } = await setup();
    await screen.findByRole("button", { name: "Leg day" });
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await screen.findByText(/will sync when you sign in again/);
    db = [{ ...db[0], title: "Renamed elsewhere" }]; // on another device: renamed one, deleted the other
    signIn(A);
    expect(await screen.findByRole("button", { name: "Renamed elsewhere" })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Old run" })).not.toBeInTheDocument();
    expect(h.api.saveWorkout).not.toHaveBeenCalled();
    await waitFor(() => expect(stored().workouts).toMatchObject([{ id: "x", title: "Renamed elsewhere" }]));
  });

  it("can decide later: signing out keeps the diary as it is", async () => {
    localStorage.setItem("wd-local", JSON.stringify({ owner: A, workouts: [workout({ id: "x", title: "Here", activities: [ex("Squat")] })], plan: [], changed: ["x"] }));
    db = [workout({ id: "x", title: "There", activities: [ex("Squat")] })];
    h.session = { user: A };
    liveAuth();
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Sign out and decide later" }));
    expect(await screen.findByRole("button", { name: "Here" })).toBeInTheDocument();
    expect(stored().changed).toEqual(["x"]);
    expect(h.api.saveWorkout).not.toHaveBeenCalled();
  });

  it("adds another account's diary to this one after a second tap", async () => {
    belongsTo(A, workout({ title: "Leg day", activities: [ex("Squat")] }));
    h.session = { user: B };
    db = [workout({ title: "B's run", activities: [runAct(5, 1500)] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Add it to my account" }));
    expect(h.api.saveWorkout).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Tap again to add it to b@example.test" }));
    expect(await screen.findByRole("button", { name: "Leg day" })).toBeInTheDocument();
    expect(db.map((w) => w.title).sort()).toEqual(["B's run", "Leg day"]);
  });

  it("removes another account's diary only when told to", async () => {
    belongsTo(A, workout({ title: "Leg day", activities: [ex("Squat")] }));
    h.session = { user: B };
    db = [workout({ title: "B's run", activities: [runAct(5, 1500)] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Remove it and continue" }));
    expect(stored().owner).toEqual(A);
    await user.click(screen.getByRole("button", { name: "Tap again to remove it for good" }));
    expect(await screen.findByRole("button", { name: "B's run" })).toBeInTheDocument();
    expect(h.api.saveWorkout).not.toHaveBeenCalled();
    await waitFor(() => expect(stored()).toMatchObject({ owner: B, workouts: [{ title: "B's run" }] }));
  });

  it("overwrites the account after a second tap", async () => {
    belongsTo(A, workout({ title: "Leg day", activities: [ex("Squat")] }));
    h.session = { user: B };
    db = [workout({ title: "B's run", activities: [runAct(5, 1500)] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Overwrite my account with it" }));
    expect(h.api.saveWorkout).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Tap again to replace everything in b@example.test" }));
    expect(await screen.findByRole("button", { name: "Leg day" })).toBeInTheDocument();
    expect(db.map((w) => w.title)).toEqual(["Leg day"]);
  });

  it("offers to retry when saving to the account fails", async () => {
    localStorage.setItem("wd-local", JSON.stringify({ owner: null, workouts: [workout({ id: "g", title: "Leg day", activities: [ex("Squat")] })], plan: [], changed: ["g"] }));
    h.session = { user: A };
    h.api.saveWorkout.mockRejectedValueOnce(new Error("Failed to fetch"));
    const { user } = await setup();
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Failed to fetch");
    expect(stored().workouts).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Leg day" })).toBeInTheDocument();
    expect(db).toHaveLength(1);
  });

  it("mentions queued exercises when asking", async () => {
    localStorage.setItem("wd-local", JSON.stringify({ owner: A, workouts: [], plan: [{ id: "p", createdAt: "", activity: ex("Squat") }] }));
    h.session = { user: B };
    await setup();
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("(0 workouts and 1 queued exercise)");
  });

  it("keeps an open draft when sign-in arrives, then syncs it", async () => {
    h.session = null;
    const signIn = liveAuth();
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Use without signing in" }));
    await screen.findByText("Your diary is empty");
    const dialog = await openComposer(user);
    await user.click(within(dialog).getByRole("button", { name: "Paste a list" }));
    await user.type(within(dialog).getByRole("textbox", { name: "Workout as text" }), "3 squat x 10");
    signIn(A);
    await user.click(within(dialog).getByRole("button", { name: "Add these" }));
    await user.click(saveButton(dialog));
    expect(await screen.findByText("1 workout saved to your account")).toBeInTheDocument();
    expect(db).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("does not empty the device's next-workout list when the account's fails to load", async () => {
    const plan = [{ id: "p", createdAt: "", activity: ex("Squat") }];
    localStorage.setItem("wd-local", JSON.stringify({ owner: A, workouts: [], plan }));
    h.session = { user: A };
    db = [workout({ title: "Leg day", activities: [ex("Squat")] })];
    h.api.listPlan.mockRejectedValue(new Error("offline"));
    await setup();
    await screen.findByRole("button", { name: "Leg day" });
    await waitFor(() => expect(stored().workouts).toHaveLength(1));
    expect(stored().plan).toEqual(plan);
  });

  it("stays signed in and says so when signing out fails", async () => {
    h.session = { user: A };
    h.auth.signOut.mockResolvedValue({ error: { message: "Failed to fetch" } });
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("Couldn't sign out: Failed to fetch")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
  });

  it("can be chosen again after the device diary is gone", async () => {
    h.session = null;
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Use without signing in" }));
    await user.click(await screen.findByRole("button", { name: "Sign in" }));
    localStorage.clear();
    await user.click(screen.getByRole("button", { name: "Back to your diary" }));
    expect(await screen.findByText("Your diary is empty")).toBeInTheDocument();
  });
});

const openComposer = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Log a workout" }));
  return screen.getByRole("dialog");
};
/** Picks a type on the empty box, adding a box first if there is none. Returns that box. */
const addBox = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, type: "Run" | "Strength" | "Pilates") => {
  if (!dialog.querySelector(".act.untyped")) await user.click(within(dialog).getByRole("button", { name: "+ Add activity" }));
  const box = dialog.querySelector(".act.untyped") as HTMLElement;
  await user.click(within(box).getByRole("button", { name: type }));
  return box;
};
const addLift = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, text: string) => {
  const box = await addBox(user, dialog, "Strength");
  await user.type(within(box).getByPlaceholderText(/^Exercise/), text);
  return box;
};
const saveButton = (dialog: HTMLElement) => within(dialog).getByRole("button", { name: /^Save workout|^Add an activity/ });

describe("diary", () => {
  it("shows an empty diary", async () => {
    await setup();
    expect(await screen.findByText("Your diary is empty")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Muscles to work on" })).not.toBeInTheDocument();
  });

  it("hints at muscles not trained lately and queues a suggestion for the next workout", async () => {
    db = [
      workout({ id: "a", date: "2026-12-17", activities: [ex("Bicep curl", { sets: 3, reps: 12, weightKg: 3 })] }),
      workout({ id: "b", date: "2026-12-08", activities: [ex("Shoulder press", { sets: 3, reps: 18, weightKg: 3 })] }),
    ];
    const { user } = await setup();
    const hints = await screen.findByRole("region", { name: "Muscles to work on" });
    expect(within(hints).getByText("Front delts")).toBeInTheDocument();
    expect(within(hints).getByText("10 days ago")).toBeInTheDocument();
    expect(within(hints).queryByText("Biceps")).not.toBeInTheDocument();
    expect(within(hints).getAllByText("not trained yet")).toHaveLength(2);

    await user.click(within(hints).getByRole("button", { name: /Show all 19/ }));
    expect(within(hints).getByText("Calves")).toBeInTheDocument();

    await user.click(within(hints).getByRole("button", { name: "+ Shoulder press" }));
    expect(h.api.savePlanItems).toHaveBeenCalledWith([expect.objectContaining({ activity: expect.objectContaining({ name: "Shoulder press", sets: 3, reps: 18, weightKg: 3 }) })]);
    const queuedId = plan[0].id;
    expect(await screen.findByText("Shoulder press added to next workout")).toBeInTheDocument();
    const next = screen.getByRole("region", { name: "Next workout" });
    expect(within(next).getByText("1 exercise to do")).toBeInTheDocument();

    await user.click(within(hints).getByRole("button", { name: "+ Shoulder press" }));
    expect(h.api.savePlanItems).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Already in your next workout")).toBeInTheDocument();

    await user.click(within(next).getByRole("button", { name: "Start" }));
    for (const n of [1, 2, 3]) await user.click(screen.getByRole("button", { name: `Log set ${n}` }));
    await user.click(screen.getByRole("button", { name: "Finish workout" }));
    await user.click(within(screen.getByRole("dialog", { name: "Finish workout" })).getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(lastSaved().activities).toMatchObject([{ name: "Shoulder press", sets: 3, reps: 18, weightKg: 3 }]);
    expect(h.api.removeFromPlan).toHaveBeenCalledWith([queuedId]);
    expect(screen.queryByRole("region", { name: "Next workout" })).not.toBeInTheDocument();
  });

  it("turns the muscle hints off in Settings, and remembers it", async () => {
    db = [workout({ id: "b", date: "2026-12-08", activities: [ex("Shoulder press", { sets: 3 })] })];
    const { user, unmount } = await setup();
    await screen.findByRole("region", { name: "Muscles to work on" });
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await user.click(screen.getByRole("switch", { name: "Muscles to work on" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Muscles to work on" })).not.toBeInTheDocument();
    unmount();
    render(<App />);
    await screen.findByRole("region", { name: "This week" });
    expect(screen.queryByRole("region", { name: "Muscles to work on" })).not.toBeInTheDocument();
  });

  it("does not hint at muscles for someone who only runs", async () => {
    db = [workout({ id: "r", date: "2026-12-01", activities: [runAct(5, 1500)] })];
    await setup();
    await screen.findByRole("region", { name: "This week" });
    expect(screen.queryByRole("region", { name: "Muscles to work on" })).not.toBeInTheDocument();
  });

  it("groups by week, leads cards with a headline and filters by the types logged", async () => {
    db = [
      workout({ id: "r1", date: "2026-12-18", title: "River loop", difficulty: 9, activities: [runAct(5, 1500)] }),
      workout({ id: "s1", date: "2026-12-16", activities: [ex("Squat", { sets: 3, reps: 12, weightKg: 6 })] }),
      workout({ id: "m1", date: "2026-12-15", title: "Brick", activities: [runAct(2, 600), ex("Plank", { sets: 2, durationSec: 60 })] }),
      workout({ id: "o1", date: "2026-12-03", activities: [runAct(3, 1000)] }),
    ];
    const { user } = await setup();
    expect(await screen.findByRole("button", { name: "River loop" })).toBeInTheDocument();

    const week = screen.getByRole("region", { name: "This week" });
    expect(within(week).getByText("7 km")).toBeInTheDocument();
    expect(within(week).getByText("▲ 7 km")).toBeInTheDocument();
    expect(within(week).getByText("5 sets")).toBeInTheDocument();
    expect(screen.getByText("3 sessions · 35m · 7 km")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "30 Nov – 6 Dec" })).toBeInTheDocument();
    expect(screen.getByText("Today · Fri, 18 Dec")).toBeInTheDocument();

    const river = screen.getByRole("button", { name: "River loop" }).closest("article") as HTMLElement;
    expect(within(river).getByText("25:00")).toBeInTheDocument();
    expect(within(river).getByText("very hard")).toBeInTheDocument();
    const legs = screen.getByRole("button", { name: "Legs" }).closest("article") as HTMLElement;
    expect(within(legs).getByText("3 × 12")).toBeInTheDocument();
    expect(within(legs).getByText("6 kg")).toBeInTheDocument();
    expect(within(legs).getByText("Quads")).toBeInTheDocument();
    const brick = screen.getByRole("button", { name: "Brick" }).closest("article") as HTMLElement;
    expect(within(brick).getByText(/Running \+ Strength · Evening/)).toBeInTheDocument();
    expect(within(river).queryByLabelText("Muscles worked")).not.toBeInTheDocument();

    const filters = screen.getByRole("group", { name: "Filter by type" });
    expect(within(filters).queryByRole("button", { name: "Pilates" })).not.toBeInTheDocument();
    await user.click(within(filters).getByRole("button", { name: "Running" }));
    expect(screen.queryByRole("button", { name: "Legs" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Brick" })).toBeInTheDocument();
    await user.click(within(filters).getByRole("button", { name: "Strength" }));
    expect(screen.queryByRole("button", { name: "River loop" })).not.toBeInTheDocument();
  });

  it("hides the type filter when only one type is logged", async () => {
    db = [workout({ title: "Leg day", activities: [ex("Squat")] })];
    await setup();
    await screen.findByRole("button", { name: "Leg day" });
    expect(screen.queryByRole("group", { name: "Filter by type" })).not.toBeInTheDocument();
  });

  it("still loads the diary when the next-workout list fails", async () => {
    db = [workout({ title: "Leg day", activities: [ex("Squat")] })];
    h.api.listPlan.mockRejectedValue(new Error("relation does not exist"));
    await setup();
    expect(await screen.findByRole("button", { name: "Leg day" })).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument();
  });

  it("changes amounts on a queued exercise and removes it", async () => {
    db = [workout({ title: "Leg day", activities: [ex("Squat")] })];
    plan = [{ id: "p1", activity: ex("Squat", { sets: 3, reps: 10 }), createdAt: "" }];
    const { user } = await setup();
    const next = await screen.findByRole("region", { name: "Next workout" });
    await user.click(within(next).getByRole("button", { name: /^Squat/ }));
    await user.click(within(next).getByRole("button", { name: "More sets" }));
    await user.click(within(next).getByRole("button", { name: "Done" }));
    expect(h.api.updatePlanItem).toHaveBeenCalledWith("p1", expect.objectContaining({ sets: 4, reps: 10 }));
    await user.click(within(next).getByRole("button", { name: "Remove Squat" }));
    expect(h.api.removeFromPlan).toHaveBeenCalledWith(["p1"]);
    expect(screen.queryByRole("region", { name: "Next workout" })).not.toBeInTheDocument();
  });

  it("adds an exercise to the next workout from the detail", async () => {
    db = [workout({ id: "x", title: "Leg day", activities: [ex("Squat", { sets: 3, reps: 10 })] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Leg day" }));
    await user.click(screen.getByRole("button", { name: "Add Squat to your next workout" }));
    expect(h.api.savePlanItems).toHaveBeenCalledWith([expect.objectContaining({ activity: expect.objectContaining({ name: "Squat", sets: 3, reps: 10 }) })]);
    expect(await screen.findByRole("button", { name: "Squat is in your next workout" })).toBeDisabled();
  });

  it("shows a queued exercise before it is saved, and removes it only after", async () => {
    db = [workout({ id: "x", title: "Leg day", activities: [ex("Squat")] })];
    let saved = () => {};
    h.api.savePlanItems.mockImplementation((items: PlanItem[]) => new Promise<void>((r) => { saved = () => { plan = [...plan, ...items]; r(); }; }));
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Leg day" }));
    await user.click(screen.getByRole("button", { name: "Add Squat to your next workout" }));
    expect(screen.getByRole("button", { name: "Squat is in your next workout" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Diary" }));
    await user.click(screen.getByRole("button", { name: "Remove Squat" }));
    expect(screen.queryByRole("region", { name: "Next workout" })).not.toBeInTheDocument();
    expect(h.api.removeFromPlan).not.toHaveBeenCalled();
    await reactAct(async () => saved());
    await waitFor(() => expect(h.api.removeFromPlan).toHaveBeenCalledTimes(1));
    expect(plan).toEqual([]);
  });

  it("takes a queued exercise back off the list when it can't be saved", async () => {
    db = [workout({ id: "x", title: "Leg day", activities: [ex("Squat")] })];
    h.api.savePlanItems.mockRejectedValue(new Error("offline"));
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Leg day" }));
    await user.click(screen.getByRole("button", { name: "Add Squat to your next workout" }));
    expect(await screen.findByText("offline")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Squat to your next workout" })).toBeEnabled();
  });

  it("shows a load error and retries", async () => {
    h.api.listWorkouts.mockRejectedValueOnce(new Error("Failed to fetch"));
    const { user } = await setup();
    expect(await screen.findByText(/Couldn't load your diary: Failed to fetch/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument());
  });

  it("opens a workout's detail: muscles, last time, notes, then back", async () => {
    db = [
      workout({ id: "old", date: "2026-12-10", activities: [ex("Squat", { sets: 3, reps: 10, weightKg: 8 })] }),
      workout({ id: "x", title: "Leg day", notes: "Felt strong", difficulty: 7, activities: [ex("Squat", { sets: 3, reps: 12, weightKg: 8 })] }),
    ];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Leg day" }));
    expect(location.hash).toBe("#w/x");
    expect(screen.getByRole("heading", { level: 1, name: "Leg day" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Muscles worked" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Front: Quads 3 sets/ })).toBeInTheDocument();
    expect(screen.getByText("Previous time: 3 × 10 · 8 kg · Thu, 10 Dec")).toBeInTheDocument();
    expect(screen.getByText("▲ 6 reps")).toBeInTheDocument();
    expect(screen.getByText("Felt strong")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log a workout" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(location.hash).toBe("");
    expect(screen.getByRole("button", { name: "Leg day" })).toBeInTheDocument();
  });

  it("shows the muscles a run works, without set counts", async () => {
    db = [workout({ id: "r", title: "Easy run", activities: [runAct(5, 1500)] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Easy run" }));
    expect(screen.getByRole("heading", { level: 1, name: "Easy run" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Muscles worked" })).toBeInTheDocument();
    expect(screen.getByText(/^Also worked by runs or pilates: Quads, Hamstrings/)).toBeInTheDocument();
  });

  it("shows no muscles when none are known", async () => {
    db = [workout({ id: "m", title: "Odd one", activities: [ex("Mystery move")] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Odd one" }));
    expect(screen.queryByRole("heading", { name: "Muscles worked" })).not.toBeInTheDocument();
  });

  it("opens a workout straight from its link", async () => {
    db = [workout({ id: "x", title: "Leg day", activities: [ex("Squat")] })];
    location.hash = "#w/x";
    await setup();
    expect(await screen.findByRole("heading", { level: 1, name: "Leg day" })).toBeInTheDocument();
  });

  it("deletes from the detail after a second tap", async () => {
    db = [workout({ id: "x", title: "Leg day", activities: [ex("Squat")] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Leg day" }));
    await user.click(screen.getByRole("button", { name: "Delete workout" }));
    expect(h.api.deleteWorkout).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Tap again to delete" }));
    expect(h.api.deleteWorkout).toHaveBeenCalledWith("x");
    await waitFor(() => expect(screen.queryByText("Leg day")).not.toBeInTheDocument());
    expect(screen.getByText("Deleted")).toBeInTheDocument();
    expect(location.hash).toBe("");
  });

  it("restores the card when delete fails", async () => {
    db = [workout({ id: "x", title: "Leg day", activities: [ex("Squat")] })];
    h.api.deleteWorkout.mockRejectedValueOnce(new Error("network down"));
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Leg day" }));
    await user.click(screen.getByRole("button", { name: "Delete workout" }));
    await user.click(screen.getByRole("button", { name: "Tap again to delete" }));
    expect(await screen.findByText("network down")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Leg day" })).toBeInTheDocument();
  });

  it("does a workout again today as a new manual entry", async () => {
    db = [workout({ id: "x", date: "2026-12-10", title: "Leg day", source: "gpx", sourceRef: "gpx:old", activities: [ex("Squat", { sets: 3 })] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Leg day" }));
    await user.click(screen.getByRole("button", { name: "Do again today" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Log workout" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByRole("button", { name: "Morning" })).toHaveAttribute("aria-pressed", "true");
    await user.click(saveButton(dialog));
    expect(lastSaved()).toMatchObject({ date: "2026-12-18", timeOfDay: "morning", title: "Leg day", source: "manual", sourceRef: null });
    expect(lastSaved().activities).toMatchObject([{ name: "Squat", sets: 3 }]);
    expect(lastSaved().id).toBeUndefined();
  });
});

describe("workout in progress", () => {
  const item = (name: string) => screen.getByRole("region", { name });
  const click = (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  const planned = () => { plan = [ex("Squat", { sets: 2, reps: 10, weightKg: 20 }), ex("Plank", { sets: 1, durationSec: 30 })].map((activity, i) => ({ id: `p${i}`, activity, createdAt: "" })); };

  it("logs sets as they happen, reopens after a reload and saves only what was done", async () => {
    planned();
    const { user, unmount } = await setup();
    await screen.findByRole("region", { name: "Next workout" });
    await click(user, "Start");
    await click(user, "Log set 1");
    expect(item("Squat")).toHaveTextContent("1 of 2 sets");
    expect(h.api.saveWorkout).not.toHaveBeenCalled();

    unmount();
    location.hash = "";
    render(<App />);
    expect(await screen.findByRole("button", { name: /^Set 1, 10 reps · 20 kg/ })).toBeInTheDocument();
    await user.click(within(item("Squat")).getByRole("button", { name: "Less reps" }));
    await click(user, "Log set 2");
    expect(item("Squat")).toHaveTextContent("2 of 2 sets"); // stays open until completed
    expect(screen.getByRole("button", { name: "Log another set" })).toBeInTheDocument();
    await click(user, "Log another set");
    await click(user, /^Set 3/);
    await click(user, "Remove set 3");
    await click(user, "Complete");
    expect(screen.queryByRole("button", { name: "Complete" })).not.toBeInTheDocument();
    expect(within(item("Plank")).getByRole("button", { name: "Log set 1" })).toBeInTheDocument(); // the next one opened

    await click(user, "Diary");
    const card = await screen.findByRole("region", { name: "Workout in progress" });
    expect(card).toHaveTextContent("1 of 2 activities done · 2 sets logged");
    expect(screen.queryByRole("region", { name: "Next workout" })).not.toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Continue" }));

    await click(user, "Finish workout");
    const sheet = screen.getByRole("dialog", { name: "Finish workout" });
    expect(within(sheet).queryByRole("button", { name: "Delete workout" })).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: /^7 / }));
    await user.click(within(sheet).getByRole("button", { name: /^Save/ }));
    expect(await screen.findByText("Workout saved")).toBeInTheDocument();
    expect(lastSaved()).toMatchObject({ date: "2026-12-18", difficulty: 7, activities: [{ sets: 1, reps: 10 }, { sets: 1, reps: 9 }] });
    expect(h.api.removeFromPlan).toHaveBeenCalledWith(["p0"]);
    expect(within(await screen.findByRole("region", { name: "Next workout" })).getByText("Plank")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Workout in progress" })).not.toBeInTheDocument();
  });

  it("starts empty, adds activities on the way, and lets a logged set be changed or removed", async () => {
    const { user } = await setup();
    await ready();
    await click(user, "Start workout");
    expect(screen.getByRole("button", { name: "Log something to finish" })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Exercise" }), "row{Enter}");
    await user.type(within(item("Row")).getByLabelText("reps"), "12");
    await click(user, "Log set 1");
    await click(user, "Log another set");
    await click(user, /^Set 1/);
    await user.click(within(item("Row")).getByRole("button", { name: "More reps" }));
    expect(screen.getByRole("button", { name: /^Set 1, 13 reps/ })).toBeInTheDocument();
    await click(user, /^Set 2/);
    await click(user, "Remove set 2");

    await click(user, "+ Add activity");
    await click(user, "Run");
    await user.type(within(item("Run")).getByLabelText("km"), "5");
    await click(user, "Finish workout");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Save/ }));
    await screen.findByText("Workout saved");
    expect(lastSaved().activities).toMatchObject([{ name: "Row", sets: 1, reps: 13 }, { name: "Run", distanceKm: 5 }]);
  });

  it("keeps everything when saving fails or finishing is called off", async () => {
    planned();
    const { user } = await setup();
    await screen.findByRole("region", { name: "Next workout" });
    await click(user, "Start");
    await click(user, "Log set 1");
    await click(user, "Finish workout");
    h.api.saveWorkout.mockRejectedValueOnce(new Error("Failed to fetch"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Save/ }));
    expect(await screen.findByText("Failed to fetch")).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Back" }));
    expect(item("Squat")).toHaveTextContent("1 of 2 sets");
    expect(h.api.removeFromPlan).not.toHaveBeenCalled();
  });

  it("asks about one left over from an earlier day and finishes it under that day", async () => {
    planned();
    const { user, unmount } = await setup();
    await screen.findByRole("region", { name: "Next workout" });
    await click(user, "Start");
    await click(user, "Log set 1");
    unmount();
    vi.setSystemTime(new Date(2026, 11, 19, 9, 0));
    render(<App />);
    const ask = await screen.findByRole("region", { name: "Unfinished workout" });
    await user.click(within(ask).getByRole("button", { name: "Finish it" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Save/ }));
    await screen.findByText("Workout saved");
    expect(lastSaved().date).toBe("2026-12-18");
  });

  it("starts from an old workout, and is discarded only on a second tap", async () => {
    db = [workout({ title: "Leg day", activities: [ex("Squat", { sets: 3, reps: 10 })] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Leg day" }));
    await click(user, "Start this workout");
    expect(item("Squat")).toHaveTextContent("0 of 3 sets");
    await click(user, "Discard workout");
    await click(user, "Tap again to discard");
    expect(await screen.findByRole("button", { name: "Leg day" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Workout in progress" })).not.toBeInTheDocument();
    expect(h.api.saveWorkout).not.toHaveBeenCalled();
  });
});

describe("composer", () => {
  it("can't save until an activity is added, then saves a pasted list with details", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    expect(saveButton(dialog)).toHaveAccessibleName("Add an activity to save");
    expect(saveButton(dialog)).toBeDisabled();

    await user.click(within(dialog).getByRole("button", { name: "Paste a list" }));
    await user.click(within(dialog).getByLabelText("Workout as text"));
    await user.paste("3 shoulder press 3kg x 18\n2 plank 60s");
    await user.click(within(dialog).getByRole("button", { name: "Add these" }));
    expect(within(dialog).getAllByPlaceholderText(/^Exercise/).map((i) => (i as HTMLInputElement).value)).toEqual(["Shoulder press", "Plank"]);
    expect(within(dialog).getByRole("heading", { name: "Trained in this session" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Additional details" }));
    await user.click(within(dialog).getByRole("button", { name: "7 · Hard" }));
    expect(within(dialog).getByText("7/10 · Hard")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Total time minutes"), "40");
    await user.click(saveButton(dialog));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(lastSaved()).toMatchObject({ date: "2026-12-18", timeOfDay: "morning", difficulty: 7, durationSec: 2400 });
    expect(lastSaved().activities).toEqual([
      ex("Shoulder press", { sets: 3, reps: 18, weightKg: 3, primaryMuscles: ["Front delts"], secondaryMuscles: ["Side delts", "Triceps"] }),
      ex("Plank", { sets: 2, durationSec: 60, primaryMuscles: ["Abs"], secondaryMuscles: ["Obliques", "Front delts"] }),
    ]);
    expect(screen.getByText("Logged")).toBeInTheDocument();
    expect(await screen.findByText("Shoulder press")).toBeInTheDocument();
  });

  it("adds exercises from history with last time's numbers, edits with steppers and removes rows", async () => {
    db = [workout({ date: "2026-12-10", activities: [ex("Bicep curl", { sets: 3, reps: 12, weightKg: 3 })] })];
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await addLift(user, dialog, "bic");
    await user.click(within(dialog).getByRole("button", { name: "Bicep curl" }));
    expect(within(dialog).getByText("Previous time: 3 × 12 · 3 kg · Thu, 10 Dec")).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Highest volume/)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("reps")).toHaveValue("12");
    await user.click(within(dialog).getByRole("button", { name: "More reps" }));

    await addLift(user, dialog, "row{Enter}");
    await addLift(user, dialog, "plank{Enter}");
    const kg = within(dialog).getAllByLabelText("kg");
    await user.type(kg[1], "2.5");
    await user.tab();
    await user.click(within(dialog).getByRole("button", { name: "Remove Plank" }));
    await user.click(saveButton(dialog));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved().activities).toMatchObject([
      { name: "Bicep curl", sets: 3, reps: 13, weightKg: 3 },
      { name: "Row", sets: null, reps: null, weightKg: 2.5 },
    ]);
  });

  it("suggests starter exercises with no history, and edits the list as text", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    const box = await addBox(user, dialog, "Strength");
    const chips = within(box.querySelector(".suggest") as HTMLElement).getAllByRole("button");
    expect(chips).toHaveLength(12);
    const first = chips[0].textContent!;
    await user.click(chips[0]);
    expect(within(dialog).getByDisplayValue(first)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: first })).not.toBeInTheDocument();

    await addLift(user, dialog, "incline push up{Enter}");
    expect(within(dialog).getByDisplayValue("Incline push up")).toBeInTheDocument();

    expect(within(dialog).queryByRole("button", { name: "Paste a list" })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Edit as text" }));
    expect((within(dialog).getByLabelText("Workout as text") as HTMLTextAreaElement).value).toMatch(/\n- incline push up$/);
  });

  it("shows the highest volume when it beats the previous time", async () => {
    db = [
      workout({ date: "2026-12-03", activities: [ex("Squat", { sets: 4, reps: 12, weightKg: 8 })] }),
      workout({ date: "2026-12-10", activities: [ex("Squat", { sets: 3, reps: 10, weightKg: 10 })] }),
    ];
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await addLift(user, dialog, "squat{Enter}");
    expect(within(dialog).getByText("Previous time: 3 × 10 · 10 kg · Thu, 10 Dec")).toBeInTheDocument();
    expect(within(dialog).getByText("Highest volume: 4 × 12 · 8 kg (384 kg) · Thu, 3 Dec")).toBeInTheDocument();
  });

  it("fills last time's numbers and hand-picked muscles on Enter", async () => {
    db = [workout({ date: "2026-12-10", activities: [ex("Mystery move", { sets: 3, reps: 12, primaryMuscles: ["Calves"] })] })];
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await addLift(user, dialog, "mystery move{Enter}");
    await user.click(saveButton(dialog));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved().activities).toMatchObject([{ name: "Mystery move", sets: 3, reps: 12, primaryMuscles: ["Calves"], secondaryMuscles: [] }]);
  });

  it("starts a box over when its type changes, and ignores boxes left empty", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    const box = await addLift(user, dialog, "squat{Enter}");
    await user.click(within(box).getByRole("button", { name: "Strength, change type" }));
    await user.click(within(box).getByRole("button", { name: "Run" }));
    expect(within(dialog).queryByDisplayValue("Squat")).not.toBeInTheDocument();
    await user.type(within(box).getByLabelText("km"), "5.125");
    await user.tab();
    await user.click(within(dialog).getByRole("button", { name: "+ Add activity" }));
    expect(saveButton(dialog)).toHaveAccessibleName("Save workout · 1 activity");
    await user.click(saveButton(dialog));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved().activities).toHaveLength(1);
    expect(lastSaved().activities).toMatchObject([{ category: "running", name: "Run", sets: null }]);
  });

  it("says when an empty list is added", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await user.click(within(dialog).getByRole("button", { name: "Paste a list" }));
    await user.click(within(dialog).getByRole("button", { name: "Add these" }));
    expect(within(dialog).getByText("Couldn't read any exercises.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Workout as text")).toBeInTheDocument();
  });

  it("removes an accidental weight with − at 0", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await addLift(user, dialog, "push up{Enter}");
    const kg = within(dialog).getByLabelText("kg");
    const less = within(dialog).getByRole("button", { name: "Less kg" });
    await user.click(within(dialog).getByRole("button", { name: "More kg" }));
    expect(kg).toHaveValue("0.5");
    await user.click(less);
    expect(kg).toHaveValue("0");
    await user.click(less);
    expect(kg).toHaveValue("");
    await user.click(less);
    expect(kg).toHaveValue("");
    await user.click(saveButton(dialog));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved().activities).toMatchObject([{ name: "Push up", weightKg: null }]);
  });

  it("switches an exercise to timed holds", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await addLift(user, dialog, "wall sit{Enter}");
    await user.type(within(dialog).getByLabelText("reps"), "12");
    await user.tab();
    await user.click(within(dialog).getByRole("button", { name: "Time" }));
    expect(within(dialog).getByLabelText("secs")).toHaveValue("30");
    await user.click(saveButton(dialog));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved().activities).toMatchObject([{ name: "Wall sit", reps: null, durationSec: 30 }]);
  });

  it("logs a run with distance, time and live pace", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await addBox(user, dialog, "Run");
    await user.click(saveButton(dialog));
    expect(within(dialog).getByText("Add a distance or time for your run.")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("km"), "5");
    await user.tab();
    await user.type(within(dialog).getByLabelText("time minutes"), "27");
    await user.type(within(dialog).getByLabelText("time seconds"), "30");
    expect(within(dialog).getByText("Pace 5:30 /km")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Evening" }));
    await user.click(saveButton(dialog));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved()).toMatchObject({ timeOfDay: "evening", durationSec: 1650 });
    expect(lastSaved().activities).toMatchObject([{ category: "running", name: "Run", distanceKm: 5, durationSec: 1650 }]);
  });

  it("logs pilates with target areas alongside a run in one workout", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await addBox(user, dialog, "Pilates");
    await user.click(within(dialog).getByRole("button", { name: "Core" }));
    await user.click(within(dialog).getByRole("button", { name: "Glutes" }));
    await user.click(within(dialog).getByRole("button", { name: "Core" }));
    await user.type(within(dialog).getByLabelText("time minutes"), "30");
    await addBox(user, dialog, "Run");
    await user.type(within(dialog).getByLabelText("km"), "3");
    await user.tab();
    await user.click(saveButton(dialog));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved()).toMatchObject({ durationSec: 1800 });
    expect(lastSaved().activities).toMatchObject([
      { category: "pilates", name: "Pilates", durationSec: 1800, targetAreas: ["Glutes"], primaryMuscles: [], secondaryMuscles: [] },
      { category: "running", name: "Run", distanceKm: 3 },
    ]);
  });

  it("sets muscles by hand: tap for main, again for secondary", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await addLift(user, dialog, "mystery move{Enter}");
    expect(within(dialog).getByText("No muscles set")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Set muscles" }));
    await user.click(within(dialog).getByRole("button", { name: "Glutes: not worked" }));
    await user.click(within(dialog).getByRole("button", { name: "Quads: not worked" }));
    await user.click(within(dialog).getByRole("button", { name: "Quads: main" }));
    expect(within(dialog).getByRole("button", { name: "Quads: secondary" })).toBeInTheDocument();
    await user.click(saveButton(dialog));
    await waitFor(() => expect(h.api.saveWorkout).toHaveBeenCalled());
    expect(lastSaved().activities).toMatchObject([{ name: "Mystery move", primaryMuscles: ["Glutes"], secondaryMuscles: ["Quads"] }]);
  });

  it("updates a total that only repeated the run time when the run time changes", async () => {
    db = [workout({ id: "x", date: "2026-12-17", title: "Long", durationSec: 4020, activities: [runAct(8.4, 4020)] })];
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Long" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    const secs = within(dialog).getByLabelText("time seconds");
    await user.clear(secs);
    await user.type(secs, "05");
    await user.click(saveButton(dialog));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(lastSaved()).toMatchObject({ durationSec: 4025 });
  });

  it("edits an existing workout and shows save errors without closing", async () => {
    db = [workout({ id: "x", date: "2026-12-17", title: "Long", activities: [runAct(5, 3725)] })];
    h.api.saveWorkout.mockRejectedValueOnce(new Error("new row violates check constraint"));
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Long" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Edit workout" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("time hours")).toHaveValue("1");
    expect(within(dialog).getByLabelText("time minutes")).toHaveValue("02");
    expect(within(dialog).getByLabelText("time seconds")).toHaveValue("05");
    const title = within(dialog).getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Longer");
    await user.click(saveButton(dialog));
    expect(await within(dialog).findByText("new row violates check constraint")).toBeInTheDocument();
    expect(saveButton(dialog)).toBeEnabled();

    await user.click(saveButton(dialog));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(lastSaved()).toMatchObject({ id: "x", title: "Longer" });
    expect(lastSaved().activities).toMatchObject([{ durationSec: 3725, distanceKm: 5 }]);
    expect(screen.getByText("Updated")).toBeInTheDocument();
  });

  it("deletes from the editor, and reports a failed delete", async () => {
    db = [workout({ id: "x", title: "Leg day", activities: [ex("Squat")] })];
    h.api.deleteWorkout.mockRejectedValueOnce(new Error("offline"));
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "Leg day" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete workout" }));
    await user.click(within(dialog).getByRole("button", { name: "Tap again to delete" }));
    expect(await within(dialog).findByText("offline")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Delete workout" }));
    await user.click(within(dialog).getByRole("button", { name: "Tap again to delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText("Leg day")).not.toBeInTheDocument();
    expect(location.hash).toBe("");
  });

  it("shows no muscle picker for runs and pilates", async () => {
    const { user } = await setup();
    await ready();
    const dialog = await openComposer(user);
    await addBox(user, dialog, "Run");
    await addBox(user, dialog, "Pilates");
    expect(within(dialog).queryByRole("button", { name: /^(Set muscles|Edit)$/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("heading", { name: "Trained in this session" })).not.toBeInTheDocument();
  });

  it("stays open on a click outside", async () => {
    const { user } = await setup();
    await ready();
    await openComposer(user);
    await user.click(document.querySelector(".scrim")!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes on Escape and Cancel", async () => {
    const { user } = await setup();
    await ready();
    for (const close of [
      () => user.keyboard("{Escape}"),
      () => user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" })),
    ]) {
      await openComposer(user);
      expect(document.body.style.overflow).toBe("hidden");
      await close();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe("");
    }
  });
});

describe("calendar", () => {
  it("shows month totals, sessions on each day, the selected day and logs on a rest day", async () => {
    db = [workout({ id: "a", date: "2026-12-18", title: "Today lift", durationSec: 2880, activities: [ex("Squat", { sets: 3 })] }),
          workout({ id: "r", date: "2026-12-05", activities: [runAct(5, 1500)] }),
          workout({ id: "b", date: "2026-11-20", title: "Nov pilates", activities: [act("pilates", "Pilates")] })];
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Calendar" }));
    expect(location.hash).toBe("#calendar");
    expect(screen.getByRole("heading", { name: "Dec 2026" })).toBeInTheDocument();
    expect(screen.getByText("1h 13m")).toBeInTheDocument();
    expect(screen.getByText("1 run")).toBeInTheDocument();
    expect(screen.queryByText(/pilates$/)).not.toBeInTheDocument();
    const today = screen.getByRole("button", { name: "Fri, 18 Dec, 1 workouts" });
    expect(today).toHaveClass("today", "sel");
    expect(within(today).getByText("48m")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Today lift/ }));
    expect(screen.getByRole("heading", { level: 1, name: "Today lift" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(location.hash).toBe("#calendar");

    await user.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByRole("heading", { name: "Nov 2026" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fri, 20 Nov, 1 workouts" }));
    expect(screen.getByText("Nov pilates")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sat, 21 Nov, 0 workouts" }));
    expect(screen.getByText("Rest day.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ Log a workout" }));
    expect(within(screen.getByRole("dialog")).getByDisplayValue("2026-11-21")).toBeInTheDocument();
  });

  it("switches between runs and strength with run averages", async () => {
    db = [workout({ id: "a", date: "2026-12-18", title: "Lift", activities: [ex("Squat", { sets: 3, reps: 10, weightKg: 10 })] }),
          workout({ id: "r1", date: "2026-12-05", title: "Short", activities: [runAct(5, 1800)] }),
          workout({ id: "r2", date: "2026-12-07", title: "Long", activities: [runAct(10, 3600)] })];
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Calendar" }));
    const show = screen.getByRole("group", { name: "Show" });
    expect(within(show).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");

    await user.click(within(show).getByRole("button", { name: "Runs" }));
    const month = document.querySelector(".panel.month") as HTMLElement;
    for (const [v, l] of [["2", "runs"], ["15", "km"], ["7.5", "avg km"], ["6:00", "avg min/km"]])
      expect(within(month).getByText(l).previousSibling).toHaveTextContent(v);
    expect(screen.getByRole("button", { name: "Fri, 18 Dec, 0 workouts" })).toBeInTheDocument();

    await user.click(within(show).getByRole("button", { name: "Strength" }));
    expect(within(month).getByText("kg volume").previousSibling).toHaveTextContent("300");
    expect(screen.getByRole("button", { name: "Sat, 5 Dec, 0 workouts" })).toBeInTheDocument();
  });

  it("opens on the hash view", async () => {
    db = [workout({ activities: [ex("Squat")] })];
    location.hash = "#trends";
    await setup();
    expect(await screen.findByRole("group", { name: "Group by" })).toBeInTheDocument();
  });
});

describe("trends", () => {
  it("shows sets per muscle, an expandable exercise list and run trends, for the types logged", async () => {
    db = [
      workout({ date: "2026-12-10", activities: [ex("Bicep curl", { sets: 3, reps: 12, weightKg: 3 }), ex("Superman")] }),
      workout({ date: "2026-12-14", activities: [ex("Bicep curls", { sets: 3, reps: 16, weightKg: 3 })] }),
      workout({ date: "2026-12-12", activities: [runAct(5, 1800)] }),
      workout({ date: "2026-12-16", activities: [runAct(6, 1800)] }),
    ];
    const { user } = await setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Trends" }));
    expect(screen.getByRole("heading", { name: "Sets per muscle" })).toBeInTheDocument();
    expect(screen.getByText(/Last 7 days · 1 workout$/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "30 days" }));
    expect(screen.getByText(/Last 30 days · 2 workouts$/)).toBeInTheDocument();

    const row = screen.getByRole("button", { name: /^Bicep curls/ });
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(within(row).getByText("144 kg")).toBeInTheDocument();
    expect(screen.getByText(/^Up from 108 kg to 144 kg/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Weight" }));
    expect(screen.getByText("Flat since Thu, 10 Dec.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reps" }));
    expect(within(row).getByText("16 reps")).toBeInTheDocument();
    expect(within(row).getByText("▲ 4 reps")).toBeInTheDocument();
    expect(screen.getByText("Up from 12 reps to 16 reps (+33%) since Thu, 10 Dec.")).toBeInTheDocument();
    expect(screen.getByText("Superman")).toBeInTheDocument();

    const ex1 = row.closest(".ex-row") as HTMLElement;
    await user.click(within(ex1).getByRole("button", { name: "Volume" }));
    expect(within(ex1).getByText(/Up from 108 kg to 144 kg/)).toBeInTheDocument();
    await user.click(within(ex1).getByRole("button", { name: "Show data" }));
    expect(within(ex1).getByRole("table")).toBeInTheDocument();
    await user.click(row);
    expect(screen.queryByText(/Up from 108 kg/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Months" }));
    expect(screen.getByText(/^Last 1 month · avg 4 per month$/)).toBeInTheDocument();

    const types = screen.getByRole("group", { name: "Activity type" });
    expect(within(types).queryByRole("button", { name: "Pilates" })).not.toBeInTheDocument();
    await user.click(within(types).getByRole("button", { name: "Running" }));
    expect(screen.getByRole("heading", { name: "Pace" })).toBeInTheDocument();
    expect(screen.getByText("Up from 6:00 /km to 5:00 /km since Sat, 12 Dec.")).toBeInTheDocument();
  });

  it("leads with highlights", async () => {
    db = [
      workout({ date: "2026-12-01", activities: [ex("Shoulder press", { weightKg: 5, reps: 12 })] }),
      workout({ date: "2026-12-16", activities: [ex("Shoulder press", { weightKg: 6, reps: 12 })] }),
    ];
    location.hash = "#trends";
    await setup();
    expect(await screen.findByText("New best")).toBeInTheDocument();
    expect(screen.getByText("Shoulder press 1 × 12 × 6 kg")).toBeInTheDocument();
  });
});

