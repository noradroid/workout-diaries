// Sharing a workout from the diary, and opening the link signed out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Workout } from "./lib/types";
import type { Share, ShareSettings } from "./lib/share";
import { ex, workout } from "./test/fixtures";

const PHOTO = "https://lh3.googleusercontent.com/a/x";
const ID = "0f8fad5bd9cb469fa16570867728950e";

const h = vi.hoisted(() => ({
  session: null as unknown,
  getSession: vi.fn(),
  api: { listWorkouts: vi.fn(), listPlan: vi.fn(), saveWorkout: vi.fn(), deleteWorkout: vi.fn(), addToPlan: vi.fn(), updatePlanItem: vi.fn(), removeFromPlan: vi.fn(), savePlanItems: vi.fn(), fromRow: vi.fn() },
  workoutImage: vi.fn(),
  share: { getShare: vi.fn(), saveShare: vi.fn(), stopSharing: vi.fn(), getSharedWorkout: vi.fn() },
}));
vi.mock("./lib/supabase", () => ({
  supabase: { auth: { getSession: h.getSession, onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }) } },
}));
vi.mock("./lib/api", () => h.api);
vi.mock("./components/shareImage", () => ({ workoutImage: h.workoutImage })); // jsdom has no canvas
vi.mock("./lib/share", async (orig) => ({ ...(await orig<typeof import("./lib/share")>()), ...h.share }));

import App from "./App";

let w: Workout;
let stored: Share | null;

beforeEach(() => {
  w = workout({ id: "w-legs", title: "Leg day", notes: "slept badly", activities: [ex("Squat", { sets: 3, reps: 12 })] });
  stored = null;
  localStorage.clear();
  history.replaceState(null, "", "/#w/w-legs");
  h.session = { user: { id: "u1", email: "ann@example.com", user_metadata: { full_name: "Ann Lee", avatar_url: PHOTO } } };
  h.getSession.mockImplementation(async () => ({ data: { session: h.session } }));
  h.api.listWorkouts.mockImplementation(async () => [w]);
  h.api.listPlan.mockResolvedValue([]);
  h.share.getShare.mockImplementation(async () => stored);
  h.share.saveShare.mockImplementation(async (_w: string, s: ShareSettings, id?: string) => (stored = { ...s, id: id ?? ID }));
  h.share.stopSharing.mockImplementation(async () => { stored = null; });
});
afterEach(() => { vi.clearAllMocks(); history.replaceState(null, "", "/"); });

const openSheet = async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("button", { name: "Share" }));
  return user;
};
const button = (name: string) => screen.findByRole("button", { name });

describe("sharing a workout", () => {
  it("is anonymous with notes hidden unless the user says otherwise, and copies the link", async () => {
    const user = await openSheet();
    await user.click(await button("Create link and copy"));
    expect(h.share.saveShare).toHaveBeenCalledWith("w-legs", { name: null, photo: null, showNotes: false }, undefined);
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(`${location.origin}/s/${ID}`);
    expect(screen.getByLabelText("Share link")).toHaveValue(`${location.origin}/s/${ID}`);
    expect(screen.getByText("Anonymous")).toBeInTheDocument();
  });

  it("keeps the image panel's message when the link settings finish loading", async () => {
    let loaded!: (s: Share | null) => void;
    h.share.getShare.mockImplementation(() => new Promise((r) => { loaded = r; }));
    h.workoutImage.mockRejectedValueOnce(new Error("no canvas"));
    const user = await openSheet();
    await user.click(await button("Share photo"));
    const message = await screen.findByText(/Couldn't make the photo/);
    loaded(null);
    await button("Create link and copy");
    expect(message).toBeInTheDocument();
  });

  it("shows the photo before saving it, and Escape closes only the photo", async () => {
    h.workoutImage.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
    URL.createObjectURL = vi.fn(() => "blob:photo");
    URL.revokeObjectURL = vi.fn();
    let saved = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved = this.download; });
    const user = await openSheet();
    await user.click(await button("Share photo"));
    expect(await screen.findByRole("img", { name: "This workout as a photo" })).toHaveAttribute("src", "blob:photo");
    expect(saved).toBe("");
    await user.click(await button("Save photo"));
    expect(saved).toBe(`workout-${w.date}.png`);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Workout photo" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Share workout" })).toBeInTheDocument();
    expect(await button("Share photo")).toHaveFocus();
    click.mockRestore();
  });

  it("shows an edited name, photo and notes when turned on", async () => {
    const user = await openSheet();
    await user.click(await screen.findByRole("switch", { name: "Show my name" }));
    const name = screen.getByLabelText("Name to show");
    expect(name).toHaveValue("Ann Lee");
    await user.clear(name);
    expect(await button("Create link and copy")).toBeDisabled();
    await user.type(name, "Ann");
    await user.click(screen.getByRole("switch", { name: "Show my photo" }));
    await user.click(screen.getByRole("switch", { name: "Show notes" }));
    await user.click(await button("Create link and copy"));
    expect(h.share.saveShare).toHaveBeenCalledWith("w-legs", { name: "Ann", photo: PHOTO, showNotes: true }, undefined);
  });

  it("changes an existing link in place; hiding the name hides the photo too", async () => {
    stored = { id: ID, name: "Ann", photo: PHOTO, showNotes: false };
    const user = await openSheet();
    await button("Copy link");
    await user.click(screen.getByRole("switch", { name: "Show my name" }));
    expect(screen.getByText(/aren't on the link until you save/)).toBeInTheDocument();
    await user.click(await button("Save and copy link"));
    expect(h.share.saveShare).toHaveBeenCalledWith("w-legs", { name: null, photo: null, showNotes: false }, ID);
    await button("Copy link");
  });

  it("turns the link off after a second tap", async () => {
    stored = { id: ID, name: null, photo: null, showNotes: false };
    const user = await openSheet();
    await user.click(await button("Turn off link"));
    expect(h.share.stopSharing).not.toHaveBeenCalled();
    await user.click(await button("Tap again to turn it off for good"));
    expect(h.share.stopSharing).toHaveBeenCalledWith(ID);
    await button("Create link and copy");
    expect(screen.queryByLabelText("Share link")).not.toBeInTheDocument();
  });

  it("says the link is still on when the second tap never comes", async () => {
    stored = { id: ID, name: null, photo: null, showNotes: false };
    const user = await openSheet();
    await user.click(await button("Turn off link"));
    expect(await screen.findByText(/The link is still on/, undefined, { timeout: 7000 })).toBeInTheDocument();
    expect(h.share.stopSharing).not.toHaveBeenCalled();
  }, 10000);

  it("shows save errors, and the link when copying is refused", async () => {
    const user = await openSheet();
    h.share.saveShare.mockRejectedValueOnce(new Error("offline"));
    await user.click(await button("Create link and copy"));
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("denied"));
    await user.click(await button("Create link and copy"));
    expect(await screen.findByText(/didn't allow copying/)).toBeInTheDocument();
    expect(screen.getByLabelText("Share link")).toHaveValue(`${location.origin}/s/${ID}`);
  });

  it("closes with Escape and gives focus back to Share", async () => {
    const user = await openSheet();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await button("Share")).toHaveFocus();
  });

  it("asks a signed-out user to sign in first", async () => {
    h.session = null;
    localStorage.setItem("wd-local", JSON.stringify({ owner: null, workouts: [w], plan: [], changed: ["w-legs"], deletedWorkouts: [], deletedPlan: [] }));
    const user = await openSheet();
    expect(screen.getByRole("dialog")).toHaveTextContent("saved on this device only");
    expect(h.share.getShare).not.toHaveBeenCalled();
    await user.click(screen.getAllByRole("button", { name: "Sign in" }).at(-1)!);
    await button("Continue with Google");
  });
});

describe("opening a link", () => {
  beforeEach(() => { h.session = null; history.replaceState(null, "", `/s/${ID}`); });

  it("shows the workout read-only without an account", async () => {
    h.share.getSharedWorkout.mockResolvedValue({ name: null, photo: null, w: { ...w, id: "", notes: "" } });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Leg day" })).toBeInTheDocument();
    expect(screen.getByText("Anonymous")).toBeInTheDocument();
    expect(screen.getByText("3 × 12")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Notes" })).not.toBeInTheDocument();
    for (const name of [/edit/i, /delete/i, /add to next/i, /do again/i, /google/i]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(h.share.getSharedWorkout).toHaveBeenCalledWith(ID);
    expect(h.getSession).not.toHaveBeenCalled();
    expect(h.api.listWorkouts).not.toHaveBeenCalled();
  });

  it("stops showing the workout when the link was turned off while the page was open", async () => {
    h.share.getSharedWorkout.mockResolvedValueOnce({ name: null, photo: null, w });
    render(<App />);
    await screen.findByRole("heading", { name: "Leg day" });
    h.share.getSharedWorkout.mockRejectedValueOnce(new Error("offline")); // keeps what is there
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(h.share.getSharedWorkout).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("heading", { name: "Leg day" })).toBeInTheDocument();
    h.share.getSharedWorkout.mockResolvedValueOnce(null);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(await screen.findByText("This link doesn't work")).toBeInTheDocument();
  });

  it("shows the name the sharer chose", async () => {
    h.share.getSharedWorkout.mockResolvedValue({ name: "Ann", photo: null, w });
    render(<App />);
    expect(await screen.findByText("Ann")).toBeInTheDocument();
    expect(screen.getByText("slept badly")).toBeInTheDocument();
  });

  it("says so when the link is off or malformed, and retries errors", async () => {
    h.share.getSharedWorkout.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(null);
    const { unmount } = render(<App />);
    await userEvent.click(await button("Retry"));
    expect(await screen.findByText("This link doesn't work")).toBeInTheDocument();
    unmount();
    h.share.getSharedWorkout.mockClear();
    history.replaceState(null, "", "/s/nope");
    render(<App />);
    await waitFor(() => expect(screen.getByText("This link doesn't work")).toBeInTheDocument());
    expect(h.share.getSharedWorkout).not.toHaveBeenCalled();
  });
});
